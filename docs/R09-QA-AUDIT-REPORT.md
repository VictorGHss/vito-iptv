# R09 — Relatório de Auditoria QA Independente (R08 vs R09)

Data: 2027-01-02 · Branch: `integration/r09-full-mvp` · Base: `main` `v0.8.0` (`c010ee08a2d872d7fa73bc1c18d5b8dc13e8cecc`)

> **Transparência sobre hardware físico:** Nenhum teste físico em **iPhone**, **smartphone Android** ou **Android TV Box** foi executado nesta sessão. Todas as validações de navegador ocorreram em **Playwright Chromium 159.0.8154.6** e **Linux WebKit 27.2** (`webkit-2388`) em ambiente sandboxed Linux. No Linux WebKit, `video.canPlayType('application/vnd.apple.mpegurl')` retorna `""` e a reprodução utiliza MSE / `ManagedMediaSource` (diferente do Safari iOS nativo em iPhone físico).

---

## 1. Comparativo Empírico: R08 vs R09

| Métrica | R08 (`r08-baseline.json`) | R09 (`r09-metrics.json` / dados finais) | Evolução |
| --- | ---: | ---: | --- |
| Canais curados (metadados preservados) | 265 | **303** | +38 (+14,3%), zero perda de metadados |
| Canais aprovados para playback | 220 (58 BR `direct-hls` + `tv-senado`) | **257** (256 `direct-hls` + 1 embed; `abc-news-live-fast` rebaixado) | Reclassificação honesta por saúde real |
| Canais com reprodução audiovisual ≥ 15 s confirmada (`verified_playback`) | Amostra de 24 BR (`videoWidth`/`readyState` lidos após teardown) | **248** (210/220 originais + 38 novos BR/PT), métricas lidas antes do teardown | Validação ampla e rigorosa |
| Canais **BR** com playback verificado (`verified_playback`) | 24 amostrados (58 listados) | **77 BR** (+19 PT-BR/lusófonos FAST = **96 BR/PT**) | +40% sobre os 55/59 originais BR |
| Startup mediano (BR `verified_playback`) | 2.509 ms (amostra 24) | **1.897 ms** (55 originais) / **1.645 ms** (96 BR/PT) | -24% a -34% *(egress VM EUA)* |
| Startup mediano (geral 220 originais) | — | **789 ms** (INTL: 682 ms) | Referência consolidada |
| Catálogo VOD autorizado embutido | 0 (apenas fixtures) | **22 títulos** (18 episódios, 17 legendas) | **37/37 fontes HTTPS** verificadas (startup mediano 1.252 ms) |
| Taxonomia HTTP 403 | `AUTH_REQUIRED` incorreto | **`ACCESS_DENIED`** (`401`/desafio auth → `AUTH_REQUIRED`, `451`/geo → `GEO_BLOCKED`) | Unificado Web + Android Media3 |
| Emulação iPhone UA no Chromium | `shouldPreferNativeHls` caía no ramo nativo e falhava (`NotSupportedError`) | Ignora `vendor === 'Google Inc.'` → usa `HLS.js`; `NotSupportedError` → `FORMAT_UNSUPPORTED` | Bug real corrigido na R09 |
| Posição do player mobile 390×844 ao abrir após scroll | `-405 px` (auditoria Codex: `-1253 px` antes de `8f34691`) | **`120 px`** (abaixo de `headerBottom: 106 px`, `videoBottom: 441.6–670.6 px < navTop: 751 px`) | Visível e sem cortes em Chromium e WebKit |
| Restauração de scroll ao fechar player (`scrollBefore: 700`) | Não existia | **Chromium: `700 px` (0 px drift)** · **WebKit: `109–700 px`** *(animação `smooth` em andamento em 650 ms)* | Corrigido inclusive ao fechar canal com erro (`setLastError(null)`) |
| Botões cortados / overflow 320 px | Não medido | **`0` cortados** · **`320/320` px** em Chromium e WebKit | Sem overflow horizontal |
| Tempestade HTTP 403 de logos (`i.imgur.com`) no scroll virtualizado | 136 erros console no WebKit (134 `i.imgur.com` + 2 `a.jsrdn.com`) | Lote inicial: 11 (Chromium) / 50 (WebKit) → **`0` repetições após scroll** | Circuit-breaker por URL e host (limite 3) |
| Exceções JavaScript (`pageerror`) | 0 | **`0`** em Chromium mobile, WebKit mobile, Desktop e TV 10-foot *(1 aviso benigno `ResizeObserver loop` no resize 390→320 do WebKit)* | Estável |
| Nós DOM na Home (Desktop 1440×900) | 1.789 | **2.859** *(inclui trilhos VOD e preferências)* | Virtualização preservada |
| Assets modernos (`dist/assets`, sem `-legacy-`) | 1.614,72 KB raw | **1.864,74 KB raw** (15 arquivos; `dist/` total: 9.141,77 KB / 33 arquivos c/ legacy e `extended`) | +250 KB raw para VOD + catálogo + UI |
| Service Worker cache | `vito-iptv-shell-r08` | **`vito-iptv-shell-r09`** | Atualizado |

---

## 2. Disposição da Auditoria Independente Codex (`agent/codex/r09-ios-audit`)

| Commit Codex | Avaliação | Ação tomada |
| --- | --- | --- |
| `5a42c66` (`403 -> SOURCE_UNAVAILABLE`) | Superado pela taxonomia R09 mais completa | **Não aplicado** — mantido `403` genérico → `ACCESS_DENIED`, `403` com desafio auth / `401` → `AUTH_REQUIRED`, `451`/geo → `GEO_BLOCKED` (Web e Kotlin Media3). |
| `71e3391` (`resume()` isolation + `it.each`) | `playerAdapter.ts` já possuía guarda de geração em `play()` e `resume()` | **Adotado seletivamente** — portado o teste de regressão `it.each(['startup', 'resume'])` para `playerAdapter.test.ts`. |
| `8f34691` (`MobileShell` `useLayoutEffect` + E2E) | Complementar ao `usePlayerScrollFocus.ts` (com restauração de scroll e offset de safe area) | **Combinado** — `setHeaderHidden(false)` em `useLayoutEffect` no `MobileShell.tsx` + `overflow-anchor: none` + `setLastError(null)` no fechamento; assertions integradas em `r09-overhaul.spec.ts`. |
| `ca7abf6` (136 HTTP 403 de imagens) | Causa raiz: desmontagem/remontagem da grade virtualizada resetava estado local de erro | **Resolvido** via `imageFallbackCache.ts` (cache de URLs falhas + circuit-breaker por host após 3 falhas) com fallback de iniciais limpo. |

---

## 3. Resultados das Suítes Automatizadas

- **Vitest (`npm --prefix apps/web test`):** **10/10 arquivos, 76/76 testes aprovados** (inclui `playerAdapter.test.ts` 19/19, `imageFallbackCache.test.ts` 4/4, `r09BrasilCatalog.test.ts` 10/10, `r09VodIntegration.test.ts` 8/8, `extendedCatalog.test.ts` 3/3 e `r08Catalog.test.ts` 7/7).
- **TypeScript (`tsc --noEmit`, `typecheck:ports`):** **0 erros**.
- **Playwright R09 (`apps/web/tests/e2e/r09-overhaul.spec.ts`):** **4/4 aprovados (30,1 s)**:
  1. Mobile 390×844 Chromium 159 (safe areas, auto-scroll, restore exato 700→0→700, 403→`ACCESS_DENIED`, 401→`AUTH_REQUIRED`, 0 `AbortError`, circuit-breaker 403, 320px).
  2. Mobile 390×844 Linux WebKit 27.2 (safe areas, auto-scroll, 0 botões cortados, 0 repetições `i.imgur.com` pós-scroll, 320px, 0 exceções JS).
  3. Desktop 1440×900 (persistência regional `br_pt`/`international`, modal VOD **Charada (1963)** sem notas técnicas, reprodução real MP4 `1280px`, `WatchHistory` gravado).
  4. Android TV 1920×1080 (`.vito-tv-overscan`, navegação D-pad `ArrowRight`/`ArrowDown` com foco visível, 0 erros JS).
- **Screenshots finais inspecionados:** `artifacts/r09/screenshots/{mobile,desktop,android-tv}/` (8 capturas).

## 4. Limitações e Próximos Passos Recomendados

- Validação pendente em **iPhone físico (Safari standalone PWA)**, **Android** e **TV Box** para confirmar HLS nativo iOS, rotação de tela, sessões prolongadas e controle remoto físico.
- 4 canais (`kartoon-channel`, `pac-12-insider`, `times-brasil`, `bloomberg-tv`) permanecem marcados como `unconfirmed_compat` (`CORS_BLOCKED`) em navegador web, mas mantêm metadados para validação nativa via Android Media3.
- Nenhum deploy ou push foi realizado nesta etapa.
