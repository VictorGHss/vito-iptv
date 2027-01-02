# VITO IPTV — R08: Contratos Compartilhados, Namespaces de ID e Propriedade de Arquivos

**Base:** `integration/r08-full-mvp` (ramificada de `integration/r07-full-mvp` em `b6fcfc4bcbb3bb4bfcc34b61fc8510aae1bedd9e`)

---

## 1. Contratos Compartilhados (Fase 1)

| Contrato | Arquivo | Responsabilidade |
| --- | --- | --- |
| `CatalogItem` | `packages/core/src/contracts.ts` | Item unificado de descoberta para Home, Busca Unificada e Favoritos (`channel` ou `media`). |
| `ChannelRecord` | `packages/core/src/contracts.ts` | Estende `CatalogChannel` com `id` canônico e `contentKind`. |
| `MediaItem` | `packages/core/src/contracts.ts` | Filme, série, anime ou live com metadados ricos, pôster, backdrop, logo, episódios e fontes. |
| `SeriesEpisode` | `packages/core/src/contracts.ts` | Episódio normalizado (`season`, `episode`, `videoId`, `title`, `overview`, `thumbnailUrl`). |
| `PlaybackSource` | `packages/core/src/contracts.ts` | Origem de reprodução normalizada (`direct-hls`, `direct-mp4`, `official-embed`, `external-link`). |
| `CatalogProvider` | `packages/core/src/contracts.ts` | Interface agnóstica para provedores de catálogo (embutido, playlist M3U ou addon). |
| `CatalogAddonPort` | `packages/platform-ports/src/addon.port.ts` | Porta hexagonal para manifestos, catálogos, metadados e streams de addons. |
| `PlayerPort` | `packages/platform-ports/src/player.port.ts` | Porta unificada Web (HLS.js / MP4) e Android (Media3), com `startPositionMs` e `seek`. |
| `DevicePort` | `packages/platform-ports/src/device.port.ts` | Capacidades reais do dispositivo, incluindo `recommendedMaxVideoHeight` e modo TV manual. |
| `WatchHistory` | `packages/core/src/watchHistory.ts` | Histórico local persistido (`vito_iptv_watch_history_v1`) com progresso e retomada. |
| `ContinueWatching` | `packages/core/src/watchHistory.ts` | Lista derivada de itens retomáveis (VOD >= 5s e < 92%, ou canais recentes). |

---

## 2. Namespaces de ID (Prevenção de Colisões)

| Origem | Padrão Canônico | Exemplo |
| --- | --- | --- |
| Catálogo integrado Vito | `live:vito:<channelId>` | `live:vito:tv-camara` |
| Playlist particular M3U | `live:m3u:<channelId>` | `live:m3u:pl-minha-lista-canal-1` |
| Filme / Série / Anime / Canal via Addon | `addon:<addonId>:<kind>:<rawId>` | `addon:br.vito.sample:movie:pd-001` |
| Episódio via Addon | `addon:<addonId>:episode:<seriesRawId>:s<N>:e<M>` | `addon:br.vito.sample:episode:ser-001:s1:e2` |

`parseEntityId(entityId)` permite extrair `namespace`, `providerId`, `kind` e `rawId` sem ambiguidade.

---

## 3. Matriz de Propriedade de Arquivos (Execução Paralela)

| Agente | Branch | Worktree | Arquivos Exclusivos |
| --- | --- | --- | --- |
| **AGENT-01** | `integration/r08-full-mvp` | repo principal | `docs/R08-ARCHITECTURE-RESEARCH.md`, `docs/R08-CONTRACTS-AND-OWNERSHIP.md` |
| **AGENT-02** | `feat/r08-streaming-ui` | `/home/antigravity/worktrees/feat-r08-streaming-ui` | `apps/web/package*.json`, `apps/web/vite.config.ts`, `apps/web/playwright.config.ts`, `apps/web/public/sw.js`, `apps/web/public/manifest.webmanifest`, `packages/ui-tokens/src/tokens.css`, `apps/web/src/**` |
| **AGENT-03** | `feat/r08-stremio-addons` | `/home/antigravity/worktrees/feat-r08-stremio-addons` | `packages/core/src/addons/**`, `packages/core/test/stremioAddons.test.ts`, `docs/R08-ADDONS-COMPATIBILITY.md` |
| **AGENT-04** | `feat/r08-catalog` | `/home/antigravity/worktrees/feat-r08-catalog` | `data/*.json`, `apps/web/public/data/catalog.metadata.extended.json`, `scripts/*r08*`, `packages/core/test/r08Catalog.test.ts`, `docs/R08-CATALOG-EXPANSION.md` |
| **AGENT-05** | `feat/r08-android-tv` | `/home/antigravity/worktrees/feat-r08-android-tv` | `native/android-capacitor/**`, `docs/R08-ANDROID-TV-REPORT.md` |
| **AGENT-06** | `integration/r08-full-mvp` | repo principal | `apps/web/tests/**`, `docs/R08-QA-PERFORMANCE-REPORT.md`, correções aprovadas pós-merge |
| **AGENT-07** | `integration/r08-full-mvp` | repo principal | Integração `--no-ff`, wiring final (`packages/core/src/index.ts`, `apps/web/src/adapters/addonAdapter.ts`), `docs/R08-GIT-INVENTORY.md`, APK, `Vito-IPTV-R08-FINAL.zip` |

> **Regra de isolamento:** Nenhum subagente paralelo edita arquivos fora de sua coluna. Os únicos pontos de acoplamento (`packages/core/src/index.ts` e `apps/web/src/adapters/addonAdapter.ts`) são conectados pelo AGENT-07 após o merge das 4 branches.
