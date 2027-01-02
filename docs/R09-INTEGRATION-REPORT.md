# R09 — Relatório de Integração e Empacotamento

Data: 2027-01-02 · Branch: `integration/r09-full-mvp` · Base oficial: `main` `v0.8.0` (`c010ee08a2d872d7fa73bc1c18d5b8dc13e8cecc`, intacta)

> **Governança:** Nenhum deploy no Cloudflare foi executado, nenhum push/force-push foi realizado, nenhum workflow do GitHub Actions foi ativado, e o custo adicional foi estritamente **R$ 0**.

---

## 1. Branches Integradas (Merge `--no-ff`, histórico preservado)

| Frente | Branch | Commit da Branch | Merge em `integration/r09-full-mvp` | Principais Entregas |
| --- | --- | --- | --- | --- |
| Contratos Fase 0 | `integration/r09-full-mvp` | `f05932b` | base R09 | `PlayerErrorCode`, `ChannelHealthStatus`, `RegionPreference`, contratos VOD |
| AGENT-01 | `fix/r09-playback` | `422224c` | `653453d` | Taxonomia HTTP 401/403/451 (Web + Media3), isolamento `AbortError` (`startup`/`resume`), HLS nativo iOS/Safari |
| AGENT-02 | `fix/r09-channel-health` | `07d7ad5` | `8ae327d` | Probe audiovisual real em 220/220 canais (`--resume`), 210 `verified_playback` |
| AGENT-03 | `feat/r09-ui-overhaul` | `c196a22` | `5dbd0c7` | Redesign completo, `imageFallbackCache.ts` (circuit-breaker 403), `usePlayerScrollFocus` + reveal header |
| AGENT-04 | `feat/r09-brasil-catalog` | `521ed66` | `c7bf71f` | +38 canais verificados (22 BR + 16 PT-BR/lusófonos FAST), 77 BR / 96 BR+PT `verified_playback` |
| AGENT-05 | `feat/r09-vod-integration` | `8355402` | `a155e46` | 22 títulos VOD autorizados (18 episódios, 37/37 fontes HTTPS verificadas), busca Internet Archive, avaliação FenixFlix (apenas referência estrutural) |

Único conflito de merge: `apps/web/src/components/MediaDetailModal.tsx` — resolvido preservando o layout VOD 2:3, legendas (`SubtitleTrackRef`), `AUTHORIZED_VOD_PROVIDER_ID`, `showTechnicalDetails` e `imageFallbackCache` (`posterUrl`).

---

## 2. Wiring de Integração Aplicado na Finalização

- **Catálogo (`scripts/apply_r09_catalog_updates.py`):** 303 canais curados (zero perda de metadados), 257 aprovados (`abc-news-live-fast` rebaixado para `unavailable`), 248 `verified_playback` (77 BR), 201 EPG, 30 restritos (16 marcas de TV paga preservadas sem `.m3u8`).
- **`packages/core/src/index.ts`:** exportação de `./vod/index.js`.
- **`apps/web/src/App.tsx`:** preferência regional persistente (`vito_iptv_region_pref_v1`), filtragem regional em TV ao vivo, ordenação saúde + Brasil, VOD autorizado integrado (sempre visível e priorizado antes de canais FAST lineares nas abas Filmes/Séries/Anime), busca ao vivo no Internet Archive com fallback offline, legendas no `WebVideoStage`, limpeza de `lastError` ao fechar o player (restauração de scroll) e descrições limpas no modal.
- **`apps/web/src/adapters/playerAdapter.ts`:** `shouldPreferNativeHls` ignora `vendor === 'Google Inc.'` (emulação iPhone no Chromium usa `HLS.js`) e `NotSupportedError` passa a classificar como `FORMAT_UNSUPPORTED`.
- **`apps/web/src/index.css`:** `overflow-anchor: none` em `.vito-mobile`.
- **Versões:** Service Worker `vito-iptv-shell-r09` (`apps/web/public/sw.js`) e Android `versionCode 9` / `versionName "0.9.0-r09"` (`native/android-capacitor/android/app/build.gradle`).
- **Worktrees temporários:** 5 worktrees sob `/home/antigravity/worktrees/` removidos com `git worktree remove` (branches preservadas no `.git`).

---

## 3. Verificações e Artefatos

- **Vitest:** 10/10 arquivos, **76/76 testes aprovados**.
- **TypeScript (`tsc --noEmit`, `typecheck:ports`):** 0 erros.
- **Playwright R09 (`r09-overhaul.spec.ts`):** 4/4 aprovados (Chromium 159 mobile, Linux WebKit 27.2 mobile, Desktop 1440×900 VOD real, Android TV 1920×1080 D-pad).
- **Web Build (`apps/web/dist`):** moderno 1.864,74 KB raw (15 arquivos); legado 1.996,10 KB raw (14 arquivos); total `dist/` 9.141,77 KB (33 arquivos).
- **Android APK (`artifacts/r09/app-debug.apk`):**
  - `versionCode='9'`, `versionName='0.9.0-r09'`, `minSdkVersion: 24`, `targetSdkVersion: 36`
  - Assinatura debug válida via `apksigner verify` (SHA-256 cert: `f6856a540448a1ee808f4c35515f17ed6453b3a91d4e929375441f206679eadd`)
  - SHA-256 do APK: `97613a50953ddfdf1ed78507a76d9a7d40615c9246831934b8a00ccee3b4e21e` (~11 MB)
  - Service Worker embutido: `vito-iptv-shell-r09`
  - Testes JVM (`testDebugUnitTest`): 6/6 suítes, **31/31 testes aprovados** (inclui `PlaybackErrorClassifierTest` 6/6)
- **Pacote final:** `Vito-IPTV-R09-FINAL.zip` (`COMMIT.txt`, `source/`, `web-dist/`, `android/app-debug.apk`, `screenshots/`, `reports/`).

## 4. Documentos Correlatos

- [R09-PLAYBACK-AUDIT.md](R09-PLAYBACK-AUDIT.md)
- [R09-CHANNEL-HEALTH-REPORT.md](R09-CHANNEL-HEALTH-REPORT.md)
- [R09-UI-REDESIGN-REPORT.md](R09-UI-REDESIGN-REPORT.md)
- [R09-BRASIL-CATALOG-REPORT.md](R09-BRASIL-CATALOG-REPORT.md)
- [R09-VOD-ADDONS-REPORT.md](R09-VOD-ADDONS-REPORT.md)
- [R09-QA-AUDIT-REPORT.md](R09-QA-AUDIT-REPORT.md)
