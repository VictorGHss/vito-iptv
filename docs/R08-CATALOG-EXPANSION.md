# VITO IPTV — R08: Expansão de Catálogo, Logos HTTPS e Mapeamentos EPG

**Data:** 02/01/2027  
**Branch:** `feat/r08-catalog`  
**Base:** `integration/r08-full-mvp` (`f60c18c`)  
**Custo adicional:** R$ 0  
**Isolamento de código:** Alterações restritas aos arquivos de propriedade do AGENT-04 (`data/*.json`, `apps/web/public/data/catalog.metadata.extended.json`, `scripts/*r08*`, `packages/core/test/r08Catalog.test.ts`, `docs/R08-CATALOG-EXPANSION.md`). Zero modificações em `packages/core/src/*`, `apps/web/src/*` ou `native/*`.

---

## 1. Comparativo Quantitativo: R07 vs. R08

| Métrica | R07 (`f60c18c`) | R08 (`feat/r08-catalog`) | Delta |
| --- | ---: | ---: | ---: |
| Total de registros catalogados (curado + estendido) | 9.872 | **9.885** | +13 |
| Catálogo curado (`data/catalog.metadata.json`) | 195 | **265** | +70 (+35,9%) |
| Catálogo estendido deduplicado (`catalog.metadata.extended.json`) | 9.677 | **9.620** | -57 (promovidos) |
| Tamanho de `catalog.metadata.extended.json` | 4.881.533 B (4,66 MiB) | **5.402.843 B (5,15 MiB)** | +521.310 B (+10,7%) |
| **Canais reproduzíveis no app (`data/playback.approved.json`)** | **150** | **220** | **+70 (+46,7%)** |
| Reprodução direta HLS (`direct-hls`) | 149 | **219** | +70 |
| Incorporação oficial (`official-embed`) | 1 (`tv-senado`) | **1** (`tv-senado`) | 0 |
| Reproduzíveis Brasil (`BR`) | 49 | **59** | +10 (+20,4%) |
| Reproduzíveis Internacionais / FAST | 101 | **161** | +60 (+59,4%) |
| **Cobertura de `logoUrl` HTTPS no catálogo curado** | **0 / 195 (0,0%)** | **263 / 265 (99,2%)** | **+263** |
| Cobertura de `logoUrl` HTTPS nos canais reproduzíveis | 0 / 150 (0,0%) | **218 / 220 (99,1%)** | +218 |
| Cobertura de `logoUrl` HTTPS nas 16 marcas comerciais | 0 / 16 (0,0%) | **16 / 16 (100,0%)** | +16 |
| **Cobertura de `logoUrl` HTTPS no catálogo estendido** | **0 / 9.677 (0,0%)** | **9.093 / 9.620 (94,5%)** | **+9.093** |
| **Mapeamentos EPG (`data/epg.br.json`)** | **144** | **201** | **+57 (+39,6%)** |
| Canais restritos (`data/catalog.restricted.json`) | 30 (24 `subscription_required`) | **30** (24 `subscription_required`) | 0 |
| URLs `.m3u8` em `data/catalog.restricted.json` | 0 | **0** | 0 |
| Duplicatas entre catálogo curado e estendido | 0 | **0** | 0 |

---

## 2. Distinções Essenciais de Transparência

1. **Metadados catalogados vs. streams reproduzíveis no app:**
   - Os **9.885 registros** representam o acervo total de metadados (canais oficiais, abertos, internacionais e por assinatura) disponíveis para busca e consulta no portal oficial (`official_link` / `subscription_required` / `pending_review` / `unavailable`).
   - Apenas os **220 canais** listados em `data/playback.approved.json` (219 `direct-hls` + 1 `official-embed`) são reproduzíveis diretamente no player do aplicativo, com `authorizedOrigin` e `validatedUrl` exclusivamente HTTPS públicos.
   - O catálogo estendido (`9.620` registros) **não** contém campo `streamUrl` e mantém `accessStatus: "official_link"`.

2. **Sondagem HTTP automatizada vs. reprodução física/browser:**
   - Os **70 novos canais R08** foram aprovados por **sondagem HTTP automatizada de 3 etapas** em `02/01/2027` (`scripts/probe_r08_catalog.py`).
   - Essa sondagem confirma disponibilidade do manifesto master, playlist de variante (`#EXTINF`), primeiro segmento (`Range: bytes=0-511`), ausência de DRM, compatibilidade H.264/AVC e cabeçalho CORS no ambiente de teste.
   - Ela **não substitui** a validação de reprodução em navegador real ou dispositivo físico Android/TV Box, onde georrestrição dinâmica, inserção de anúncios server-side (SSAI), codecs de hardware e políticas de rede do ISP podem variar.

---

## 3. Distribuição dos Canais Reproduzíveis por Categoria (R07 vs. R08)

| Categoria | R07 | R08 | Delta | Destaques adicionados na R08 |
| --- | ---: | ---: | ---: | --- |
| **Séries** | 15 | **27** | +12 | Portlandia, SNL Vault, Anger Management Channel, Hell's Kitchen, Midsomer Murders, MythBusters, McLeod's Daughters, Johnny Carson TV, The Carol Burnett Show, Are We There Yet?, HerSphere, Fréquence Novelas |
| **Esportes** | 16 | **27** | +11 | TyC Sports, Sportitalia, Sportitalia Solocalcio, Inter TV, Tennis Channel, PFL MMA, PGA Tour, TSN The Ocho, Cricket Gold, World of Freesports, World Poker Tour |
| **Filmes** | 14 | **26** | +12 | MovieSphere, OuterSphere, Tribeca Channel, Wu Tang Collection, MyTime Movie Network (ES), RTVE Somos Cine, NEW K.MOVIES, Runtime Español, Ciné Western (FR), Ciné Nanar, Scares by Shudder, wedotv Movies |
| **Documentários** | 11 | **19** | +8 | Bloomberg Originals, WaterBear, INWILD, Law & Crime, Court TV, Deadly Women, Love Pets, InWonder |
| **Entretenimento** | 14 | **18** | +4 | Terra Viva (Wurl FAST), Chroma TV, The Jamie Oliver Channel, America's Test Kitchen |
| **Música** | 6 | **16** | +10 | **Trace Brazuca (PT/BR)**, Trace Latina, Vevo Pop, Vevo Latino, Qwest TV, Sol Música, Radio Italia TV, Stingray Classic Rock, Stingray Everything '80s, Stingray Today's K-Pop |
| **Infantil** | 11 | **14** | +3 | Caillou, Clan Internacional (RTVE), Knowledge Network |
| **Regional Brasil** | 6 | **13** | +7 | TV Comunitária (DF), Araruna TV (PB), TV Mais Maricá (RJ), TV Zoom (RJ), Adesso TV (RS), TV Caravelas (BA), Fala Litoral (SP) |
| **Educação & Cultura** | 8 | **11** | +3 | PBS, Classic Arts Showcase, TV Life America |
| **Internacional & FAST** | 11 | **11** | 0 | Preservados da R06/R07 (Bloomberg TV, France 24, DW, NHK World etc.) |
| **Notícias** | 9 | **9** | 0 | Preservados da R06/R07 |
| **Anime** | 7 | **7** | 0 | Preservados da R07 (RetroCrush, Anime x HIDIVE, FilmRise Anime, ADN TV+, Yu-Gi-Oh!, Gong Anime) |
| **Paraná Regional** | 6 | **6** | 0 | Preservados da R06/R07 |
| **TV Aberta Brasil** | 6 | **6** | 0 | Preservados da R06/R07 |
| **Legislativo & Público** | 4 | **4** | 0 | TV Câmara, TV Senado (embed), Canal Gov, TV Assembleia PR |
| **Entretenimento & FAST** | 3 | **3** | 0 | Preservados da R06/R07 |
| **Variedades & Cultura** | 2 | **2** | 0 | Preservados da R06/R07 |
| **Referência Técnica** | 1 | **1** | 0 | Mux QA Reference |
| **Total Reproduzível** | **150** | **220** | **+70** | **219 `direct-hls` + 1 `official-embed`** |

---

## 4. Distribuição de Idiomas e Países (Reproduzíveis)

### Idiomas (contagem multi-idioma por canal)

| Idioma (ISO 639-2) | R07 | R08 | Delta |
| --- | ---: | ---: | ---: |
| `eng` (Inglês) | 87 | **130** | +43 |
| `por` (Português) | 51 | **62** | +11 |
| `spa` (Espanhol) | 9 | **17** | +8 |
| `fra` (Francês) | 3 | **8** | +5 |
| `jpn` (Japonês) | 5 | **5** | 0 |
| `kor` (Coreano) | 2 | **4** | +2 |
| `ita` (Italiano) | 0 | **4** | +4 |
| `deu` (Alemão) | 3 | **3** | 0 |
| `ara` (Árabe) | 1 | **1** | 0 |

### Países dos 220 Canais Reproduzíveis (R08)

`US` (106), `BR` (59), `FR` (11), `CA` (9), `DE` (8), `ES` (7), `IT` (4), `MX` (3), `CH` (2), `NL` (2), `PT` (1), `QA` (1), `KR` (1), `CN` (1), `JP` (1), `AT` (1), `TR` (1), `AR` (1), `AU` (1).

---

## 5. Metodologia de Sondagem, Logos e Higiene de Direitos

### 5.1 APIs oficiais e scripts (`scripts/probe_r08_catalog.py` e `scripts/update-r08-catalog-expansion.py`)
- Coleta via biblioteca padrão do Python (`urllib.request` + `concurrent.futures`) em `https://iptv-org.github.io/api/`: `channels.json`, `logos.json`, `streams.json`, `guides.json` e `blocklist.json`.
- **Enriquecimento de `logoUrl`:** construiu-se um mapa validado para **31.092 canais** exigindo `https://`, ausência de credenciais na URL, hostname público (rejeitando `localhost`, `.local`, `.internal` e IPs privados/loopback/link-local/reservados), limite de comprimento (`<= 260`), sem `data:`/`javascript:`/`redirect`/`proxy`/`token=` e preferência por `in_use: true`, `PNG`/`WebP`/`SVG` e logotipos compatíveis com fundo escuro (penalizando tag `black` pura).
  - Apenas 2 canais curados ficaram sem `logoUrl`: `mux-qa-reference` (sem `iptvOrgId`) e `lamore-rock-show-webtv` (sem URL aprovada pelos filtros estritos).

### 5.2 Sondagem técnica em 3 etapas
De **305 candidatos limpos** pré-filtrados, **224** passaram nas 3 etapas em **6,6 s** (32 workers paralelos, timeout de 5 s):
- **Etapa 1 (Master `#EXTM3U`):** HTTPS público (inclusive após redirects), HTTP 200, CORS explícito (`Access-Control-Allow-Origin`), rejeição estrita de DRM (`#EXT-X-KEY` / `#EXT-X-SESSION-KEY` com `METHOD != NONE`, `SAMPLE-AES`, `urn:uuid:`, Widevine, FairPlay, PlayReady) e exclusão de streams exclusivamente HEVC (`hvc1`/`hev1` sem fallback `avc1`).
- **Etapa 2 (Playlist de variante `#EXTINF`):** priorização de variante H.264/AVC, HTTPS público pós-redirect, HTTP 200, CORS e checagem de DRM.
- **Etapa 3 (Segmento `Range: bytes=0-511`):** HTTPS público pós-redirect, HTTP 200/206, CORS e pelo menos 16 bytes recebidos.

Descartes automáticos na sondagem: `http_err_403` (25), `stage1_no_cors` (22), `http_err_400` (7), `stage1_not_m3u8` (5), `http_err_504` (5), `stage1_hevc_only` (4), `network_or_timeout` (4), `stage3_invalid_seg_url` (2), `http_err_404` (2), `http_err_502` (2), `stage2_drm` (2), `stage3_no_cors` (1).

### 5.3 Higiene de Direitos e Segurança
- Exclusão de todos os IDs presentes em `blocklist.json`, canais `is_nsfw`, encerrados (`closed`), religiosos ou que exijam `referrer`/`user_agent` customizados.
- Exclusão de tokens efêmeros/JWT (`eyJhbGci`, `token=`, `expires=`, `signature=`, `hdnea=`) e redirecionadores de terceiros (`jmp2.uk`).
- Exclusão de retransmissões não autorizadas de marcas de TV por assinatura (HBO, ESPN, SporTV, Cartoon Network, Tooncast, Cartoonito, Discovery, Animal Planet, National Geographic, Nickelodeon, Telecine, Warner, TNT, AXN, Sony, GloboNews, Premiere, Combate etc.) e de redes comerciais abertas brasileiras em servidores genéricos (incluindo exclusão explícita de `Record.br`, `RedeSPTV.br`, `BoasNovas.br` e `PureFlixTV.us`).
- Todos os 70 novos registros em `data/playback.approved.json` possuem `verifiedAt: "2027-01-02"`, `mode: "direct-hls"` e `technicalValidation.segmentVerified: true`.
- Preservação integral de todas as **16 marcas comerciais** (`subscription_required`), de todos os canais críticos da R07 (`tv-camara`, `mux-qa-reference`, `rpc-tv-curitiba`, `bloomberg-tv`, `sportv`, `tv-senado`) e de zero ocorrências de siglas institucionais legadas não autorizadas nos arquivos de dados.

---

## 6. Validação de Testes e Pendências Pós-Merge

- **`packages/core/test/r08Catalog.test.ts`:** 7/7 testes **aprovados** (expansão `> 150`, EPG `> 144`, logos curados `>= 50%` e estendidos HTTPS não-privados, zero `.m3u8` em `catalog.restricted.json`, 16 marcas comerciais intactas, canais críticos R07 preservados e ausência total de termos institucionais legados nos dados curados).
- **`packages/core/test/core.test.ts`**, **`contracts.test.ts`**, **`playlistStorage.test.ts`** e **`apps/web/src/adapters/playerAdapter.test.ts`:** todos **aprovados** (14/14).
- **Testes legados fora do escopo de propriedade do AGENT-04 (para atualização pelo AGENT-06/AGENT-07 pós-merge):**
  - `packages/core/test/extendedCatalog.test.ts` mantém contagens exatas da R07 (`195`, `9677`, `150`, `149`, `144`) — falharam apenas por essas asserções estáticas (os invariantes de deduplicação, categorias, marcas comerciais e ausência de `.m3u8` continuam válidos).
  - `apps/web/tests/e2e/platform-layouts.spec.ts` (linha 15) também contém contagem exata da R07 (`toHaveCount(150)`), devendo ser atualizada para `220` após o merge.
