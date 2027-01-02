#!/usr/bin/env node
/**
 * R09 — Real 15-Second Audiovisual Channel Health Probe (AGENT-02)
 *
 * Validates all entries in data/playback.approved.json using headless Chromium
 * (Playwright) + local hls.js served from http://127.0.0.1:<port>.
 *
 * Design guarantees:
 * - Never modifies data/catalog.metadata.json or data/playback.approved.json.
 * - Never proxies media, spoofs headers, or bypasses DRM/access controls.
 * - Reads video.videoWidth, video.videoHeight, video.readyState, and currentTime
 *   BEFORE calling hls.destroy(), because hls.destroy() resets them to 0.
 * - Samples playback continuously during the >= 15s hold after first decoded frame.
 * - For official-embed entries, checks HTTP reachability and framing headers
 *   (X-Frame-Options / CSP frame-ancestors) without claiming decoded video metrics.
 * - Runs a lightweight GET check (first 4KB, 5s timeout) when Chromium fails with
 *   status 0 / network error to separate CORS/browser-compat issues from 403/404/dead.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../apps/web/node_modules/@playwright/test/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CHROMIUM_EXECUTABLE = '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const HLS_JS_PATH = path.join(ROOT_DIR, 'apps/web/node_modules/hls.js/dist/hls.min.js');
const PLAYBACK_PATH = path.join(ROOT_DIR, 'data/playback.approved.json');
const CATALOG_PATH = path.join(ROOT_DIR, 'data/catalog.metadata.json');
const DEFAULT_OUTPUT_PATH = path.join(ROOT_DIR, 'data/channel.health.r09.json');

const ALL_STATUSES = [
  'verified_playback',
  'source_available',
  'access_denied',
  'unavailable',
  'unconfirmed_compat',
];

const CONFIG = {
  concurrency: 3,
  minHoldSeconds: 15,
  minContinuousAdvanceSeconds: 11,
  minVideoWidth: 1,
  minReadyState: 2,
  manifestTimeoutMs: 8000,
  fragTimeoutMs: 10000,
  hardChannelTimeoutMs: 30000,
  inPageSafetyTimeoutMs: 28500,
  sampleIntervalMs: 500,
  secondaryFetchTimeoutMs: 5000,
  secondaryMaxBytes: 4096,
  embedFetchTimeoutMs: 8000,
  embedMaxBytes: 24576,
  flushEvery: 15,
};

function parseArgs(argv) {
  const args = {
    limit: null,
    ids: null,
    output: DEFAULT_OUTPUT_PATH,
    concurrency: CONFIG.concurrency,
    resume: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--limit' && argv[i + 1]) {
      args.limit = Number.parseInt(argv[++i], 10);
    } else if (token === '--ids' && argv[i + 1]) {
      args.ids = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (token === '--output' && argv[i + 1]) {
      args.output = path.resolve(ROOT_DIR, argv[++i]);
    } else if (token === '--concurrency' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 3) {
        args.concurrency = parsed;
      }
    } else if (token === '--resume') {
      args.resume = true;
    }
  }
  return args;
}

function emptyStatusCounts() {
  return {
    verified_playback: 0,
    source_available: 0,
    access_denied: 0,
    unavailable: 0,
    unconfirmed_compat: 0,
  };
}

function computeMedian(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2 === 1) return Math.round(nums[mid]);
  return Math.round((nums[mid - 1] + nums[mid]) / 2);
}

function buildSummary(results) {
  const byStatus = emptyStatusCounts();
  const brByStatus = emptyStatusCounts();
  const intlByStatus = emptyStatusCounts();
  const allStartups = [];
  const brStartups = [];
  const intlStartups = [];
  let brTotal = 0;
  let intlTotal = 0;

  for (const r of results) {
    if (r.healthStatus in byStatus) byStatus[r.healthStatus]++;
    if (typeof r.startupMs === 'number' && r.healthStatus === 'verified_playback') {
      allStartups.push(r.startupMs);
    }
    if (r.country === 'BR') {
      brTotal++;
      if (r.healthStatus in brByStatus) brByStatus[r.healthStatus]++;
      if (typeof r.startupMs === 'number' && r.healthStatus === 'verified_playback') {
        brStartups.push(r.startupMs);
      }
    } else {
      intlTotal++;
      if (r.healthStatus in intlByStatus) intlByStatus[r.healthStatus]++;
      if (typeof r.startupMs === 'number' && r.healthStatus === 'verified_playback') {
        intlStartups.push(r.startupMs);
      }
    }
  }

  return {
    totalTested: results.length,
    byStatus,
    brazil: {
      total: brTotal,
      byStatus: brByStatus,
      medianStartupMs: computeMedian(brStartups),
    },
    international: {
      total: intlTotal,
      byStatus: intlByStatus,
      medianStartupMs: computeMedian(intlStartups),
    },
    medianStartupMs: computeMedian(allStartups),
  };
}

function buildHarnessHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Vito IPTV R09 Channel Health Harness</title>
  <style>
    body { margin: 0; background: #000; color: #fff; font-family: monospace; }
    video { width: 640px; height: 360px; background: #111; }
  </style>
  <script src="/hls.min.js"></script>
</head>
<body>
  <video id="v" muted playsinline autoplay></video>
  <script>
    window.__probeChannel = function (url, cfg) {
      return new Promise((resolve) => {
        const video = document.getElementById('v');
        const loadStartAt = performance.now();
        let settled = false;
        let hls = null;
        let pollTimer = null;
        let safetyTimer = null;
        let mediaRecoverAttempts = 0;

        const state = {
          manifestParsed: false,
          manifestStatus: null,
          lastHttpStatus: null,
          failedUrl: null,
          fatalError: null,
          nonFatalErrors: [],
          levelsSummary: [],
          firstFrameAt: null,
          startupMs: null,
          startCurrentTime: null,
          lastSampleAt: null,
          lastCurrentTime: null,
          continuousAdvanceSec: 0,
          rawCurrentTimeDeltaSec: 0,
          holdWallSec: 0,
          peakVideoWidth: 0,
          peakVideoHeight: 0,
          peakReadyState: 0,
          finalVideoWidth: 0,
          finalVideoHeight: 0,
          finalReadyState: 0,
          finalCurrentTime: 0,
          lastFrameVideoWidth: 0,
          lastFrameVideoHeight: 0,
          lastFrameReadyState: 0,
          stalledSamples: 0,
          decodedSamples: 0,
          totalVideoFrames: null,
          droppedVideoFrames: null,
          mediaErrorCode: null,
          mediaErrorMessage: null,
          playRejectedReason: null,
          timedOut: false,
          codecsHint: [],
        };

        function snapshotVideoMetrics() {
          const vw = Number(video.videoWidth || 0);
          const vh = Number(video.videoHeight || 0);
          const rs = Number(video.readyState || 0);
          const ct = Number.isFinite(video.currentTime) ? Number(video.currentTime) : 0;

          state.finalVideoWidth = vw;
          state.finalVideoHeight = vh;
          state.finalReadyState = rs;
          state.finalCurrentTime = Number(ct.toFixed(3));

          if (vw > state.peakVideoWidth) state.peakVideoWidth = vw;
          if (vh > state.peakVideoHeight) state.peakVideoHeight = vh;
          if (rs > state.peakReadyState) state.peakReadyState = rs;

          if (vw > 0 && rs >= 2) {
            state.lastFrameVideoWidth = vw;
            state.lastFrameVideoHeight = vh;
            state.lastFrameReadyState = rs;
          }

          if (typeof video.getVideoPlaybackQuality === 'function') {
            try {
              const q = video.getVideoPlaybackQuality();
              state.totalVideoFrames = q.totalVideoFrames;
              state.droppedVideoFrames = q.droppedVideoFrames;
            } catch (_) {}
          }

          if (video.error) {
            state.mediaErrorCode = video.error.code;
            state.mediaErrorMessage = video.error.message || null;
          }
          return { vw, vh, rs, ct };
        }

        function finish(reason) {
          if (settled) return;
          settled = true;
          if (pollTimer) clearInterval(pollTimer);
          if (safetyTimer) clearTimeout(safetyTimer);

          // CRITICAL: capture <video> metrics BEFORE calling hls.destroy(),
          // because hls.destroy() resets videoWidth, videoHeight, and readyState to 0.
          snapshotVideoMetrics();

          const now = performance.now();
          if (state.firstFrameAt !== null) {
            state.holdWallSec = Number(((now - state.firstFrameAt) / 1000).toFixed(2));
          }
          state.totalElapsedMs = Math.round(now - loadStartAt);
          state.finishReason = reason;
          state.continuousAdvanceSec = Number(state.continuousAdvanceSec.toFixed(2));
          state.rawCurrentTimeDeltaSec = Number(state.rawCurrentTimeDeltaSec.toFixed(2));

          try {
            if (hls) {
              hls.destroy();
              hls = null;
            }
          } catch (_) {}

          try {
            video.pause();
            video.removeAttribute('src');
            video.load();
          } catch (_) {}

          resolve(state);
        }

        if (typeof window.Hls === 'undefined' || !window.Hls.isSupported()) {
          state.fatalError = {
            type: 'MEDIA_ERROR',
            details: 'hls_js_mse_unsupported',
            httpStatus: null,
            url: url,
            reason: 'HLS.js / MSE is not supported in this Chromium context.',
          };
          finish('mse_unsupported');
          return;
        }

        const Hls = window.Hls;
        hls = new Hls({
          enableWorker: false,
          lowLatencyMode: false,
          manifestLoadingTimeOut: cfg.manifestTimeoutMs,
          manifestLoadingMaxRetry: 1,
          manifestLoadingRetryDelay: 500,
          levelLoadingTimeOut: cfg.manifestTimeoutMs,
          levelLoadingMaxRetry: 1,
          levelLoadingRetryDelay: 500,
          fragLoadingTimeOut: cfg.fragTimeoutMs,
          fragLoadingMaxRetry: 1,
          fragLoadingRetryDelay: 500,
          maxBufferLength: 20,
          maxMaxBufferLength: 30,
          startFragPrefetch: true,
          capLevelToPlayerSize: false,
        });

        function onSample() {
          if (settled) return;
          const now = performance.now();
          const { vw, vh, rs, ct } = snapshotVideoMetrics();

          if (state.firstFrameAt === null) {
            if (vw >= cfg.minVideoWidth && rs >= cfg.minReadyState && ct > 0) {
              state.firstFrameAt = now;
              state.startupMs = Math.round(now - loadStartAt);
              state.startCurrentTime = ct;
              state.lastSampleAt = now;
              state.lastCurrentTime = ct;
              state.decodedSamples = 1;
            }
            return;
          }

          const dtWallSec = Math.max(0.05, (now - state.lastSampleAt) / 1000);
          const dtMediaSec = ct - state.lastCurrentTime;
          state.lastSampleAt = now;
          state.lastCurrentTime = ct;

          if (vw > 0 && rs >= 2) {
            state.decodedSamples++;
          }

          if (dtMediaSec > 0.01) {
            // Clamp positive advance per tick to prevent live-edge seek jumps from
            // artificially inflating verified continuous playback duration.
            const clampedAdvance = Math.min(dtMediaSec, dtWallSec * 1.5);
            state.continuousAdvanceSec += clampedAdvance;
          } else {
            state.stalledSamples++;
          }

          const rawDelta = ct - state.startCurrentTime;
          if (rawDelta > state.rawCurrentTimeDeltaSec) {
            state.rawCurrentTimeDeltaSec = rawDelta;
          }

          const holdElapsedSec = (now - state.firstFrameAt) / 1000;
          if (holdElapsedSec >= cfg.minHoldSeconds + 0.2) {
            finish('hold_complete');
          }
        }

        hls.on(Hls.Events.MANIFEST_LOADED, (_, data) => {
          state.manifestStatus = data?.networkDetails?.status ?? 200;
          state.lastHttpStatus = state.manifestStatus;
        });

        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
          state.manifestParsed = true;
          const levels = Array.isArray(data?.levels) ? data.levels : [];
          state.levelsSummary = levels.slice(0, 6).map((lv) => ({
            width: lv.width || 0,
            height: lv.height || 0,
            videoCodec: lv.videoCodec || null,
            audioCodec: lv.audioCodec || null,
          }));
          const codecSet = new Set();
          for (const lv of levels) {
            if (lv.videoCodec) codecSet.add(lv.videoCodec);
            if (lv.audioCodec) codecSet.add(lv.audioCodec);
          }
          state.codecsHint = Array.from(codecSet).slice(0, 8);
          video.play().catch((err) => {
            state.playRejectedReason = err && err.message ? String(err.message) : String(err);
          });
        });

        hls.on(Hls.Events.FRAG_LOADED, (_, data) => {
          const st = data?.networkDetails?.status;
          if (typeof st === 'number' && st > 0) {
            state.lastHttpStatus = st;
          }
        });

        hls.on(Hls.Events.ERROR, (_, data) => {
          if (settled) return;
          const code = typeof data?.response?.code === 'number' ? data.response.code : null;
          const errUrl = data?.url || data?.context?.url || data?.frag?.url || url;
          const details = String(data?.details || 'unknown');
          const reason = data?.reason ? String(data.reason) : (data?.error?.message ? String(data.error.message) : null);

          if (code !== null && code > 0) {
            state.lastHttpStatus = code;
          }

          if (!data?.fatal) {
            if (state.nonFatalErrors.length < 8) {
              state.nonFatalErrors.push({ type: String(data?.type || ''), details, code });
            }
            return;
          }

          // Allow one automatic recovery attempt for fatal MEDIA_ERROR before failing.
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoverAttempts < 1) {
            mediaRecoverAttempts++;
            if (state.nonFatalErrors.length < 8) {
              state.nonFatalErrors.push({ type: 'MEDIA_ERROR_RECOVER', details, code });
            }
            try {
              hls.recoverMediaError();
              return;
            } catch (_) {}
          }

          state.failedUrl = errUrl;
          state.fatalError = {
            type: String(data.type || 'OTHER_ERROR'),
            details,
            httpStatus: code,
            url: errUrl,
            reason,
          };
          finish('fatal_error');
        });

        video.addEventListener('error', () => {
          if (settled) return;
          snapshotVideoMetrics();
          if (!state.fatalError) {
            state.fatalError = {
              type: 'VIDEO_ELEMENT_ERROR',
              details: 'video_error_code_' + (video.error?.code ?? 'unknown'),
              httpStatus: state.lastHttpStatus,
              url,
              reason: video.error?.message || null,
            };
          }
        }, { once: true });

        const onFirstFrameEvent = () => {
          if (state.firstFrameAt === null) {
            onSample();
          }
        };
        video.addEventListener('loadeddata', onFirstFrameEvent);
        video.addEventListener('playing', onFirstFrameEvent);
        video.addEventListener('timeupdate', onFirstFrameEvent);

        pollTimer = setInterval(onSample, cfg.sampleIntervalMs);
        safetyTimer = setTimeout(() => {
          state.timedOut = true;
          finish('hard_timeout');
        }, cfg.inPageSafetyTimeoutMs);

        try {
          hls.loadSource(url);
          hls.attachMedia(video);
        } catch (err) {
          state.fatalError = {
            type: 'ATTACH_ERROR',
            details: 'hls_attach_failed',
            httpStatus: null,
            url,
            reason: err && err.message ? String(err.message) : String(err),
          };
          finish('attach_error');
        }
      });
    };
  </script>
</body>
</html>`;
}

function startHarnessServer() {
  const hlsMinJs = fs.readFileSync(HLS_JS_PATH);
  const html = buildHarnessHtml();
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/hls.min.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(hlsMinJs);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, origin: `http://127.0.0.1:${addr.port}`, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function readPrefix(response, maxBytes) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(Buffer.from(slice));
        total += slice.byteLength;
        if (total >= maxBytes) break;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch (_) {}
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function secondaryGetCheck(targetUrl, harnessOrigin, timeoutMs = CONFIG.secondaryFetchTimeoutMs, maxBytes = CONFIG.secondaryMaxBytes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Origin: harnessOrigin,
        Accept: '*/*',
      },
    });
    const acao = res.headers.get('access-control-allow-origin');
    const contentType = res.headers.get('content-type');
    const xfo = res.headers.get('x-frame-options');
    const csp = res.headers.get('content-security-policy');
    const bodyPrefix = await readPrefix(res, maxBytes);
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url,
      acao,
      contentType,
      xfo,
      csp,
      bodyPrefix,
      error: null,
    };
  } catch (err) {
    const causeCode = err?.cause?.code || err?.code || null;
    const isTimeout = err?.name === 'AbortError' || causeCode === 'UND_ERR_CONNECT_TIMEOUT';
    return {
      ok: false,
      status: null,
      finalUrl: null,
      acao: null,
      contentType: null,
      xfo: null,
      csp: null,
      bodyPrefix: '',
      error: isTimeout ? 'timeout' : (causeCode || err?.message || String(err)),
    };
  } finally {
    clearTimeout(timer);
  }
}

function isGeoBlockText(text) {
  if (!text) return false;
  return /\b(geo[- ]?block|geo[- ]?restrict|not available in your (country|region)|country is blocked|territory|region restricted|forbidden in your)\b/i.test(text);
}

function acaoAllowsOrigin(acao, origin) {
  if (!acao) return false;
  const trimmed = acao.trim();
  if (trimmed === '*') return true;
  if (trimmed === origin) return true;
  return trimmed.split(/\s+/).includes(origin);
}

function hasBlockingFramePolicy(xfo, csp, harnessOrigin) {
  if (xfo) {
    const norm = xfo.trim().toUpperCase();
    if (norm === 'DENY' || norm === 'SAMEORIGIN') {
      return `X-Frame-Options: ${xfo.trim()}`;
    }
  }
  if (csp) {
    const match = csp.match(/frame-ancestors\s+([^;]+)/i);
    if (match) {
      const value = match[1].trim();
      const tokens = value.split(/\s+/);
      const allowsAll = tokens.includes('*') || tokens.includes('http:') || tokens.includes('https:') || tokens.includes(harnessOrigin);
      if (!allowsAll) {
        return `CSP frame-ancestors ${value}`;
      }
    }
  }
  return null;
}

async function probeOfficialEmbed(entry, meta, harnessOrigin) {
  const checkedAt = new Date().toISOString();
  const check = await secondaryGetCheck(
    entry.validatedUrl,
    harnessOrigin,
    CONFIG.embedFetchTimeoutMs,
    CONFIG.embedMaxBytes,
  );

  let healthStatus = 'unavailable';
  let errorCode = null;
  let errorDetail = null;

  if (check.status === 401 || check.status === 403 || check.status === 451) {
    healthStatus = 'access_denied';
    errorCode = check.status === 451 || isGeoBlockText(check.bodyPrefix) ? 'GEO_BLOCKED' : 'ACCESS_DENIED';
    errorDetail = `Official embed returned HTTP ${check.status}.`;
  } else if (check.status === 404 || check.status === 410 || (check.status !== null && check.status >= 500) || check.status === null) {
    healthStatus = 'unavailable';
    errorCode = check.error === 'timeout' ? 'NETWORK_TIMEOUT' : 'SOURCE_UNAVAILABLE';
    errorDetail = check.status !== null
      ? `Official embed returned HTTP ${check.status}.`
      : `Official embed unreachable (${check.error}).`;
  } else if (check.status >= 200 && check.status < 300) {
    const frameBlock = hasBlockingFramePolicy(check.xfo, check.csp, harnessOrigin);
    if (frameBlock) {
      healthStatus = 'unconfirmed_compat';
      errorCode = 'FORMAT_UNSUPPORTED';
      errorDetail = `Official embed HTTP ${check.status}, but framing restricted (${frameBlock}).`;
    } else if (/VIDEO_UNAVAILABLE|This video is unavailable|Video unavailable|has been removed/i.test(check.bodyPrefix)) {
      healthStatus = 'unavailable';
      errorCode = 'SOURCE_UNAVAILABLE';
      errorDetail = 'Official embed HTML returned HTTP 200 but indicated video unavailable.';
    } else {
      healthStatus = 'source_available';
      errorCode = null;
      const xfoInfo = check.xfo ? `X-Frame-Options=${check.xfo}` : 'no X-Frame-Options';
      const cspMatch = check.csp ? check.csp.match(/frame-ancestors\s+([^;]+)/i) : null;
      const cspInfo = cspMatch ? `frame-ancestors=${cspMatch[1].trim()}` : 'no frame-ancestors restriction';
      errorDetail = `Cross-origin official embed reachable (HTTP ${check.status}, ${xfoInfo}, ${cspInfo}); decoded video metrics are not directly readable across origin.`;
    }
  } else {
    healthStatus = 'unconfirmed_compat';
    errorCode = 'FORMAT_UNSUPPORTED';
    errorDetail = `Official embed returned unexpected HTTP ${check.status}.`;
  }

  return {
    channelId: entry.channelId,
    name: meta?.name ?? entry.channelId,
    country: meta?.country ?? 'UNKNOWN',
    category: meta?.category ?? 'Outros',
    mode: entry.mode,
    url: entry.validatedUrl,
    healthStatus,
    startupMs: null,
    videoWidth: 0,
    videoHeight: 0,
    readyState: 0,
    durationVerifiedSec: 0,
    httpStatus: check.status,
    errorCode,
    errorDetail,
    checkedAt,
    engine: 'official-embed-http-check',
  };
}

function classifyDirectHls(probe, signals, secondaryCheck, harnessOrigin) {
  const fatal = probe.fatalError;
  const videoWidth = probe.finalVideoWidth > 0 ? probe.finalVideoWidth : probe.lastFrameVideoWidth;
  const videoHeight = probe.finalVideoHeight > 0 ? probe.finalVideoHeight : probe.lastFrameVideoHeight;
  const readyState = probe.finalReadyState >= 2 ? probe.finalReadyState : probe.lastFrameReadyState;
  const hadFrame = probe.peakVideoWidth >= CONFIG.minVideoWidth && probe.peakReadyState >= CONFIG.minReadyState && probe.firstFrameAt !== null;
  const durationVerifiedSec = Number((probe.continuousAdvanceSec || 0).toFixed(2));
  const httpStatus = secondaryCheck?.status ?? fatal?.httpStatus ?? probe.lastHttpStatus ?? probe.manifestStatus ?? null;
  const corsHeader = secondaryCheck?.acao ?? null;

  // 1. Verified playback: >= 15s wall hold, >= 11s continuous clamped media advance,
  //    active videoWidth > 0 & readyState >= 2 captured BEFORE hls.destroy(), no fatal error.
  if (
    !fatal &&
    hadFrame &&
    videoWidth >= CONFIG.minVideoWidth &&
    readyState >= CONFIG.minReadyState &&
    probe.holdWallSec >= CONFIG.minHoldSeconds - 0.1 &&
    durationVerifiedSec >= CONFIG.minContinuousAdvanceSeconds
  ) {
    return {
      healthStatus: 'verified_playback',
      httpStatus: probe.manifestStatus ?? probe.lastHttpStatus ?? 200,
      errorCode: null,
      errorDetail: probe.stalledSamples > 2
        ? `Sustained ${durationVerifiedSec}s playback (${probe.holdWallSec}s hold, ${probe.stalledSamples} low-advance sample(s)).`
        : null,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // Extract browser clues
  const corsBlockedInBrowser = signals.corsMessages.length > 0;
  const reqFailures = signals.failedRequests.slice(0, 3).join('; ');
  const fatalDetails = fatal ? `${fatal.type}/${fatal.details}` : null;
  const fatalReason = fatal?.reason || null;

  // 2. If playback DID decode frames for some duration without a fatal error (e.g., slow start -> hit 30s timeout, or stalled short of 15s)
  if (hadFrame && !fatal) {
    return {
      healthStatus: 'source_available',
      httpStatus: probe.manifestStatus ?? probe.lastHttpStatus ?? 200,
      errorCode: probe.timedOut ? 'NETWORK_TIMEOUT' : null,
      errorDetail: `Decoded ${videoWidth}x${videoHeight} and played ${durationVerifiedSec}s across ${probe.holdWallSec}s hold (did not reach >=${CONFIG.minHoldSeconds}s hold / >=${CONFIG.minContinuousAdvanceSeconds}s continuous advance; reason=${probe.finishReason}, stalledSamples=${probe.stalledSamples}).`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 3. Explicit HTTP access denial / geo-block (from fatal response or secondary GET)
  if (httpStatus === 401 || httpStatus === 403 || httpStatus === 451) {
    const geo = httpStatus === 451 || isGeoBlockText(secondaryCheck?.bodyPrefix) || isGeoBlockText(fatalReason);
    return {
      healthStatus: 'access_denied',
      httpStatus,
      errorCode: geo ? 'GEO_BLOCKED' : 'ACCESS_DENIED',
      errorDetail: [
        `HTTP ${httpStatus}`,
        fatalDetails ? `(${fatalDetails})` : null,
        hadFrame ? `after ${durationVerifiedSec}s playback` : null,
        geo ? 'geo/region block indicated' : null,
      ].filter(Boolean).join(' '),
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 4. Explicit HTTP 404 / 410 / 5xx unavailability (from fatal response or secondary GET)
  if (httpStatus === 404 || httpStatus === 410 || (httpStatus !== null && httpStatus >= 500)) {
    return {
      healthStatus: 'unavailable',
      httpStatus,
      errorCode: 'SOURCE_UNAVAILABLE',
      errorDetail: [
        `HTTP ${httpStatus}`,
        fatalDetails ? `(${fatalDetails})` : null,
        hadFrame ? `after ${durationVerifiedSec}s playback` : null,
      ].filter(Boolean).join(' '),
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 5. Browser CORS block or status-0 with HTTP 200 outside browser -> unconfirmed_compat
  if (secondaryCheck && secondaryCheck.status !== null && secondaryCheck.status >= 200 && secondaryCheck.status < 300) {
    const allowsLocal = acaoAllowsOrigin(corsHeader, harnessOrigin);
    const redirectedHttp = secondaryCheck.finalUrl && secondaryCheck.finalUrl.startsWith('http://');
    if (corsBlockedInBrowser || !allowsLocal) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus: secondaryCheck.status,
        errorCode: 'CORS_BLOCKED',
        errorDetail: `Browser blocked (${fatalDetails || 'network_error'}), but GET returned HTTP ${secondaryCheck.status} with Access-Control-Allow-Origin=${corsHeader ? JSON.stringify(corsHeader) : 'absent'}.`,
        videoWidth,
        videoHeight,
        readyState,
        durationVerifiedSec,
      };
    }
    if (redirectedHttp) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus: secondaryCheck.status,
        errorCode: 'FORMAT_UNSUPPORTED',
        errorDetail: `Browser failed (${fatalDetails || reqFailures}); secondary GET redirected to cleartext HTTP (${secondaryCheck.finalUrl}).`,
        videoWidth,
        videoHeight,
        readyState,
        durationVerifiedSec,
      };
    }
    const nonM3u8 = secondaryCheck.bodyPrefix && !secondaryCheck.bodyPrefix.trimStart().startsWith('#EXTM3U');
    if (nonM3u8 && (fatal?.details?.includes('Parsing') || fatal?.details?.includes('manifest'))) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus: secondaryCheck.status,
        errorCode: 'FORMAT_UNSUPPORTED',
        errorDetail: `HTTP 200 returned non-HLS/unexpected payload (${secondaryCheck.contentType || 'unknown content-type'}).`,
        videoWidth,
        videoHeight,
        readyState,
        durationVerifiedSec,
      };
    }
    if (reqFailures.includes('ERR_CERT') || reqFailures.includes('ERR_SSL')) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus: secondaryCheck.status,
        errorCode: 'NETWORK_ERROR',
        errorDetail: `Chromium TLS error (${reqFailures}), while Node GET returned HTTP ${secondaryCheck.status}.`,
        videoWidth,
        videoHeight,
        readyState,
        durationVerifiedSec,
      };
    }
    if (fatal?.type === 'MEDIA_ERROR' || /codec|bufferAddCodec|incompatible/i.test(`${fatalDetails || ''} ${fatalReason || ''}`)) {
      return {
        healthStatus: 'unconfirmed_compat',
        httpStatus: secondaryCheck.status,
        errorCode: 'CODEC_UNSUPPORTED',
        errorDetail: `Stream reachable (HTTP ${secondaryCheck.status}), codec/MSE error in headless Chromium (${fatalDetails}${fatalReason ? `: ${fatalReason}` : ''}).`,
        videoWidth,
        videoHeight,
        readyState,
        durationVerifiedSec,
      };
    }
    if (hadFrame) {
      return {
        healthStatus: 'source_available',
        httpStatus: secondaryCheck.status,
        errorCode: 'NETWORK_ERROR',
        errorDetail: `Stream played ${durationVerifiedSec}s before fatal error (${fatalDetails || 'unknown'}${reqFailures ? `; ${reqFailures}` : ''}).`,
        videoWidth,
        videoHeight,
        readyState,
        durationVerifiedSec,
      };
    }
    return {
      healthStatus: 'unconfirmed_compat',
      httpStatus: secondaryCheck.status,
      errorCode: corsBlockedInBrowser ? 'CORS_BLOCKED' : 'NETWORK_ERROR',
      errorDetail: `Browser failed (${fatalDetails || 'network_error'}${reqFailures ? `; ${reqFailures}` : ''}) while secondary GET returned HTTP ${secondaryCheck.status} (ACAO=${corsHeader || 'absent'}).`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 6. Browser CORS error without HTTP 200 secondary confirmation
  if (corsBlockedInBrowser) {
    return {
      healthStatus: 'unconfirmed_compat',
      httpStatus,
      errorCode: 'CORS_BLOCKED',
      errorDetail: `CORS policy blocked in Chromium (${signals.corsMessages[0].slice(0, 180)})${secondaryCheck?.error ? `; secondary GET error=${secondaryCheck.error}` : ''}.`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 7. Key system / DRM / codec / manifest parsing incompatibilities
  if (fatal?.type === 'KEY_SYSTEM_ERROR' || /keysystem/i.test(fatal?.details || '')) {
    return {
      healthStatus: 'access_denied',
      httpStatus,
      errorCode: 'DRM_PROTECTED',
      errorDetail: `DRM/KeySystem required (${fatalDetails}).`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  if (
    fatal?.type === 'MEDIA_ERROR' ||
    fatal?.type === 'VIDEO_ELEMENT_ERROR' ||
    fatal?.details === 'hls_js_mse_unsupported' ||
    /codec|manifestParsingError|incompatible|appendError/i.test(`${fatalDetails || ''} ${fatalReason || ''}`)
  ) {
    const codecHint = probe.codecsHint?.length ? ` codecs=[${probe.codecsHint.join(', ')}]` : '';
    return {
      healthStatus: hadFrame ? 'source_available' : 'unconfirmed_compat',
      httpStatus,
      errorCode: fatal?.details?.includes('manifestParsingError') ? 'FORMAT_UNSUPPORTED' : 'CODEC_UNSUPPORTED',
      errorDetail: `${hadFrame ? `Played ${durationVerifiedSec}s then failed: ` : ''}${fatalDetails}${fatalReason ? `: ${fatalReason}` : ''}${codecHint}`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 8. Secondary GET failed outright (DNS, connection refused, timeout, TLS) or manifest load failed with status 0
  if (secondaryCheck && secondaryCheck.status === null) {
    const isTimeout = secondaryCheck.error === 'timeout' || /TimeOut|timeout/i.test(fatalDetails || '');
    return {
      healthStatus: 'unavailable',
      httpStatus: null,
      errorCode: isTimeout ? 'NETWORK_TIMEOUT' : 'SOURCE_UNAVAILABLE',
      errorDetail: `Browser failed (${fatalDetails || 'no_decode'}${reqFailures ? `; ${reqFailures}` : ''}); secondary GET failed (${secondaryCheck.error}).`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 9. Manifest parsed in browser, no fatal 403/404/CORS/codec error, timed out before decode
  if (probe.manifestParsed && !fatal) {
    const codecHint = probe.codecsHint?.length ? ` codecs=[${probe.codecsHint.join(', ')}]` : '';
    return {
      healthStatus: 'source_available',
      httpStatus: probe.manifestStatus ?? 200,
      errorCode: probe.timedOut ? 'NETWORK_TIMEOUT' : null,
      errorDetail: `Manifest reachable (HTTP ${probe.manifestStatus ?? 200}) and parsed, but no video decoded within ${CONFIG.hardChannelTimeoutMs / 1000}s.${codecHint}`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  // 10. Fatal timeout or remaining network failure
  if (hadFrame) {
    return {
      healthStatus: 'source_available',
      httpStatus,
      errorCode: /TimeOut|timeout/i.test(fatalDetails || '') ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR',
      errorDetail: `Played ${durationVerifiedSec}s before ${fatalDetails || probe.finishReason}.`,
      videoWidth,
      videoHeight,
      readyState,
      durationVerifiedSec,
    };
  }

  const isTimeout = probe.timedOut || /TimeOut|timeout/i.test(fatalDetails || '');
  return {
    healthStatus: 'unavailable',
    httpStatus,
    errorCode: isTimeout ? 'NETWORK_TIMEOUT' : 'SOURCE_UNAVAILABLE',
    errorDetail: [
      fatalDetails || probe.finishReason || 'failed_without_decode',
      fatalReason,
      reqFailures || null,
      probe.playRejectedReason ? `play_rejected=${probe.playRejectedReason}` : null,
    ].filter(Boolean).join('; ').slice(0, 300),
    videoWidth,
    videoHeight,
    readyState,
    durationVerifiedSec,
  };
}

async function probeDirectHls(browser, entry, meta, harnessUrl, harnessOrigin) {
  const checkedAt = new Date().toISOString();
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const page = await context.newPage();

  const signals = {
    corsMessages: [],
    failedRequests: [],
    httpErrorResponses: [],
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/cors|access-control-allow-origin/i.test(txt)) {
        signals.corsMessages.push(txt);
      }
    }
  });

  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText || 'failed';
    if (errText !== 'net::ERR_ABORTED' && signals.failedRequests.length < 6) {
      signals.failedRequests.push(`${errText} (${req.url().slice(0, 90)})`);
    }
  });

  page.on('response', (res) => {
    const st = res.status();
    if (st >= 400 && signals.httpErrorResponses.length < 6) {
      signals.httpErrorResponses.push({ status: st, url: res.url() });
    }
  });

  let probe = null;
  let hardTimer = null;

  try {
    await page.goto(harnessUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });

    const evalPromise = page.evaluate(
      ({ url, cfg }) => window.__probeChannel(url, cfg),
      {
        url: entry.validatedUrl,
        cfg: {
          manifestTimeoutMs: CONFIG.manifestTimeoutMs,
          fragTimeoutMs: CONFIG.fragTimeoutMs,
          inPageSafetyTimeoutMs: CONFIG.inPageSafetyTimeoutMs,
          minHoldSeconds: CONFIG.minHoldSeconds,
          minVideoWidth: CONFIG.minVideoWidth,
          minReadyState: CONFIG.minReadyState,
          sampleIntervalMs: CONFIG.sampleIntervalMs,
        },
      },
    );

    const timeoutPromise = new Promise((resolve) => {
      hardTimer = setTimeout(() => {
        resolve({
          manifestParsed: false,
          manifestStatus: null,
          lastHttpStatus: null,
          failedUrl: entry.validatedUrl,
          fatalError: {
            type: 'TIMEOUT',
            details: 'node_hard_timeout_30s',
            httpStatus: null,
            url: entry.validatedUrl,
            reason: `Exceeded ${CONFIG.hardChannelTimeoutMs}ms hard timeout.`,
          },
          firstFrameAt: null,
          startupMs: null,
          continuousAdvanceSec: 0,
          rawCurrentTimeDeltaSec: 0,
          holdWallSec: 0,
          peakVideoWidth: 0,
          peakVideoHeight: 0,
          peakReadyState: 0,
          finalVideoWidth: 0,
          finalVideoHeight: 0,
          finalReadyState: 0,
          lastFrameVideoWidth: 0,
          lastFrameVideoHeight: 0,
          lastFrameReadyState: 0,
          stalledSamples: 0,
          timedOut: true,
          finishReason: 'node_hard_timeout',
          codecsHint: [],
        });
      }, CONFIG.hardChannelTimeoutMs);
    });

    probe = await Promise.race([evalPromise, timeoutPromise]);
  } catch (err) {
    probe = {
      manifestParsed: false,
      manifestStatus: null,
      lastHttpStatus: null,
      failedUrl: entry.validatedUrl,
      fatalError: {
        type: 'PAGE_ERROR',
        details: 'playwright_eval_error',
        httpStatus: null,
        url: entry.validatedUrl,
        reason: err?.message || String(err),
      },
      firstFrameAt: null,
      startupMs: null,
      continuousAdvanceSec: 0,
      rawCurrentTimeDeltaSec: 0,
      holdWallSec: 0,
      peakVideoWidth: 0,
      peakVideoHeight: 0,
      peakReadyState: 0,
      finalVideoWidth: 0,
      finalVideoHeight: 0,
      finalReadyState: 0,
      lastFrameVideoWidth: 0,
      lastFrameVideoHeight: 0,
      lastFrameReadyState: 0,
      stalledSamples: 0,
      timedOut: false,
      finishReason: 'playwright_error',
      codecsHint: [],
    };
  } finally {
    if (hardTimer) clearTimeout(hardTimer);
    try {
      await page.close();
    } catch (_) {}
    try {
      await context.close();
    } catch (_) {}
  }

  // If browser failed with status 0 / null / network error, run a lightweight secondary GET (first 4KB, 5s timeout).
  let secondaryCheck = null;
  const fatalCode = probe.fatalError?.httpStatus ?? null;
  const needsSecondaryCheck =
    (probe.fatalError && (fatalCode === null || fatalCode === 0)) ||
    (!probe.manifestParsed && probe.manifestStatus === null) ||
    signals.corsMessages.length > 0;

  if (needsSecondaryCheck) {
    const checkUrl = probe.failedUrl || entry.validatedUrl;
    secondaryCheck = await secondaryGetCheck(checkUrl, harnessOrigin);
  }

  const classified = classifyDirectHls(probe, signals, secondaryCheck, harnessOrigin);

  return {
    channelId: entry.channelId,
    name: meta?.name ?? entry.channelId,
    country: meta?.country ?? 'UNKNOWN',
    category: meta?.category ?? 'Outros',
    mode: entry.mode,
    url: entry.validatedUrl,
    healthStatus: classified.healthStatus,
    startupMs: probe.startupMs ?? null,
    videoWidth: classified.videoWidth,
    videoHeight: classified.videoHeight,
    readyState: classified.readyState,
    durationVerifiedSec: classified.durationVerifiedSec,
    httpStatus: classified.httpStatus,
    errorCode: classified.errorCode,
    errorDetail: classified.errorDetail,
    checkedAt,
    engine: 'hls.js-chromium-1255',
    holdWallSec: probe.holdWallSec ?? 0,
    ...(secondaryCheck?.acao ? { corsHeader: secondaryCheck.acao } : {}),
  };
}

function flushOutput(outputPath, results, totalPlanned, concurrency) {
  const payload = {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    environment: 'headless-chromium-1255 (US VM egress)',
    notes: [
      'All probes ran from a remote Linux VM with US network egress; Brazilian geo-restricted channels may behave differently from residential Brazilian networks.',
      'No channels or metadata were deleted from catalog.metadata.json or playback.approved.json.',
      'video.videoWidth, video.videoHeight, and video.readyState were captured before calling hls.destroy().',
      'official-embed entries were checked via HTTP reachability and X-Frame-Options/CSP frame-ancestors without pretending cross-origin video metrics were decoded.',
    ],
    criteria: {
      minHoldSeconds: CONFIG.minHoldSeconds,
      minContinuousAdvanceSeconds: CONFIG.minContinuousAdvanceSeconds,
      minVideoWidth: CONFIG.minVideoWidth,
      minReadyState: CONFIG.minReadyState,
      manifestTimeoutMs: CONFIG.manifestTimeoutMs,
      fragTimeoutMs: CONFIG.fragTimeoutMs,
      hardChannelTimeoutMs: CONFIG.hardChannelTimeoutMs,
      concurrency,
      totalPlanned,
    },
    summary: buildSummary(results),
    channels: results,
  };

  const tmpPath = `${outputPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, outputPath);
}

function buildMergedResults(existingById, newResults, approvedOrder) {
  const merged = new Map(existingById);
  for (const r of newResults) {
    if (r && r.channelId) {
      merged.set(r.channelId, r);
    }
  }
  return Array.from(merged.values()).sort((a, b) => {
    const idxA = approvedOrder.has(a.channelId) ? approvedOrder.get(a.channelId) : Number.MAX_SAFE_INTEGER;
    const idxB = approvedOrder.has(b.channelId) ? approvedOrder.get(b.channelId) : Number.MAX_SAFE_INTEGER;
    return idxA - idxB;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const playbackDoc = JSON.parse(fs.readFileSync(PLAYBACK_PATH, 'utf8'));
  const catalogDoc = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const metaMap = new Map(catalogDoc.channels.map((c) => [c.channelId, c]));
  const approvedOrder = new Map(playbackDoc.approved.map((e, idx) => [e.channelId, idx]));

  const existingById = new Map();
  if (args.resume && fs.existsSync(args.output)) {
    const existingDoc = JSON.parse(fs.readFileSync(args.output, 'utf8'));
    if (Array.isArray(existingDoc?.channels)) {
      for (const ch of existingDoc.channels) {
        if (ch && typeof ch.channelId === 'string' && ch.channelId.length > 0 && !existingById.has(ch.channelId)) {
          existingById.set(ch.channelId, ch);
        }
      }
    }
    console.log(
      `[probe-r09] Resuming from ${existingById.size} existing channel(s) in ${path.relative(ROOT_DIR, args.output)}.`,
    );
  } else if (args.resume) {
    console.log(`[probe-r09] --resume passed, but ${path.relative(ROOT_DIR, args.output)} does not exist yet; starting fresh.`);
  }

  let entries = playbackDoc.approved.slice();
  if (args.ids) {
    entries = entries.filter((e) => args.ids.has(e.channelId));
  }
  if (existingById.size > 0) {
    const beforeSkip = entries.length;
    entries = entries.filter((e) => !existingById.has(e.channelId));
    console.log(`[probe-r09] Skipping ${beforeSkip - entries.length} already-tested channel(s).`);
  }

  // Prioritize all Brazilian channels (country === 'BR') first, then remaining channels.
  const brEntries = [];
  const intlEntries = [];
  for (const entry of entries) {
    const meta = metaMap.get(entry.channelId);
    if (meta?.country === 'BR') {
      brEntries.push(entry);
    } else {
      intlEntries.push(entry);
    }
  }
  let queue = [...brEntries, ...intlEntries];
  if (args.limit !== null && Number.isFinite(args.limit) && args.limit > 0) {
    queue = queue.slice(0, args.limit);
  }

  const totalToProbe = queue.length;
  const totalPlannedAll = new Set([...existingById.keys(), ...queue.map((e) => e.channelId)]).size;
  const startedAt = Date.now();
  console.log(
    `[probe-r09] Starting validation for ${totalToProbe} remaining channel(s) ` +
    `(existing=${existingById.size}, totalPlanned=${totalPlannedAll}, ` +
    `BR=${queue.filter((e) => metaMap.get(e.channelId)?.country === 'BR').length}, ` +
    `INTL=${queue.filter((e) => metaMap.get(e.channelId)?.country !== 'BR').length}, ` +
    `concurrency=${args.concurrency}, output=${path.relative(ROOT_DIR, args.output)})`,
  );

  if (totalToProbe === 0) {
    const mergedResults = buildMergedResults(existingById, [], approvedOrder);
    flushOutput(args.output, mergedResults, totalPlannedAll, args.concurrency);
    console.log(`[probe-r09] Nothing new to probe. Summary: ${JSON.stringify(buildSummary(mergedResults))}`);
    return;
  }

  const { server, origin: harnessOrigin, url: harnessUrl } = await startHarnessServer();
  let browser = null;

  const resultsByIndex = new Array(totalToProbe);
  let nextIndex = 0;
  let completed = 0;

  try {
    browser = await chromium.launch({
      executablePath: CHROMIUM_EXECUTABLE,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu-sandbox',
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio',
      ],
    });

    async function worker(workerId) {
      while (true) {
        const idx = nextIndex++;
        if (idx >= totalToProbe) break;

        const entry = queue[idx];
        const meta = metaMap.get(entry.channelId);
        let result;
        if (entry.mode === 'official-embed') {
          result = await probeOfficialEmbed(entry, meta, harnessOrigin);
        } else {
          result = await probeDirectHls(browser, entry, meta, harnessUrl, harnessOrigin);
        }

        resultsByIndex[idx] = result;
        completed++;

        const tag = `${result.country}/${result.mode}`;
        const dims = result.videoWidth > 0 ? `${result.videoWidth}x${result.videoHeight}` : '-';
        const dur = result.durationVerifiedSec > 0 ? `${result.durationVerifiedSec}s` : '-';
        const su = result.startupMs !== null ? `${result.startupMs}ms` : '-';
        const code = result.errorCode || (result.httpStatus ?? '-');
        console.log(
          `[${String(completed).padStart(3)}/${totalToProbe}] [w${workerId}] ${result.healthStatus.padEnd(18)} ` +
          `${tag.padEnd(13)} ${result.channelId.slice(0, 34).padEnd(34)} su=${su.padEnd(7)} ${dims.padEnd(10)} dur=${dur.padEnd(6)} ${code}`,
        );

        if (completed % CONFIG.flushEvery === 0 || completed === totalToProbe) {
          const snapshot = buildMergedResults(existingById, resultsByIndex.filter(Boolean), approvedOrder);
          flushOutput(args.output, snapshot, totalPlannedAll, args.concurrency);
          const s = buildSummary(snapshot);
          const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(0);
          console.log(
            `[probe-r09] Flushed ${snapshot.length}/${totalPlannedAll} (${elapsedSec}s elapsed) ` +
            ALL_STATUSES.map((k) => `${k}=${s.byStatus[k]}`).join(' '),
          );
        }
      }
    }

    const workers = [];
    for (let w = 1; w <= Math.min(args.concurrency, Math.max(1, totalToProbe)); w++) {
      workers.push(worker(w));
    }
    await Promise.all(workers);

    const finalResults = buildMergedResults(existingById, resultsByIndex.filter(Boolean), approvedOrder);
    flushOutput(args.output, finalResults, totalPlannedAll, args.concurrency);
    const finalSummary = buildSummary(finalResults);
    const totalSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`[probe-r09] DONE in ${totalSec}s. Summary: ${JSON.stringify(finalSummary)}`);
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (_) {}
    }
    server.close();
  }
}

main().catch((err) => {
  console.error('[probe-r09] Fatal error:', err);
  process.exit(1);
});
