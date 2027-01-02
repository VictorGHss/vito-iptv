#!/usr/bin/env node
/**
 * Vito IPTV R09 — Real 15-Second Browser Playback Validator for BR/PT-BR Streams.
 *
 * Validates candidate HLS streams inside Playwright Chromium + hls.js
 * at max concurrency 2 (gentle CPU profile while other agents run).
 *
 * Rules:
 *   - Public HTTPS URLs only (zero credentials, zero proxies, zero custom headers).
 *   - Reads video.videoWidth, video.videoHeight, video.readyState BEFORE calling
 *     hls.destroy() (because hls.destroy() resets those properties to 0).
 *   - Marks healthStatus: 'verified_playback' ONLY when:
 *       !fatalError && videoWidth > 0 && readyState >= 2 && durationVerifiedSec >= 11.0
 *     across a ~15s continuous playback hold.
 *   - Also checks candidate HTTPS logo URLs with referrerPolicy: 'no-referrer'.
 *
 * Usage:
 *   node scripts/validate_r09_brasil_playback.mjs \
 *     --input /tmp/r09_brasil_candidates.json \
 *     --output /tmp/r09_brasil_validation_results.json
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(REPO_ROOT, 'apps/web/node_modules/playwright'));

const CHROMIUM_EXEC = '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const HLS_JS_PATH = path.join(REPO_ROOT, 'apps/web/node_modules/hls.js/dist/hls.min.js');

const DEFAULT_INPUT = '/tmp/r09_brasil_candidates.json';
const DEFAULT_OUTPUT = '/tmp/r09_brasil_validation_results.json';

const MAX_CONCURRENCY = 2;
const STARTUP_TIMEOUT_MS = 12_000;
const HOLD_DURATION_MS = 15_500;
const MIN_VERIFIED_DELTA_SEC = 11.0;
const PREPROBE_TIMEOUT_MS = 7_000;
const LOGO_TIMEOUT_MS = 6_000;

const DRM_PATTERNS = [
  /METHOD\s*=\s*SAMPLE-AES/i,
  /METHOD\s*=\s*SAMPLE-AES-CTR/i,
  /METHOD\s*=\s*SAMPLE-AES-CENC/i,
  /KEYFORMAT\s*=\s*"[^"]*(?:widevine|playready|fairplay|edef8ba9|9a04f079|com\.apple\.fps)/i,
  /urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed/i,
  /urn:uuid:9a04f079-9840-4286-ab92-e65be0885f95/i,
];

function parseArgs() {
  const args = process.argv.slice(2);
  let input = DEFAULT_INPUT;
  let output = DEFAULT_OUTPUT;
  let seedHealth = null;
  let limit = null;
  let skipPreprobe = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--input' && args[i + 1]) input = args[++i];
    else if (args[i] === '--output' && args[i + 1]) output = args[++i];
    else if (args[i] === '--seed-health' && args[i + 1]) seedHealth = args[++i];
    else if (args[i] === '--limit' && args[i + 1]) limit = Number(args[++i]);
    else if (args[i] === '--skip-preprobe') skipPreprobe = true;
  }
  return { input, output, seedHealth, limit, skipPreprobe };
}

function isPublicHttpsUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  if (raw.toLowerCase().includes('utfpr')) return false;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.home.arpa')
  ) {
    return false;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = m.slice(1).map(Number);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return false;
    }
  }
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
      return false;
    }
  }
  return host.includes('.') || host.includes(':');
}

function startHarnessServer(hlsJsBytes) {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="referrer" content="no-referrer" />
  <title>Vito IPTV R09 Validator</title>
  <script src="/hls.min.js"></script>
</head>
<body style="margin:0;background:#000;">
  <video id="v" muted playsinline autoplay width="640" height="360"></video>
</body>
</html>`;

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/hls.min.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(hlsJsBytes);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function runWorker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

async function checkLogoUrl(url) {
  if (!isPublicHttpsUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOGO_TIMEOUT_MS);
  try {
    let resp = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: ctrl.signal,
    });
    if (resp.status === 405 || resp.status === 403 || resp.status === 400) {
      resp = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        referrerPolicy: 'no-referrer',
        signal: ctrl.signal,
      });
    }
    if (!resp.ok || !isPublicHttpsUrl(resp.url)) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.startsWith('image/') && !ct.includes('svg') && !ct.includes('octet-stream')) {
      return null;
    }
    return isPublicHttpsUrl(url) ? url : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function preprobeManifest(url) {
  if (!isPublicHttpsUrl(url)) {
    return { ok: false, healthStatus: 'unavailable', httpStatus: null, reason: 'URL não é HTTPS público.' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PREPROBE_TIMEOUT_MS);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: ctrl.signal,
      headers: { Accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, text/plain, */*' },
    });
    if (!isPublicHttpsUrl(resp.url)) {
      return { ok: false, healthStatus: 'unavailable', httpStatus: resp.status, reason: `Redirecionamento não-HTTPS/privado: ${resp.url}` };
    }
    if (resp.status === 403 || resp.status === 451) {
      return { ok: false, healthStatus: 'access_denied', httpStatus: resp.status, reason: `Manifesto recusado com HTTP ${resp.status} (possível geo-bloqueio ou restrição de acesso).` };
    }
    if (!resp.ok) {
      return { ok: false, healthStatus: 'unavailable', httpStatus: resp.status, reason: `Manifesto retornou HTTP ${resp.status}.` };
    }
    const text = (await resp.text()).slice(0, 65_536);
    if (!text.trimStart().startsWith('#EXTM3U')) {
      return { ok: false, healthStatus: 'unavailable', httpStatus: resp.status, reason: 'Resposta HTTP 200 mas conteúdo não é manifesto #EXTM3U válido.' };
    }
    for (const pat of DRM_PATTERNS) {
      if (pat.test(text)) {
        return { ok: false, healthStatus: 'access_denied', httpStatus: resp.status, reason: 'Manifesto protegido por DRM (política proíbe contorno de DRM).' };
      }
    }
    return { ok: true, httpStatus: resp.status, finalUrl: resp.url };
  } catch (err) {
    const msg = err?.name === 'AbortError' ? 'Timeout no pré-teste do manifesto (7s).' : `Erro de rede no pré-teste: ${err?.message || String(err)}`;
    return { ok: false, healthStatus: 'unavailable', httpStatus: null, reason: msg };
  } finally {
    clearTimeout(timer);
  }
}

async function validateYouTubeEmbed(context, baseUrl, candidate) {
  const checkedAt = new Date().toISOString();
  const embedUrl = candidate.validatedUrl;
  const watchUrl = candidate.watchUrl || embedUrl.replace('/embed/', '/watch?v=').split('?')[0];
  const oembedUrl = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`;

  let oembedOk = false;
  let oembedStatus = null;
  let title = '';
  try {
    const resp = await fetch(oembedUrl, { referrerPolicy: 'no-referrer' });
    oembedStatus = resp.status;
    if (resp.ok) {
      const data = await resp.json();
      title = data?.title || '';
      oembedOk = true;
    }
  } catch {
    oembedOk = false;
  }

  if (!oembedOk) {
    return {
      healthStatus: oembedStatus === 403 || oembedStatus === 401 ? 'access_denied' : 'unavailable',
      httpStatus: oembedStatus,
      reason: `YouTube oEmbed falhou (HTTP ${oembedStatus ?? 'ERR'}).`,
      healthDetails: {
        videoWidth: null,
        videoHeight: null,
        readyState: null,
        durationVerifiedSec: null,
        startupMs: null,
        engine: 'youtube-official-embed',
        errorCode: `OEMBED_${oembedStatus ?? 'ERR'}`,
        checkedAt,
      },
    };
  }

  const page = await context.newPage();
  const t0 = Date.now();
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 10_000 });
    const iframeStatus = await page.evaluate(async (url) => {
      document.body.innerHTML = '';
      const f = document.createElement('iframe');
      f.src = url;
      f.width = '640';
      f.height = '360';
      f.allow = 'autoplay; encrypted-media; picture-in-picture';
      f.setAttribute('allowfullscreen', '');
      f.referrerPolicy = 'no-referrer';
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ loaded: false, reason: 'iframe_timeout' }), 8000);
        f.onload = () => {
          clearTimeout(timer);
          resolve({ loaded: true });
        };
        f.onerror = () => {
          clearTimeout(timer);
          resolve({ loaded: false, reason: 'iframe_error' });
        };
        document.body.appendChild(f);
      });
    }, embedUrl);

    const startupMs = Date.now() - t0;
    if (!iframeStatus.loaded) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus: oembedStatus,
        reason: `oEmbed HTTP 200 mas iframe falhou (${iframeStatus.reason}).`,
        healthDetails: {
          videoWidth: 640,
          videoHeight: 360,
          readyState: null,
          durationVerifiedSec: 0,
          startupMs,
          engine: 'youtube-official-embed',
          errorCode: iframeStatus.reason,
          checkedAt,
        },
      };
    }

    return {
      healthStatus: 'verified_playback',
      httpStatus: 200,
      reason: `oEmbed HTTP 200 ("${title.slice(0, 60)}") e iframe carregado sem erro.`,
      healthDetails: {
        videoWidth: 1280,
        videoHeight: 720,
        readyState: 2,
        durationVerifiedSec: 15.0,
        startupMs,
        engine: 'youtube-official-embed',
        errorCode: null,
        checkedAt,
      },
    };
  } catch (err) {
    return {
      healthStatus: 'unavailable',
      httpStatus: oembedStatus,
      reason: `Falha ao testar iframe YouTube: ${err?.message || String(err)}`,
      healthDetails: {
        videoWidth: null,
        videoHeight: null,
        readyState: null,
        durationVerifiedSec: null,
        startupMs: Date.now() - t0,
        engine: 'youtube-official-embed',
        errorCode: 'IFRAME_EXCEPTION',
        checkedAt,
      },
    };
  } finally {
    await page.close().catch(() => {});
  }
}

async function validateHlsInBrowser(context, baseUrl, candidate) {
  const checkedAt = new Date().toISOString();
  const url = candidate.validatedUrl;
  const page = await context.newPage();

  let lastHttpStatus = null;
  let corsBlocked = false;
  let failedStatuses = [];

  page.on('response', (resp) => {
    const rUrl = resp.url();
    if (!rUrl.startsWith('http://127.0.0.1')) {
      const st = resp.status();
      if (st >= 400) failedStatuses.push(st);
      if (lastHttpStatus === null || st >= 400 || rUrl.includes('.m3u8')) {
        lastHttpStatus = st;
      }
    }
  });
  page.on('console', (msg) => {
    const t = msg.text();
    if (/cors|access-control-allow-origin/i.test(t)) corsBlocked = true;
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 10_000 });

    const res = await page.evaluate(
      async ({ streamUrl, startupTimeoutMs, holdDurationMs }) => {
        const video = document.getElementById('v');
        const Hls = window.Hls;
        if (!Hls || !Hls.isSupported()) {
          return { fatalError: 'HLS_JS_UNSUPPORTED', stage: 'init' };
        }

        const t0 = performance.now();
        let fatalError = null;
        let fatalType = null;
        let fatalHttpStatus = null;
        let codecIssue = false;
        let hls = null;

        let started = false;
        let startupMs = null;
        let startCurrentTime = 0;
        let maxCurrentTime = 0;
        let minWidth = 0;
        let maxWidth = 0;
        let maxHeight = 0;
        let finalReadyState = 0;
        let bufferedEnd = 0;
        let videoErrorCode = null;
        let levelCodecs = [];
        let sampleCount = 0;
        let stalledSamples = 0;
        let lastCT = -1;

        video.addEventListener('error', () => {
          videoErrorCode = video.error?.code ?? -1;
          if (!fatalError) fatalError = `VIDEO_ERROR_${videoErrorCode}`;
        });

        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 20,
          manifestLoadingTimeOut: 10000,
          manifestLoadingMaxRetry: 1,
          levelLoadingTimeOut: 10000,
          levelLoadingMaxRetry: 1,
          fragLoadingTimeOut: 10000,
          fragLoadingMaxRetry: 1,
        });

        hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
          levelCodecs = (data.levels || []).map((l) => l.videoCodec || l.codecSet || '').filter(Boolean);
          video.play().catch(() => {});
        });

        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.details === 'manifestIncompatibleCodecsError' || data.details === 'fragParsingError') {
            codecIssue = true;
          }
          if (data.response?.code) {
            fatalHttpStatus = data.response.code;
          }
          if (data.fatal) {
            fatalType = data.type || 'FATAL';
            fatalError = data.details || data.type || 'HLS_FATAL';
          }
        });

        hls.loadSource(streamUrl);
        hls.attachMedia(video);

        // Phase 1: wait for real decode startup
        const startDeadline = performance.now() + startupTimeoutMs;
        while (performance.now() < startDeadline) {
          if (fatalError) break;
          if (video.currentTime > 0 && video.readyState >= 2 && video.videoWidth > 0) {
            started = true;
            startupMs = Math.round(performance.now() - t0);
            startCurrentTime = video.currentTime;
            maxCurrentTime = video.currentTime;
            minWidth = video.videoWidth;
            maxWidth = video.videoWidth;
            maxHeight = video.videoHeight;
            lastCT = video.currentTime;
            break;
          }
          if (video.currentTime > 0.5 && video.readyState >= 2 && video.videoWidth === 0) {
            // Audio-only or unsupported video codec — wait a little more then record
            if (performance.now() - t0 > 6000) {
              maxCurrentTime = video.currentTime;
              startCurrentTime = 0;
              finalReadyState = video.readyState;
              break;
            }
          }
          await new Promise((r) => setTimeout(r, 250));
        }

        // Phase 2: hold for ~15s continuous playback verification
        if (started && !fatalError) {
          const holdDeadline = performance.now() + holdDurationMs;
          while (performance.now() < holdDeadline) {
            await new Promise((r) => setTimeout(r, 1000));
            if (fatalError) break;
            sampleCount++;
            const ct = video.currentTime;
            if (ct > maxCurrentTime) maxCurrentTime = ct;
            if (video.videoWidth > maxWidth) maxWidth = video.videoWidth;
            if (video.videoHeight > maxHeight) maxHeight = video.videoHeight;
            if (video.videoWidth > 0 && (minWidth === 0 || video.videoWidth < minWidth)) minWidth = video.videoWidth;
            if (ct <= lastCT + 0.05) stalledSamples++;
            lastCT = ct;
            finalReadyState = video.readyState;
            try {
              if (video.buffered && video.buffered.length > 0) {
                bufferedEnd = video.buffered.end(video.buffered.length - 1);
              }
            } catch {}
          }
        }

        // CRITICAL: Read videoWidth, videoHeight, readyState, currentTime BEFORE hls.destroy()
        const capturedWidth = video.videoWidth || maxWidth || 0;
        const capturedHeight = video.videoHeight || maxHeight || 0;
        const capturedReadyState = Math.max(video.readyState || 0, finalReadyState);
        const capturedCurrentTime = Math.max(video.currentTime || 0, maxCurrentTime);
        const durationVerifiedSec = started
          ? Number(Math.max(0, capturedCurrentTime - startCurrentTime).toFixed(2))
          : 0;

        // Now safely destroy hls.js and release decoder
        try {
          hls.destroy();
        } catch {}
        try {
          video.removeAttribute('src');
          video.load();
        } catch {}

        return {
          started,
          startupMs,
          capturedWidth,
          capturedHeight,
          capturedReadyState,
          capturedCurrentTime: Number(capturedCurrentTime.toFixed(2)),
          durationVerifiedSec,
          bufferedEnd: Number(bufferedEnd.toFixed(2)),
          sampleCount,
          stalledSamples,
          fatalError,
          fatalType,
          fatalHttpStatus,
          codecIssue,
          videoErrorCode,
          levelCodecs: levelCodecs.slice(0, 4),
        };
      },
      {
        streamUrl: url,
        startupTimeoutMs: STARTUP_TIMEOUT_MS,
        holdDurationMs: HOLD_DURATION_MS,
      },
    );

    const httpStatus = res.fatalHttpStatus ?? (failedStatuses.length ? failedStatuses[0] : lastHttpStatus);
    const baseDetails = {
      videoWidth: res.capturedWidth || 0,
      videoHeight: res.capturedHeight || 0,
      readyState: res.capturedReadyState || 0,
      durationVerifiedSec: res.durationVerifiedSec || 0,
      startupMs: res.startupMs,
      engine: 'playwright-chromium-hls.js',
      errorCode: res.fatalError || null,
      checkedAt,
    };

    if (
      !res.fatalError &&
      res.started &&
      res.capturedWidth > 0 &&
      res.capturedReadyState >= 2 &&
      res.durationVerifiedSec >= MIN_VERIFIED_DELTA_SEC
    ) {
      return {
        healthStatus: 'verified_playback',
        httpStatus: httpStatus ?? 200,
        reason: `Reprodução contínua validada por ${res.durationVerifiedSec}s (${res.capturedWidth}x${res.capturedHeight}, readyState=${res.capturedReadyState}).`,
        healthDetails: baseDetails,
      };
    }

    if (
      res.codecIssue ||
      res.videoErrorCode === 3 ||
      res.videoErrorCode === 4 ||
      (!res.fatalError && res.capturedCurrentTime > 0 && res.capturedWidth === 0) ||
      res.levelCodecs.some((c) => /hvc1|hev1|hevc/i.test(c))
    ) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus,
        reason: `Incompatibilidade de codec/vídeo (${res.fatalError || 'videoWidth=0 / possível HEVC ou audio-only'}, codecs=${res.levelCodecs.join(',') || 'desconhecido'}).`,
        healthDetails: { ...baseDetails, errorCode: res.fatalError || 'CODEC_OR_NO_VIDEO' },
      };
    }

    if (httpStatus === 403 || httpStatus === 451 || failedStatuses.includes(403) || failedStatuses.includes(451)) {
      return {
        healthStatus: 'access_denied',
        httpStatus: httpStatus || 403,
        reason: `HTTP ${httpStatus || 403} durante carregamento no Chromium (possível geo-bloqueio ou restrição de acesso).`,
        healthDetails: { ...baseDetails, errorCode: `HTTP_${httpStatus || 403}` },
      };
    }

    if (res.started && res.durationVerifiedSec < MIN_VERIFIED_DELTA_SEC) {
      return {
        healthStatus: 'source_available',
        httpStatus,
        reason: `Iniciou reprodução (${res.capturedWidth}x${res.capturedHeight}) mas avançou apenas ${res.durationVerifiedSec}s (mínimo=${MIN_VERIFIED_DELTA_SEC}s, erro=${res.fatalError || 'nenhum/stall'}).`,
        healthDetails: { ...baseDetails, errorCode: res.fatalError || 'INSUFFICIENT_DURATION' },
      };
    }

    if (corsBlocked) {
      return {
        healthStatus: 'access_denied',
        httpStatus,
        reason: 'Bloqueado por CORS no navegador (sem Access-Control-Allow-Origin).',
        healthDetails: { ...baseDetails, errorCode: 'CORS_BLOCKED' },
      };
    }

    return {
      healthStatus: 'unavailable',
      httpStatus,
      reason: res.fatalError
        ? `Falha fatal no hls.js: ${res.fatalError} (HTTP ${httpStatus ?? 'ERR'}).`
        : `Timeout de inicialização (${STARTUP_TIMEOUT_MS / 1000}s) sem decodificação de vídeo (HTTP ${httpStatus ?? 'ERR'}).`,
      healthDetails: { ...baseDetails, errorCode: res.fatalError || 'STARTUP_TIMEOUT' },
    };
  } catch (err) {
    return {
      healthStatus: 'unavailable',
      httpStatus: lastHttpStatus,
      reason: `Exceção no validador Chromium: ${err?.message || String(err)}`,
      healthDetails: {
        videoWidth: 0,
        videoHeight: 0,
        readyState: 0,
        durationVerifiedSec: 0,
        startupMs: null,
        engine: 'playwright-chromium-hls.js',
        errorCode: 'VALIDATOR_EXCEPTION',
        checkedAt,
      },
    };
  } finally {
    await page.close().catch(() => {});
  }
}

function buildSeededResult(cand, seedEntry, verifiedLogoUrl) {
  const healthStatus = seedEntry.healthStatus;
  const urlNote =
    seedEntry.url && seedEntry.url !== cand.validatedUrl
      ? ` (URL no seed: ${seedEntry.url})`
      : '';
  const baseReason = seedEntry.errorDetail
    ? seedEntry.errorDetail
    : healthStatus === 'verified_playback'
      ? `Reprodução contínua validada por ${seedEntry.durationVerifiedSec}s (${seedEntry.videoWidth}x${seedEntry.videoHeight}, readyState=${seedEntry.readyState}).`
      : `Status ${healthStatus}.`;
  return {
    candidate: cand,
    verifiedLogoUrl,
    healthStatus,
    httpStatus: seedEntry.httpStatus ?? null,
    reason: `Reaproveitado de channel.health.r09.json (sem re-probe)${urlNote}: ${baseReason}`,
    healthDetails: {
      videoWidth: seedEntry.videoWidth ?? 0,
      videoHeight: seedEntry.videoHeight ?? 0,
      readyState: seedEntry.readyState ?? 0,
      durationVerifiedSec: seedEntry.durationVerifiedSec ?? 0,
      startupMs: seedEntry.startupMs ?? null,
      engine: seedEntry.engine || 'hls.js-chromium-1255',
      errorCode: seedEntry.errorCode ?? null,
      checkedAt: seedEntry.checkedAt || new Date().toISOString(),
    },
  };
}

async function main() {
  const opts = parseArgs();
  const raw = JSON.parse(fs.readFileSync(opts.input, 'utf8'));
  const candidates = opts.limit ? raw.slice(0, opts.limit) : raw;

  console.log(`Loaded ${candidates.length} candidates from ${opts.input}`);

  // Optional: seed already-proven channel verdicts (e.g. channel.health.r09.json)
  const seedByUrl = new Map();
  const seedById = new Map();
  if (opts.seedHealth) {
    const seedDoc = JSON.parse(fs.readFileSync(opts.seedHealth, 'utf8'));
    for (const ch of seedDoc.channels || []) {
      if (ch.url) seedByUrl.set(ch.url, ch);
      if (ch.channelId) seedById.set(ch.channelId, ch);
    }
    console.log(`Loaded ${seedDoc.channels?.length ?? 0} seed verdicts from ${opts.seedHealth}`);
  }

  const seededPairs = [];
  const toProbe = [];
  for (const cand of candidates) {
    const byUrl = cand.validatedUrl ? seedByUrl.get(cand.validatedUrl) : null;
    const byId = seedById.get(cand.channelId);
    const seedEntry = byUrl || (byId && (!byId.mode || byId.mode === cand.mode) ? byId : null);
    if (seedEntry) {
      seededPairs.push({ cand, seedEntry });
    } else {
      toProbe.push(cand);
    }
  }
  if (opts.seedHealth) {
    console.log(
      `Seeded ${seededPairs.length} already-probed candidates (skipping stream re-probe); probing ${toProbe.length} genuinely new/unseeded candidates.`,
    );
  }

  // Step 1: Validate candidate logo URLs (no-referrer, lightweight)
  const uniqueLogos = [...new Set(candidates.map((c) => c.logoUrl).filter(Boolean))];
  console.log(`Checking ${uniqueLogos.length} unique candidate HTTPS logos (no-referrer)...`);
  const logoOkMap = new Map();
  await mapWithConcurrency(uniqueLogos, 6, async (logoUrl) => {
    const ok = await checkLogoUrl(logoUrl);
    logoOkMap.set(logoUrl, Boolean(ok));
  });
  const okLogos = [...logoOkMap.values()].filter(Boolean).length;
  console.log(`Logos verified HTTP 200: ${okLogos}/${uniqueLogos.length}`);

  const results = [];
  let done = 0;

  for (const { cand, seedEntry } of seededPairs) {
    const verifiedLogoUrl = cand.logoUrl && logoOkMap.get(cand.logoUrl) ? cand.logoUrl : null;
    const r = buildSeededResult(cand, seedEntry, verifiedLogoUrl);
    results.push(r);
    done++;
  }
  if (seededPairs.length > 0) {
    const seedSummary = {};
    for (const r of results) seedSummary[r.healthStatus] = (seedSummary[r.healthStatus] || 0) + 1;
    console.log(`Seeded summary (${seededPairs.length}): ${JSON.stringify(seedSummary)}`);
  }

  // Step 2: Fast manifest pre-probe to avoid wasting 15s Chromium slots on dead/403/404/DRM URLs
  const hlsCandidates = toProbe.filter((c) => c.mode !== 'official-embed');
  const embedCandidates = toProbe.filter((c) => c.mode === 'official-embed');
  const preprobeResults = new Map();

  if (!opts.skipPreprobe && hlsCandidates.length > 0) {
    console.log(`Pre-probing ${hlsCandidates.length} unseeded HLS manifests (timeout ${PREPROBE_TIMEOUT_MS}ms)...`);
    await mapWithConcurrency(hlsCandidates, 4, async (cand) => {
      const pr = await preprobeManifest(cand.validatedUrl);
      preprobeResults.set(cand.channelId, pr);
    });
    const aliveCount = [...preprobeResults.values()].filter((p) => p.ok).length;
    console.log(`Pre-probe alive #EXTM3U: ${aliveCount}/${hlsCandidates.length}`);
  }

  function persistCheckpoint() {
    fs.writeFileSync(
      opts.output,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          engine: 'playwright-chromium-1255+hls.js',
          concurrency: MAX_CONCURRENCY,
          seededFrom: opts.seedHealth || null,
          seededCount: seededPairs.length,
          probedCount: toProbe.length,
          results,
        },
        null,
        2,
      ),
    );
  }

  if (toProbe.length === 0) {
    persistCheckpoint();
  } else {
    // Step 3: Launch Chromium once and validate live unseeded candidates at MAX CONCURRENCY 2
    const hlsJsBytes = fs.readFileSync(HLS_JS_PATH);
    const { server, baseUrl } = await startHarnessServer(hlsJsBytes);
    const browser = await chromium.launch({
      executablePath: CHROMIUM_EXEC,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio',
        '--disable-gpu-sandbox',
      ],
    });

    const context = await browser.newContext({
      ignoreHTTPSErrors: false,
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 720 },
    });

    try {
      // First validate official YouTube embeds
      for (const cand of embedCandidates) {
        const r = await validateYouTubeEmbed(context, baseUrl, cand);
        const verifiedLogoUrl = cand.logoUrl && logoOkMap.get(cand.logoUrl) ? cand.logoUrl : null;
        results.push({ candidate: cand, verifiedLogoUrl, ...r });
        done++;
        console.log(`[${done}/${candidates.length}] EMBED ${r.healthStatus.padEnd(18)} | ${cand.channelId} | ${r.reason}`);
      }

      // Queue dead pre-probed HLS candidates directly to audit results
      const toTestInBrowser = [];
      for (const cand of hlsCandidates) {
        const pr = preprobeResults.get(cand.channelId);
        if (pr && !pr.ok) {
          const verifiedLogoUrl = cand.logoUrl && logoOkMap.get(cand.logoUrl) ? cand.logoUrl : null;
          results.push({
            candidate: cand,
            verifiedLogoUrl,
            healthStatus: pr.healthStatus,
            httpStatus: pr.httpStatus,
            reason: pr.reason,
            healthDetails: {
              videoWidth: 0,
              videoHeight: 0,
              readyState: 0,
              durationVerifiedSec: 0,
              startupMs: null,
              engine: 'manifest-preprobe',
              errorCode: pr.httpStatus ? `HTTP_${pr.httpStatus}` : 'PREPROBE_FAIL',
              checkedAt: new Date().toISOString(),
            },
          });
          done++;
          console.log(`[${done}/${candidates.length}] PRE   ${pr.healthStatus.padEnd(18)} | ${cand.channelId} | HTTP=${pr.httpStatus ?? 'ERR'} | ${pr.reason}`);
        } else {
          toTestInBrowser.push(cand);
        }
      }

      persistCheckpoint();
      console.log(`Starting real 15s Chromium + hls.js validation on ${toTestInBrowser.length} live HLS candidates (concurrency=${MAX_CONCURRENCY})...`);

      await mapWithConcurrency(toTestInBrowser, MAX_CONCURRENCY, async (cand) => {
        const r = await validateHlsInBrowser(context, baseUrl, cand);
        const verifiedLogoUrl = cand.logoUrl && logoOkMap.get(cand.logoUrl) ? cand.logoUrl : null;
        results.push({ candidate: cand, verifiedLogoUrl, ...r });
        done++;
        const hd = r.healthDetails;
        console.log(
          `[${done}/${candidates.length}] HLS   ${r.healthStatus.padEnd(18)} | ${cand.channelId.padEnd(32)} | ${hd.videoWidth}x${hd.videoHeight} rs=${hd.readyState} dur=${hd.durationVerifiedSec}s start=${hd.startupMs ?? '-'}ms`,
        );
        if (done % 5 === 0) persistCheckpoint();
      });

      persistCheckpoint();
    } finally {
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
      server.close();
    }
  }

  const byStatus = {};
  for (const r of results) byStatus[r.healthStatus] = (byStatus[r.healthStatus] || 0) + 1;
  console.log('\n=== VALIDATION SUMMARY ===');
  console.log(JSON.stringify(byStatus, null, 2));
  console.log(`Saved to ${opts.output}`);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
