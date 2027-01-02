# VITO IPTV — R09: Contratos Compartilhados e Propriedade de Arquivos

**Base:** `integration/r09-full-mvp` (ramificada de `main` `v0.8.0` em `c010ee08a2d872d7fa73bc1c18d5b8dc13e8cecc`)  
**Prioridade absoluta:** reprodução real confiável, UX mobile/iPhone limpa, catálogo Brasil-first verificado e VOD autorizado real (sem fixtures como entrega final).  
**Custo adicional:** R$ 0.  
**Deploy em produção:** NÃO AUTORIZADO até aprovação explícita do proprietário.

---

## 1. Contratos Compartilhados (Fase 0)

| Contrato | Arquivo | Responsabilidade |
| --- | --- | --- |
| `PlayerErrorCode` / `PlayerError` | `packages/platform-ports/src/player.port.ts` | Adiciona `ACCESS_DENIED`, `GEO_BLOCKED`, `FORMAT_UNSUPPORTED`, `PLAYBACK_ABORTED`, `AUTOPLAY_BLOCKED` e `rawReason?`. HTTP 403 genérico deixa de ser classificado como `AUTH_REQUIRED`. |
| `ChannelHealthStatus` / `ChannelHealthDetails` | `packages/core/src/catalog.ts` | 5 estados mutuamente exclusivos: `verified_playback`, `source_available`, `access_denied`, `unavailable`, `unconfirmed_compat`, preservando metadados. |
| `CatalogItem` / `MediaItem` / `PlaybackSource` | `packages/core/src/contracts.ts` | Campos opcionais `healthStatus`, `license`, `authorizationNote`, `subtitles`, `audioLanguages`. |
| `RegionPreference` / `CatalogRegionScope` | `packages/core/src/preferences.ts` | Preferência persistente (`vito_iptv_region_pref_v1`) com escopos `br_pt` (padrão), `international` e `all`, além de ordenação `sortItemsBrazilAndHealthFirst`. |

---

## 2. Matriz de Propriedade de Arquivos (Execução Paralela)

| Agente | Branch | Worktree | Arquivos Exclusivos |
| --- | --- | --- | --- |
| **AGENT-01** | `fix/r09-playback` | `/home/antigravity/worktrees/fix-r09-playback` | `apps/web/src/adapters/playerAdapter.ts`, `apps/web/src/adapters/playerAdapter.test.ts`, `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/player/PlaybackErrorClassifier.kt`, `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/player/Media3PlayerActivity.kt`, `native/android-capacitor/android/app/src/test/java/br/com/vito/iptv/player/PlaybackErrorClassifierTest.kt`, `docs/R09-PLAYBACK-AUDIT.md` |
| **AGENT-02** | `fix/r09-channel-health` | `/home/antigravity/worktrees/fix-r09-channel-health` | `scripts/probe_r09_channel_health.mjs`, `data/channel.health.r09.json`, `docs/R09-CHANNEL-HEALTH-REPORT.md` |
| **AGENT-03** | `feat/r09-ui-overhaul` | `/home/antigravity/worktrees/feat-r09-ui-overhaul` | `packages/ui-tokens/src/tokens.css`, `apps/web/src/index.css`, `apps/web/index.html`, `apps/web/src/utils/streaming.ts`, `apps/web/src/hooks/usePlayerScrollFocus.ts`, `apps/web/src/components/{WebVideoStage,PersonaBackdrop,WaveTransitionOverlay,CompactMediaCard,StreamingHomeView,VirtualizedCatalogGrid,SectionIcons,WatchHistoryPanel,PlaylistManagerPanel,SettingsPanel}.tsx`, `apps/web/src/shells/{MobileShell,DesktopShell,Tv10FootShell}.tsx`, `docs/R09-UI-REDESIGN-REPORT.md` |
| **AGENT-04** | `feat/r09-brasil-catalog` | `/home/antigravity/worktrees/feat-r09-brasil-catalog` | `packages/core/src/preferences.ts`, `packages/core/test/r09BrasilCatalog.test.ts`, `scripts/expand_r09_brasil_catalog.py`, `scripts/validate_r09_brasil_playback.mjs`, `data/catalog.brasil.r09.json`, `docs/R09-BRASIL-CATALOG-REPORT.md` |
| **AGENT-05** | `feat/r09-vod-integration` | `/home/antigravity/worktrees/feat-r09-vod-integration` | `packages/core/src/vod/**`, `packages/core/src/addons/**`, `packages/core/test/r09VodIntegration.test.ts`, `data/vod.authorized.json`, `apps/web/src/adapters/addonAdapter.ts`, `apps/web/src/components/{AddonManagerPanel,MediaDetailModal}.tsx`, `scripts/validate_r09_vod_playback.mjs`, `docs/R09-VOD-ADDONS-REPORT.md` |
| **AGENT-06** | `integration/r09-full-mvp` | repo principal | `apps/web/tests/**`, `docs/R09-QA-AUDIT-REPORT.md`, `artifacts/r09/**` |
| **AGENT-07** | `integration/r09-full-mvp` | repo principal | Merges `--no-ff`, `scripts/apply_r09_catalog_updates.py`, `data/*.json` consolidado, `apps/web/src/App.tsx`, `packages/core/src/index.ts`, `apps/web/public/sw.js`, `native/android-capacitor/android/app/build.gradle`, `docs/R09-INTEGRATION-REPORT.md`, `Vito-IPTV-R09-FINAL.zip` |

> Nenhum subagente modifica `main`, faz push, ativa workflows ou realiza deploy em produção.
