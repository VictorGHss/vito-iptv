# R09 — Relatório de Integração VOD e Addons

- **Branch:** `feat/r09-vod-integration`
- **Data da validação empírica:** `2027-01-02T07:19:48.767Z`
- **Custo adicional:** R$ 0
- **Status:** Concluído (Vitest 8/8 — 51/51 testes; `tsc --noEmit` 0 erros; Playback real Chromium 37/37 PASS)

---

## 1. Provedores com Permissão Comprovada Embarcados

O catálogo VOD embarcado em [`data/vod.authorized.json`](../data/vod.authorized.json) reúne exclusivamente obras em **Domínio Público** ou licenciadas sob **Creative Commons (CC-BY 3.0 / CC-BY 4.0)**, servidas diretamente por **HTTPS público** (sem proxies de mídia, sem DRM bypass e sem addons de terceiros não autorizados).

| Provedor (`providerId`) | Licenciamento | Itens | Observações |
| --- | --- | ---: | --- |
| `archive.org-public-domain` | Domínio Público / Domínio Público (NASA) | 16 | Clássicos de cinema, documentários Prelinger e NASA, séries (`sherlock-holmes-1954`, `beverly-hillbillies-1962`) e animações (`superman-fleischer-1941`, `popeye-classics-1954`). |
| `blender-open-movies` | CC-BY 3.0 / CC-BY 4.0 | 6 | Filmes abertos (`Big Buck Bunny`, `Sintel`, `Tears of Steel`, `Elephants Dream`, `Cosmos Laundromat`) e série (`Caminandes`). |
| **Total embarcado** | **100% autorizado** | **22** | **8 `feature_film`, 5 `open_movie`, 4 `documentary`, 2 `series`, 3 `animation` (18 episódios no total).** |

### Presets Oficiais Opcionais (Sem Streams)

Definidos em [`packages/core/src/addons/addonPresets.ts`](../packages/core/src/addons/addonPresets.ts); exigem consentimento explícito do usuário (`consentRequired: true`) e não fornecem streams de vídeo (`providesStreams: false`):

- **Cinemeta** (`com.linvo.cinemeta`) — metadados oficiais Stremio (`https://v3-cinemeta.strem.io/manifest.json`)
- **WatchHub** (`com.stremio.watchhub`) — links para plataformas oficiais licenciadas (`https://watchhub.strem.io/manifest.json`)
- **OpenSubtitles v3** (`org.stremio.opensubtitlesv3`) — legendas externas HTTPS (`https://opensubtitles-v3.strem.io/manifest.json`)

---

## 2. Verificação Empírica de Reprodução (`scripts/validate_r09_vod_playback.mjs`)

Comando executado com concorrência moderada (`--all-sources --concurrency 2 --hold-ms 15000 --min-advance-sec 11`) usando Playwright Chromium (`/opt/ms-playwright/chromium-1255/chrome-linux64/chrome`) + `hls.js` local. Todas as métricas (`videoWidth`, `videoHeight`, `readyState`, `currentTime`) foram capturadas **antes** do teardown do elemento `<video>`.

| Métrica | Resultado |
| --- | --- |
| Fontes testadas (`--all-sources`) | **37** (2 `direct-hls` + 35 `direct-mp4`) |
| Aprovadas (`PASS`) | **37 / 37 (100%)** |
| Falhas (`FAIL`) | **0** |
| URLs removidas ou substituídas | **0** (100% das fontes originais reproduziram normalmente) |
| Pôsteres/capas HTTPS (`HTTP 200`) | **37 / 37 (100%)** |
| `readyState` capturado | `4` (`HAVE_ENOUGH_DATA`) em todas as 37 fontes |
| Erros fatais HLS / `MEDIA_ERR_*` | **0** |
| Tempo de inicialização (`startupMs`) | Mín.: `548 ms` · Mediana: `1252 ms` · Média: `1606 ms` · Máx.: `4757 ms` |
| Avanço temporal (`advancedSec`) | Mín.: `11.631 s` · Máx.: `15.032 s` |
| Referências de legenda HTTPS no catálogo | **17** faixas (`SRT`/`WebVTT`) |

### Detalhamento de Títulos Episódicos (5 títulos · 18 episódios)

| ID | Tipo | Título | Provedor | Episódios | Resultado |
| --- | --- | --- | --- | ---: | --- |
| `vod:series:sherlock-holmes-1954` | `series` | As Aventuras de Sherlock Holmes (1954) | `archive.org-public-domain` | 4 | 4/4 PASS (`384x240`) |
| `vod:series:beverly-hillbillies-1962` | `series` | A Família Buscapé | `archive.org-public-domain` | 4 | 4/4 PASS (`320x240`–`323x240`) |
| `vod:anime:superman-fleischer-1941` | `anime` | Superman — Desenhos Clássicos (Fleischer) | `archive.org-public-domain` | 4 | 4/4 PASS (`768x576`) |
| `vod:anime:caminandes-blender` | `anime` | Caminandes (Blender Studio) | `blender-open-movies` | 3 | 3/3 PASS (`1920x1080`) |
| `vod:anime:popeye-classics-1954` | `anime` | Popeye — Desenhos Clássicos | `archive.org-public-domain` | 3 | 3/3 PASS (`320x240`–`360x240`) |

Destaques de filmes e fontes duplas:
- `Big Buck Bunny`: HLS `1920x1080` (`startup=548ms`) + MP4 backup `426x240` (`startup=1252ms`).
- `Tears of Steel`: HLS `1680x750` (`startup=1511ms`) + MP4 backup `864x360` (`startup=1001ms`).
- `Sintel`: MP4 `2048x872` (`startup=1503ms`).
- `Cosmos Laundromat: Primeiro Ciclo`: MP4 `1920x804` (`startup=2503ms`).
- `Charada`: MP4 `1280x720` (`startup=1505ms`).

---

## 3. Avaliação de Compatibilidade FenixFlix (Protocolo Stremio)

- **Listagem avaliada:** https://stremio-addons.net/addons/fenixflix (v`1.3.3`, submetido por `"onomed"`, idioma `Português (Brasil)`)
- **Classificação:** `structural_protocol_reference_only` (**referência estrutural apenas**)
- **Autorização de distribuição:** **NÃO comprovada** (`distributionAuthorized: false`)
- **Embutido como fonte padrão de streams:** **NÃO** (`embedded: false`)
- **Recomendado pelo app:** **NÃO** (`recommended: false`)

O registro `FENIXFLIX_PROTOCOL_EVALUATION` existe apenas para transparência técnica e validação do parser do protocolo HTTP JSON do Stremio (não há menção a `fenixflix` em `data/vod.authorized.json` nem em `OFFICIAL_ADDON_PRESETS`).

| Recurso | Compatibilidade | Comportamento no Vito IPTV |
| --- | --- | --- |
| Protocolo HTTP JSON (`manifest` / `catalog` / `meta` / `stream`) | Compatível | Suportado pelo adaptador stateless em `packages/core/src/addons/`. |
| Prefixos de configuração (`/{config}/manifest.json`) | Compatível | `normalizeAndValidateManifestUrl` preserva o segmento de configuração no `baseUrl`. |
| Tipos PT-BR (`movie`, `series`, `anime`, `novelas`, `doramas`, `asian drama`) | Compatível | `normalizeAddonKind` mapeia novelas/doramas/k-drama/asian drama → `series`, `animes` → `anime`, `canais` → `live`. |
| Streams HTTP diretos | Apenas HTTPS | URLs `https://` públicas são aceitas; HTTP cleartext é bloqueado (`INSECURE_PROTOCOL`). |
| `behaviorHints.proxyHeaders` | Bloqueado | Cabeçalhos arbitrários (`Cookie`, `Authorization`, `Referer`) são descartados. |
| Fontes P2P / `magnet:` / `infoHash` | Bloqueado | Bloqueadas por política (`P2P_TORRENT_BLOCKED` / `P2P_STREAM_BLOCKED`). |
| CORS em navegadores Web | Depende da origem | Requer cabeçalhos CORS da origem remota; ausentes retornam `CORS_BLOCKED`. |

---

## 4. Funcionalidades Suportadas

- **Catálogos unificados:** `loadAuthorizedVodCatalog`, `getAuthorizedVodCatalogItems` e `getAuthorizedVodMediaItems` convertem `data/vod.authorized.json` para `CatalogItem` / `MediaItem` (`providerKind: 'builtin_catalog'`, `accessStatus: 'approved_direct'`, `healthStatus: 'verified_playback'`).
- **Busca sob demanda (Internet Archive):** `searchInternetArchiveVod` e `resolveInternetArchiveItem` restritos às coleções abertas aprovadas (`feature_films`, `classic_tv`, `classic_cartoons`, `opensource_movies`), validação estrita `https://*.archive.org` anti-SSRF, proteção contra path traversal e fallback gracioso offline.
- **Pôsteres e sinopses:** Validação `isSafePublicVodHttpsUrl` (HTTPS público sem credenciais ou hosts privados/loopback) e renderização em `MediaDetailModal.tsx`.
- **Temporadas e episódios:** Suporte nativo a `SeriesEpisode`, seletor de temporada/episódio em `MediaDetailModal.tsx` e resolução direta via `getAuthorizedVodEpisodePlaybackSources`.
- **Legendas e idiomas de áudio:** Preservação de `subtitles` (`SubtitleTrackRef[]`, apenas HTTPS) e `audioLanguages`; ordenação priorizando `pt-BR` antes de `en` em `extractInternetArchiveSubtitles`; descarte automático de legendas HTTP inseguras em `classifyStremioStream`.
- **Histórico e "Continuar Assistindo":** `MediaDetailModal.tsx` indexa `watchHistory` por `id` e `episodeId`, exibindo retomada automática quando `!isLive && !completed && positionMs >= 5000` (`startPositionMs`).
- **Prontidão HLS/MP4 e AndroidX Media3:** Fontes usam `kind: 'direct-hls' | 'direct-mp4'`, `mimeType` explícito, `sourceType: 'addon_stream'` (validação anti-SSRF unificada) e mapeamento compatível com `MediaStreamRef` / `VitoMedia3Plugin` (`subtitleUrls?: readonly SubtitleTrackRef[]`). `buildAuthorizedVodApprovedOrigins` gera entradas `ApprovedChannelOrigin` HTTPS caso o shell sincronize a allowlist.
- **Gerenciador simples de addons:** `AddonManagerPanel.tsx` permite conectar manifests HTTPS/`stremio://` mediante consentimento explícito, ativar/desativar/remover addons, preencher presets oficiais sem streams (Cinemeta, WatchHub, OpenSubtitles v3), inspecionar transparência/matriz FenixFlix em seção colapsável e manter a fixture QA desligada por padrão.

---

## 5. Correções Aplicadas nesta Finalização

1. **[`packages/core/src/vod/authorizedVodCatalog.ts`](../packages/core/src/vod/authorizedVodCatalog.ts):** Tipagem explícita de `item: AuthorizedVodItem` e `ep: AuthorizedVodEpisodeRecord` em `loadAuthorizedVodCatalog`, corrigindo `TS7006` causado pelo narrowing de `Array.isArray(doc.items)`.
2. **[`packages/core/src/addons/addonRegistry.ts`](../packages/core/src/addons/addonRegistry.ts):** `extractStreamQualityTag` agora normaliza tags numéricas com sufixo `P` (`2160P`, `1440P`, `1080P`, `720P`, `480P`, `360P`) para minúsculo (`2160p`, `1440p`, `1080p`, `720p`, `480p`, `360p`), mantendo `4K` / `UHD` / `HD` em maiúsculo (`FHD` → `1080p`).

---

## 6. Resultados de Verificação

- **Vitest (`npm --prefix apps/web test`):** `8 passed (8)` arquivos, `51 passed (51)` testes (incluindo `packages/core/test/r09VodIntegration.test.ts` — 8/8).
- **TypeScript (`tsc -p apps/web/tsconfig.json --noEmit`):** Exit code `0` (0 erros).
- **Playwright Chromium (`validate_r09_vod_playback.mjs`):** `37/37 PASS`, `0 FAIL`.
