# VITO IPTV — R08: Relatório Independente de QA, Segurança e Performance

**Agente:** AGENT-06 (QA, Segurança & Performance)  
**Data:** 02/01/2027  
**Branch:** `integration/r08-full-mvp` (base `c98d7e2`, com os 4 merges da R08 integrados)  
**Custo adicional:** R$ 0  
**Políticas de segurança:** HTTPS estrito, anti-SSRF, CORS e allowlist preservados integralmente (nenhuma regra relaxada para testes).

---

## 1. Resumo Executivo dos Gates

| Gate | Comando / Escopo | Resultado |
| --- | --- | :---: |
| Testes unitários Web/Core | `apps/web`: `npm test` (`vitest run`) | **43 / 43 passaram** (7 arquivos, 1,15 s) |
| Typecheck & Build de produção | `apps/web`: `npm run build` (`tsc --noEmit && vite build`) | **PASS** (25,13 s, 721 módulos) |
| Suíte E2E Playwright (Chromium + WebKit) | `apps/web`: `R07_WEBKIT=1 npx playwright test --workers=1` | **15 / 15 passaram** (1,4 min) |
| Auditoria de dependências (Web) | `npm --prefix apps/web audit --omit=dev` | **0 vulnerabilidades** |
| Auditoria de dependências (Android) | `npm --prefix native/android-capacitor audit --omit=dev` | **0 vulnerabilidades** |
| Higiene de texto/marca | Busca de siglas legadas proibidas em `apps`, `packages`, `data`, `native`, `docs` | **0 ocorrências** em produto/UI/dados/docs (apenas asserção negativa em `packages/core/test/r08Catalog.test.ts`) |
| Segurança de catálogo restrito | Verificação de `.m3u8` em `data/catalog.restricted.json` | **0 ocorrências** |
| Isolamento de fixtures no bundle | Varredura de `vito-r06-test`, `vito-r08-test`, `tests/fixtures`, `*.mp4`, `*.m3u8`, `*.ts` em `apps/web/dist` | **0 vazamentos** |
| Testes Kotlin/Media3 (Android) | Não re-executados neste ciclo (zero alteração em `native/android-capacitor` desde `0f83c2f` / merge `7da1029`; ver `docs/R08-ANDROID-TV-REPORT.md`) | **Preservado (sem alteração)** |
| Homologação em hardware físico | iPhone Safari standalone, Android físico, Android TV/Google TV e TV Box 1–2 GB | **PENDENTE** |

> **Observação de ambiente:** O runner possuía Chromium `chromium-1255` e WebKit `webkit-2388` instalados em `/opt/ms-playwright/`. Os testes E2E foram executados apontando `CHROMIUM_PATH` e `WEBKIT_PATH` (suportado via variável de ambiente em `r07-mobile.spec.ts` e `r08-streaming.spec.ts`, sem caminhos fixos no código).

---

## 2. Fixtures Sintéticos de Mídia (Locais e Isolados de `dist/`)

| Fixture | Caminho | Codec / Especificações | Tamanho / Duração |
| --- | --- | --- | --- |
| MP4 VOD R08 | `apps/web/tests/fixtures/mp4/vito-r08-test.mp4` | H.264 (`avc1`) Constrained Baseline L3.0, `426x240`, 24 fps, `yuv420p`, GOP 24 + AAC LC `44.1 kHz` mono `48 kbps`, `-movflags +faststart` | `208.946 B` (~205 KB) / `12,00 s` |
| HLS Sintético R06 | `apps/web/tests/fixtures/hls/vito-r06-test.m3u8` + `segment_000..014.ts` | MPEG-TS `426x240` servido localmente | ~1,67 MB (15 segmentos) |

O `ffmpeg` embutido do Playwright continha apenas `libvpx-vp9`. Instalou-se `ffmpeg 6.1.1-3ubuntu5` (Ubuntu noble, com `libx264` e `aac`) para gerar o MP4 H.264 Baseline real com cabeçalho `moov` no início (`faststart`). Confirmou-se via `canPlayType` e decodificação real que `chromium-1255` suporta `avc1.42E01E, mp4a.40.2` nativamente (`readyState: 4`). Nenhum fixture é copiado para `apps/web/dist`.

Nos testes E2E, `https://qa-addon.vito.example/**` e `https://media-qa.vito.example/**` (com suporte a HTTP `206 Partial Content` para `Range` do MP4) foram atendidos via `page.route(...)`, preservando todas as validações HTTPS e anti-SSRF do código de produção.

---

## 3. Defeitos Reais Encontrados e Corrigidos

1. **HTTP 403 em logos de emissoras (`i.imgur.com`) com `Referer: http://127.0.0.1:4173/`**  
   - **Causa:** Validado via `curl`: `i.imgur.com` retorna HTTP `200` sem `Referer` e HTTP `200` com domínio de produção, mas HTTP `403` com `Referer` localhost/loopback (afetando dev local, WebView Capacitor e Playwright).  
   - **Correção:** Adicionado `referrerPolicy="no-referrer"` em `<img>` de `apps/web/src/components/CompactMediaCard.tsx` e `apps/web/src/components/MediaDetailModal.tsx`. Zerou os erros de console 403 e passou a exibir logos reais nos cards.

2. **Dessincronização entre foco DOM e Norigin Spatial Navigation no Modo TV 10-Foot**  
   - **Causa:** `Tv10FootShell.tsx` inicializava o Norigin sem `shouldFocusDOMNode: true` e sem espelhar `onFocus` do DOM para `setFocus(focusKey)`. Ao focar um botão via teclado/`Tab` e pressionar `Enter`, o Norigin interceptava a tecla e disparava `onEnterPress` em `TV_ROOT` (nenhuma ação); além disso, setas D-pad não atualizavam `document.activeElement`.  
   - **Correção:** Habilitado `shouldFocusDOMNode: true` no `init(...)` de `Tv10FootShell.tsx` e adicionado `onFocus` protegido (`if (getCurrentFocusKey() !== focusKey) setFocus(focusKey)`) em `TvMediaCard`, `TvHistoryCard` e `TvNavButton`.

3. **Largura distorcida dos CTAs do Hero no Modo TV 1080p**  
   - **Causa:** Visualização de `android-tv/tv-1080p-home.png` revelou o botão `▶ Assistir Agora` esticado por `.vito-nav-item { width: 100%; }` dentro do container `flex`, comprimindo `Explorar Addons`.  
   - **Correção:** Adicionada prop `autoWidth` em `TvNavButton` (`!w-auto shrink-0 px-6`) aplicada aos dois CTAs do Hero em `Tv10FootShell.tsx`.

4. **Alinhamento vertical desigual de CTAs nos trilhos horizontais da Home**  
   - **Causa:** Títulos de 2 linhas (ex.: `TV Guará — Rede Massa (Ponta Grossa)`) empurravam o botão `ASSISTIR AGORA` para baixo em relação aos vizinhos no trilho flex.  
   - **Correção:** Adicionada classe `h-full` ao `<article>` de `CompactMediaCard.tsx`.

### Ajustes de Testes (Preservando Invariantes R06/R07)
- `platform-layouts.spec.ts`: adaptado para pouso padrão em `home`, navegação para `TV ao Vivo`, validação de virtualização limitada (DOM `< 80` em reproduzíveis e `< 120` em `Todos`), rolagem revelando novos canais, bloqueio sem consentimento em playlists privadas e escopo de seletor `main` para o botão `Todos`.
- `r06-playback.spec.ts`: adaptado para botão `Listas (N)` no TV Shell, navegação até `TV ao Vivo` no smoke test remoto, e respeito ao throttle de `80ms` do Norigin verificando movimento real `ArrowRight` → `Fixture B` e `ArrowLeft` → `Fixture A`.
- `r07-mobile.spec.ts`: cache atualizado para `vito-iptv-shell-r08` (garantindo remoção de `vito-iptv-shell-v1` e `vito-iptv-shell-r07` preservando `outro-app`), suporte a `WEBKIT_PATH`, preservando iPhone 320/390 WebKit standalone, safe areas `> 47px`, auto-hide header, buscas (`rpc curitiba`, `bloomberg business television`, `tv camara`), resize de teclado virtual, rotação paisagem e `Topo`.
- `r08-streaming.spec.ts`: nova suíte completa Desktop + Stremio Addon + Mobile WebKit/Android + Android TV 10-foot/D-pad + coleta de métricas de performance e 17 screenshots.

---

## 4. Métricas de Performance, Bundle e Memória

Fonte: `artifacts/r08/perf-metrics.json` (build de produção servido via `vite preview`, viewport `1440x900`).

### 4.1 Navegação e DOM (Virtualização `@tanstack/react-virtual`)
| Métrica | Valor Medido |
| --- | --- |
| `domContentLoaded` | **111 ms** |
| `loadEventEnd` | **111 ms** |
| Horizontal overflow (`home`) | **false** (`1440 / 1440`) |
| Elementos com `backdrop-filter` / `-webkit-backdrop-filter` | **0** |
| Itens no catálogo total (`home` métricas) | **220** reproduzíveis vs **9.885** catalogados |
| Filtro `Todos` em `TV ao Vivo` | **8.483 itens exibidos** (fatia `live` dos 9.885) |
| Nós DOM totais com 8.483 itens ativos | **473 nós** |
| Cards `.vito-card` montados no topo | **15 cards** |
| Cards `.vito-card` montados após `scrollTo(0, 15000)` | **27 cards** (títulos trocados) |
| JS Heap usado (`performance.memory.usedJSHeapSize`) | **25,04 MB** |
| JS Heap alocado (`performance.memory.totalJSHeapSize`) | **48,62 MB** |

### 4.2 Tamanho dos Artefatos de Produção (`apps/web/dist/`)
| Grupo | Raw | Gzip | Observação |
| --- | ---: | ---: | --- |
| Chunks modernos (`dist/assets`, sem `-legacy`) | `1.614,72 KB` | **`446,67 KB`** | 15 arquivos (`css` + `js` modernos) |
| Chunks legados (`*-legacy-*.js`) | `1.737,99 KB` | **`477,93 KB`** | 14 arquivos (compatibilidade WebView antigo) |
| Catálogo estendido assíncrono (`dist/data/catalog.metadata.extended.json`) | `5,15 MB` | **`0,41 MB`** | Carregado fora do bundle principal |
| Principais chunks modernos | — | — | `index`: `522,13 kB` (`91,74 kB` gz); `vendor-hls`: `609,96 kB` (`187,77 kB` gz); `polyfills`: `195,02 kB` (`76,56 kB` gz); `vendor-react`: `143,03 kB` (`45,81 kB` gz); `vendor-spatial`: `53,38 kB` (`16,66 kB` gz); `vendor-virtual`: `49,19 kB` (`14,34 kB` gz); `index.css`: `30,61 kB` (`6,95 kB` gz) |
| Painéis lazy-loaded (modernos) | — | — | `MediaDetailModal`: `3,64 kB` gz; `PlaylistManagerPanel`: `3,59 kB` gz; `AddonManagerPanel`: `2,73 kB` gz; `SettingsPanel`: `1,99 kB` gz; `SecurityLabPanel`: `1,88 kB` gz; `WatchHistoryPanel`: `1,58 kB` gz |

> **Nota:** `totalRawBytes` combinado (moderno + legado) em `perf-metrics.json` é `3.433.182 B` (`946.797 B` gzip), porém cada navegador baixa **apenas** a trilha moderna ou a trilha legada, além dos painéis lazy-loaded sob demanda.

---

## 5. Resultados de Reprodução (HLS e MP4 VOD) e Recuperação de Foco TV

| Cenário | Tipo | Resolução | `readyState` | Avanço / Resultado | Status |
| --- | --- | :---: | :---: | --- | :---: |
| Desktop `Fixture A` → `Fixture B` (`r06-playback.spec.ts`) | HLS local sintético | `426x240` | `4` | `0.03s → 11.00s` (`+10.97s`), troca limpa A→B, `0` erros console/página | **PASS** |
| TV 10-Foot `Fixture A` → `Fixture B` (`r06-playback.spec.ts`) | HLS local sintético | `426x240` | `4` | `0.02s → 10.99s` (`+10.97s`), troca limpa A→B, `0` erros console/página | **PASS** |
| `TV Câmara` (`approved-hls-playback.json`) | HLS remoto real | `1920px` | `4` | `109.01s → 119.03s` (`+10.01s`) | **PASS (real)** |
| `Sinal de Referência HLS (Mux QA)` (`approved-hls-playback.json`) | HLS remoto real | `1280px` | `4` | `0.33s → 10.39s` (`+10.06s`) | **PASS (real)** |
| Addon QA MP4 VOD (`r08-streaming.spec.ts`) | MP4 H.264/AAC local | `426x240` | `>= 2` | Decodificou, `seek` para `6000ms` (`>= 5.5s`), persistiu em `localStorage` pós-reload (`50%`) | **PASS** |
| Addon QA HLS (`r08-streaming.spec.ts`) | HLS local sintético | `426x240` | `>= 2` | Decodificou, avançou `> 0.5s`, barra VOD `00:00 / 00:30` | **PASS** |
| Recuperação de foco TV (`tv-focus-recovery.json`) | D-pad / Norigin + DOM | `1920x1080` | — | `noriginFocused: 1`, `activeTag: "BUTTON"`, `activeIsBody: false` (`Horizonte Digital QA`) | **PASS** |

---

## 6. Verificações de Segurança Validadas em E2E

- **Consentimento obrigatório:** instalação de addon e importação de playlist M3U bloqueadas quando checkbox de autorização está desmarcado.
- **Erros de URL e anti-SSRF no Gerenciador de Addons:** `[INVALID_URL]`, `[INSECURE_PROTOCOL]` (`http://`), `[PRIVATE_HOST_BLOCKED]` (`https://192.168.1.5/manifest.json`) e `[HTTP_ERROR]` (HTTP 500 simulado).
- **Filtro de streams Stremio (`MediaDetailModal`):** exibe `4 fonte(s) bloqueada(s)` (`P2P_TORRENT_BLOCKED` via `infoHash`, `magnet:`, `INSECURE_PROTOCOL`, `PRIVATE_HOST_BLOCKED`), separa `Portal Oficial Externo` (`externalUrl`) e ignora `behaviorHints.proxyHeaders`.
- **Service Worker (`vito-iptv-shell-r08`):** ativa novo cache e remove caches legados `vito-iptv-shell-v1` e `vito-iptv-shell-r07` sem interferir em caches de outras aplicações (`outro-app`).
- **Contrato de paginação e busca Stremio:** validado `skip=20` (4 itens restantes de 24) e `search=Feature` (`Vito QA Feature Film`).

---

## 7. Inventário dos 17 Screenshots e Inspeção Visual

Todos os arquivos foram salvos em `artifacts/r08/screenshots/` (gitignored):

| Categoria | Arquivos |
| --- | --- |
| `desktop/` (6) | `home.png`, `live-tv-virtualized.png`, `movies-series-detail.png`, `addons-manager.png`, `unified-search.png`, `player-hls.png` |
| `mobile/` (4) | `iphone-390-webkit-home.png`, `iphone-320-webkit-live.png`, `iphone-390-addons.png`, `android-412-home.png` |
| `android-tv/` (4) | `tv-1080p-home.png`, `tv-1080p-live.png`, `tv-1080p-series-episodes.png`, `tv-1080p-addons.png` |
| `streaming-experience/` (3) | `continue-watching-history.png`, `mp4-vod-player.png`, `settings-panel.png` |

### Achados da Inspeção Visual
- **Aprovados sem clipping/overflow:** `desktop/home.png` (CTAs alinhados nos trilhos após `h-full`, logos reais carregados), `desktop/live-tv-virtualized.png`, `desktop/addons-manager.png`, `desktop/movies-series-detail.png`, `desktop/unified-search.png` (`28 itens` para `HBO`, incluindo `HBO`, `HBO+`, `HBO Family`, `HBO 1/2`), `desktop/player-hls.png`, `mobile/iphone-390-webkit-home.png` (safe-area superior/inferior íntegras), `mobile/iphone-320-webkit-live.png`, `mobile/android-412-home.png`, `android-tv/tv-1080p-home.png` (CTAs do Hero lado a lado após `autoWidth`), `android-tv/tv-1080p-live.png`, `android-tv/tv-1080p-series-episodes.png`, `streaming-experience/mp4-vod-player.png` (`VITO IPTV R08 VOD QA` em `0:06 / 0:12`), `streaming-experience/continue-watching-history.png` (barra vermelha 50%), `streaming-experience/settings-panel.png`.
- **Observações cosméticas não bloqueantes (sugestões para R09):**
  1. **Contraste de logos PNG escuros (`HBO`, `HBO Family`, etc.):** em `desktop/unified-search.png`, logotipos transparentes em tinta preta têm baixo contraste sobre o fundo `#0b1c35`. Uma versão futura pode detectar/exibir um backplate suave ou priorizar variantes claras/monocromáticas brancas.
  2. **Busca contextual em `TV ao Vivo`:** digitar na barra de busca superior enquanto em `TV ao Vivo` filtra apenas canais ao vivo (comportamento útil, mas pode surpreender quem busca `HBO` fora da aba `Buscar`). Considerar dica visual no placeholder ou link rápido `"Buscar em todo o catálogo"`.
  3. **Altura do player em `1440x900`:** em `mp4-vod-player.png`, o vídeo `aspect-video` deixa a barra customizada de seek bem próxima à borda inferior em `900px` de altura (um `max-h-[65vh]` opcional melhoraria o respiro acima da dobra).

---

## 8. Limitações Conhecidas e Itens Pendentes

1. **Emissoras remotas além de `TV Câmara` e `Mux QA Reference`:** embora `TV Câmara` (1920px) e `Mux QA Reference` (1280px) tenham reproduzido ao vivo em Chromium neste ambiente, os demais **218 canais** de `data/playback.approved.json` foram validados apenas via sondagem HTTP automatizada de 3 etapas (AGENT-04), não individualmente em navegador real. Georrestrições, SSAI e disponibilidade ao vivo podem variar por ISP/região.
2. **Addons Stremio e VOD MP4 em E2E:** validados com `page.route(...)` interceptando domínios HTTPS de QA com bytes reais em disco; addons comunitários reais em produção exigem CORS aberto e HTTPS público.
3. **Testes JVM Android:** não foram re-executados neste ciclo pois não houve alterações em `native/android-capacitor` desde a validação reportada em `docs/R08-ANDROID-TV-REPORT.md`.
4. **Homologação em hardware físico — PENDENTE:** necessário validar manualmente em iPhone físico (Safari iOS standalone/PWA), smartphone Android físico, Android TV/Google TV e TV Boxes reais de 1–2 GB de RAM (decodificação por hardware Media3, fluidez de memória em longas sessões, controle remoto infravermelho/Bluetooth).
