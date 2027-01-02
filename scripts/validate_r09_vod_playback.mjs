#!/usr/bin/env node
/**
 * Valida reprodução real (15 segundos) de todos os filmes e episódios de série em
 * data/vod.authorized.json usando Playwright Chromium + hls.js local.
 *
 * IMPORTANTE: Lê videoWidth, videoHeight e readyState ANTES do teardown/cleanup do vídeo,
 * pois limpar src / destruir Hls reseta essas propriedades para 0.
 *
 * Uso:
 *   node scripts/validate_r09_vod_playback.mjs
 *   node scripts/validate_r09_vod_playback.mjs --input data/vod.authorized.json --concurrency 2 --hold-ms 15000 --out /tmp/r09-vod-playback-report.json
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    input: path.join(ROOT, 'data', 'vod.authorized.json'),
    out: '/tmp/r09-vod-playback-report.json',
    concurrency: 2,
    holdMs: 15000,
    startupTimeoutMs: 25000,
    minAdvanceSec: 11,
    allSources: false,
    only: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--input' && argv[i + 1]) opts.input = path.resolve(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a === '--concurrency' && argv[i + 1]) opts.concurrency = Math.max(1, Number(argv[++i]) || 2);
    else if (a === '--hold-ms' && argv[i + 1]) opts.holdMs = Math.max(1000, Number(argv[++i]) || 15000);
    else if (a === '--startup-timeout-ms' && argv[i + 1]) opts.startupTimeoutMs = Math.max(5000, Number(argv[++i]) || 25000);
    else if (a === '--min-advance-sec' && argv[i + 1]) opts.minAdvanceSec = Math.max(1, Number(argv[++i]) || 11);
    else if (a === '--all-sources') opts.allSources = true;
    else if (a === '--only' && argv[i + 1]) opts.only = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
  }
  return opts;
}

const CHROMIUM_EXECUTABLE = '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const HLS_MIN_PATH = path.join(ROOT, 'apps', 'web', 'node_modules', 'hls.js', 'dist', 'hls.min.js');

async function loadChromium() {
  const pwUrl = path.join(ROOT, 'apps', 'web', 'node_modules', 'playwright', 'index.mjs');
  const pw = await import(pwUrl);
  return pw.chromium;
}

function startHarnessServer(hlsCode) {
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Vito R09 VOD Playback Validator</title></head>
<body style="background:#040b16;color:#fff;margin:0;padding:12px;font-family:sans-serif">
  <video id="v" muted playsinline autoplay preload="auto" style="width:640px;height:360px;background:#000"></video>
  <script src="/hls.min.js"></script>
  <script>
    window.__validateVod = async function(cfg) {
      const video = document.getElementById('v');
      let hls = null;
      let fatalError = null;
      let mediaError = null;

      const isHls = cfg.kind === 'direct-hls' || /\\.m3u8(\\?|$)/i.test(cfg.url);
      const t0 = performance.now();

      try {
        if (isHls && window.Hls && window.Hls.isSupported()) {
          hls = new window.Hls({
            enableWorker: true,
            lowLatencyMode: false,
            maxBufferLength: 30,
          });
          hls.on(window.Hls.Events.ERROR, (_evt, data) => {
            if (data && data.fatal) {
              fatalError = 'HLS_FATAL:' + (data.type || '') + ':' + (data.details || '');
            }
          });
          hls.loadSource(cfg.url);
          hls.attachMedia(video);
          hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
            video.play().catch(() => {});
          });
        } else {
          video.src = cfg.url;
          video.play().catch(() => {});
        }

        video.addEventListener('error', () => {
          const e = video.error;
          mediaError = e ? ('MEDIA_ERR_' + e.code + ':' + (e.message || '')) : 'MEDIA_ERR_UNKNOWN';
        }, { once: true });

        // 1) Aguardar readyState >= 2, videoWidth > 0 e início de avanço temporal
        let started = false;
        let startupMs = null;
        while (performance.now() - t0 < cfg.startupTimeoutMs) {
          if (fatalError || mediaError) break;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            if (video.paused) {
              video.play().catch(() => {});
            }
            if (video.currentTime > 0.05) {
              started = true;
              startupMs = Math.round(performance.now() - t0);
              break;
            }
          }
          await new Promise((r) => setTimeout(r, 250));
        }

        // 2) Se iniciou, sustentar reprodução por holdMs
        const startCurrentTime = video.currentTime;
        if (started && !fatalError && !mediaError) {
          const holdStart = performance.now();
          while (performance.now() - holdStart < cfg.holdMs) {
            if (fatalError || mediaError) break;
            if (video.ended) break;
            await new Promise((r) => setTimeout(r, 500));
          }
        }

        // 3) Capturar métricas ANTES de qualquer teardown!
        const endCurrentTime = video.currentTime;
        const result = {
          started,
          startupMs,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          readyState: video.readyState,
          networkState: video.networkState,
          startCurrentTime: Number(startCurrentTime.toFixed(3)),
          endCurrentTime: Number(endCurrentTime.toFixed(3)),
          advancedSec: Number((endCurrentTime - startCurrentTime).toFixed(3)),
          durationSec: Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : null,
          ended: video.ended,
          fatalError,
          mediaError,
          engine: isHls ? 'hls.js' : 'html5-mp4',
        };
        return result;
      } finally {
        // Teardown somente DEPOIS de ler as métricas acima
        try {
          if (hls) {
            hls.destroy();
            hls = null;
          }
        } catch {}
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {}
      }
    };
  </script>
</body>
</html>`;

  const server = http.createServer((req, res) => {
    if (req.url === '/hls.min.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(hlsCode);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function collectTargets(catalog, allSources, onlySet) {
  const targets = [];
  for (const item of catalog.items || []) {
    if (item.episodes && item.episodes.length > 0) {
      for (const ep of item.episodes) {
        const srcs = allSources ? ep.sources || [] : (ep.sources || []).slice(0, 1);
        for (const s of srcs) {
          const targetId = `${item.id}::S${ep.season}E${ep.episode}`;
          if (onlySet && !onlySet.has(item.id) && !onlySet.has(targetId) && !onlySet.has(s.id)) continue;
          targets.push({
            itemId: item.id,
            episodeId: ep.id,
            title: `${item.title} — T${ep.season}E${ep.episode}: ${ep.title}`,
            itemKind: item.kind,
            license: item.license,
            sourceId: s.id,
            sourceKind: s.kind,
            url: s.url,
            posterUrl: ep.thumbnailUrl || item.posterUrl || null,
          });
        }
      }
    } else {
      const srcs = allSources ? item.sources || [] : (item.sources || []).slice(0, 1);
      for (const s of srcs) {
        if (onlySet && !onlySet.has(item.id) && !onlySet.has(s.id)) continue;
        targets.push({
          itemId: item.id,
          episodeId: null,
          title: item.title,
          itemKind: item.kind,
          license: item.license,
          sourceId: s.id,
          sourceKind: s.kind,
          url: s.url,
          posterUrl: item.posterUrl || null,
        });
      }
    }
  }
  return targets;
}

async function checkPoster(url) {
  if (!url) return { ok: false, status: null };
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    return { ok: res.ok, status: res.status, contentType: res.headers.get('content-type') };
  } catch (err) {
    return { ok: false, status: null, error: String(err?.message || err) };
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rawCatalog = JSON.parse(fs.readFileSync(opts.input, 'utf8'));
  const targets = collectTargets(rawCatalog, opts.allSources, opts.only);

  if (targets.length === 0) {
    console.error('Nenhum alvo encontrado em', opts.input);
    process.exit(1);
  }

  console.log(`[R09 VOD Validator] ${targets.length} alvos | concurrency=${opts.concurrency} | hold=${opts.holdMs}ms | minAdvance=${opts.minAdvanceSec}s`);

  const hlsCode = fs.readFileSync(HLS_MIN_PATH, 'utf8');
  const { server, url: harnessUrl } = await startHarnessServer(hlsCode);
  const chromium = await loadChromium();

  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(CHROMIUM_EXECUTABLE) ? CHROMIUM_EXECUTABLE : undefined,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  const results = new Array(targets.length);
  const posterCache = new Map();
  let nextIdx = 0;

  async function worker(workerId) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.setDefaultTimeout(opts.startupTimeoutMs + opts.holdMs + 15000);

    try {
      while (true) {
        const idx = nextIdx++;
        if (idx >= targets.length) break;
        const target = targets[idx];
        console.log(`[W${workerId}] (${idx + 1}/${targets.length}) Validando: ${target.title}`);

        let metrics;
        try {
          await page.goto(harnessUrl, { waitUntil: 'domcontentloaded' });
          metrics = await page.evaluate(
            (cfg) => window.__validateVod(cfg),
            {
              kind: target.sourceKind,
              url: target.url,
              holdMs: opts.holdMs,
              startupTimeoutMs: opts.startupTimeoutMs,
            },
          );
        } catch (err) {
          metrics = {
            started: false,
            startupMs: null,
            videoWidth: 0,
            videoHeight: 0,
            readyState: 0,
            advancedSec: 0,
            fatalError: `PLAYWRIGHT_ERROR:${err?.message || err}`,
            mediaError: null,
          };
        }

        let posterCheck = posterCache.get(target.posterUrl);
        if (!posterCheck) {
          posterCheck = await checkPoster(target.posterUrl);
          posterCache.set(target.posterUrl, posterCheck);
        }

        const pass =
          metrics.started === true &&
          metrics.videoWidth > 0 &&
          metrics.readyState >= 2 &&
          metrics.advancedSec >= opts.minAdvanceSec &&
          !metrics.fatalError &&
          !metrics.mediaError;

        const row = {
          ...target,
          ...metrics,
          posterOk: posterCheck.ok,
          posterStatus: posterCheck.status,
          status: pass ? 'PASS' : 'FAIL',
        };
        results[idx] = row;

        console.log(
          `[${row.status}] ${target.title} | ${row.videoWidth}x${row.videoHeight} | rs=${row.readyState} | adv=${row.advancedSec}s | startup=${row.startupMs}ms | poster=${row.posterStatus} | err=${row.fatalError || row.mediaError || 'none'}`,
        );
      }
    } finally {
      await context.close();
    }
  }

  try {
    const workers = Array.from({ length: Math.min(opts.concurrency, targets.length) }, (_, i) => worker(i + 1));
    await Promise.all(workers);
  } finally {
    await browser.close();
    server.close();
  }

  const passed = results.filter((r) => r.status === 'PASS');
  const failed = results.filter((r) => r.status === 'FAIL');

  const report = {
    validatedAt: new Date().toISOString(),
    input: opts.input,
    holdMs: opts.holdMs,
    minAdvanceSec: opts.minAdvanceSec,
    concurrency: opts.concurrency,
    chromiumExecutable: CHROMIUM_EXECUTABLE,
    totalTargets: results.length,
    passedCount: passed.length,
    failedCount: failed.length,
    results,
  };

  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify(report, null, 2), 'utf8');

  console.log(`\n[R09 VOD Validator] Concluído: ${passed.length}/${results.length} PASS, ${failed.length} FAIL.`);
  console.log(`[R09 VOD Validator] Relatório salvo em: ${opts.out}`);

  if (failed.length > 0) {
    console.log('\nFALHAS:');
    for (const f of failed) {
      console.log(` - ${f.itemId} (${f.title}): ${f.fatalError || f.mediaError || `adv=${f.advancedSec}s rs=${f.readyState} w=${f.videoWidth}`}`);
    }
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
