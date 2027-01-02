# VITO IPTV — R07: Expansão do Catálogo de Entretenimento e Auditoria Comercial

**Data:** 01/01/2027  
**Branch:** `agent/gemini/r07-catalog-expansion`  
**Base:** `integration/r06-full-mvp` (`04006895147af131b50dc6d292c3ffb9414d787b`)  
**Custo adicional:** R$ 0  
**Isolamento de código:** Zero alterações em `apps/web/src/*` ou `native/*` (componentes de UI e player preservados integralmente).

---

## 1. Comparativo Quantitativo: R06 vs. R07

| Métrica | R06 (`integration/r06-full-mvp`) | R07 (`agent/gemini/r07-catalog-expansion`) | Delta |
| --- | ---: | ---: | ---: |
| Total catalogado (curado + estendido) | 9.851 | **9.872** | +21 |
| Catálogo curado (`catalog.metadata.json`) | 80 | **195** | +115 (+143,8%) |
| Catálogo estendido deduplicado | 9.771 | **9.677** | -94 promovidos |
| **Canais efetivamente reproduzíveis** | **49** | **150** | **+101 (+206,1%)** |
| Reprodução direta HLS (`approved_direct`) | 48 | **149** | +101 |
| Incorporação oficial (`approved_embed`) | 1 (TV Senado) | **1** (TV Senado) | 0 |
| Reproduzíveis Brasil (`BR`) | 37 | **49** | +12 (+32,4%) |
| Reproduzíveis Internacionais / FAST | 12 | **101** | +89 (+741,7%) |
| Canais por assinatura catalogados (`subscription_required`) | 10 | **24** | +14 (+140,0%) |
| Canais com mapeamento EPG (`data/epg.br.json`) | 48 | **144** | +96 (+200,0%) |

### Virada Editorial (Entretenimento vs. Legislativo/Notícias)
Na R06, os 49 canais reproduzíveis concentravam-se majoritariamente em **Notícias (9)**, **Educação & Cultura (8)** e **Legislativo & Público (4)**, com **zero** canais reproduzíveis em Filmes, Séries, Infantil, Anime, Esportes, Documentários ou Música.  
Na R07, os canais legislativos caíram de **8,2%** para **2,7%** do acervo reproduzível, enquanto **Entretenimento, Filmes, Séries, Infantil, Anime, Esportes, Documentários, Música e Regionais BR** passaram a compor a maioria absoluta dos **150 canais reproduzíveis**.

---

## 2. Fontes Autorizadas Reproduzíveis por Categoria (R07)

| Categoria | R06 | R07 | Exemplos validados em 3 etapas |
| --- | ---: | ---: | --- |
| **Esportes** | 0 | **16** | CBS Sports Golazo Network, NBC Sports NOW, NFL Channel, NBA TV (FAST), MLB Network FAST, beIN SPORTS XTRA en Español, FUEL TV, Glory Kickboxing, FloRacing, Monster Jam |
| **Séries** | 0 | **15** | Baywatch, Designated Survivor, Cold Case Files, 48 Hours, FilmRise Classic TV, Degrassi, Ghost Hunters, Fear Factor, Deal or No Deal, PBS Retro, The Conners, MST3K |
| **Filmes** | 0 | **14** | DUST (Sci-Fi), 24 Hour Free Movies, 50 Cent Action, Gravitas Movies, Hallmark Movies & More, Ebony TV by Lionsgate, Filmex, Filmex Clásico, Cine Friki, ARTFLIX |
| **Entretenimento (+ FAST)** | 3 | **17** | Rede Brasil, Rede NGT, Petlovers TV, FailArmy, Just for Laughs Gags, Comedy Dynamics, Dry Bar Comedy+, Kevin Hart's LOL! Network, BBC Food, BBC Home & Garden, bon appétit, Gusto TV |
| **Infantil** | 0 | **11** | Baby Shark TV, Kartoon Channel!, ToonGoggles, Ninja Kidz TV, pocket.watch, Clan (RTVE), KiKA (ARD/ZDF), Brat TV, Hasbro Legends, Animation+, MeTV Toons |
| **Documentários** | 0 | **11** | Curiosity NOW, Documentary+, MagellanTV Now, NatureTime (Love Nature), Terra Mater WILD, Adventure Earth, Popular Science, Get.factual, BritBox Mysteries, Dateline 24/7 |
| **Anime** | 0 | **7** | RetroCrush, Anime x HIDIVE, FilmRise Anime, ADN TV+, Yu-Gi-Oh!, Yu-Gi-Oh! en Español, Gong Anime |
| **Música** | 0 | **6** | Movie Music by Stingray, NEW K-POP, DASDING 90.8 (SWR), Circle Country, Lamore Rock Show WebTV (BR), KpopTV Play Brasil (BR) |
| **Paraná Regional + Regional BR + Aberta BR** | 11 | **18** | **TV Guará / Rede Massa (Ponta Grossa - PR)**, RBA TV (PA), TV Clube (PE), O Dia TV (PI), Amazon Sat (AM), TV Cidade Verde (MT), TV Aliança Catarinense (SC) + R06 |
| **Internacional & FAST (R06)** | 11 | **11** | France 24, DW, NHK World, Al Jazeera, Euronews, Reuters TV, NASA+ |
| **Notícias (R06)** | 9 | **9** | Jovem Pan News, Record News, BandNews, CNN Brasil e regionais BR |
| **Educação & Cultura / Variedades (R06)** | 10 | **10** | TV Cultura, TV Brasil, Canal Educação, Univesp TV, TV Escola |
| **Legislativo & Público (R06)** | 4 | **4** | TV Câmara, TV Senado (embed), Canal Gov, TV Assembleia PR |
| **Referência Técnica (R06)** | 1 | **1** | Mux Test Stream (QA) |
| **Total Reproduzível** | **49** | **150** | **149 `direct-hls` + 1 `official-embed`** |

---

## 3. Metodologia de Validação Técnica (Zero "HTTP 200 Falso Positivo")

Nenhum canal novo da R07 foi promovido apenas por constar no `iptv-org` ou retornar `HTTP 200` no manifesto raiz. O script `scripts/probe_r07_entertainment.py` auditou **450 candidatos** em **3 etapas sequenciais obrigatórias**:

1. **Etapa 1 — Manifesto Master (`#EXTM3U`)**:
   - Somente `https://` (HTTPS obrigatório para compatibilidade Web/Android TV).
   - Cabeçalho CORS explícito (`Access-Control-Allow-Origin: *` ou refletido) exigido para reprodução sem proxy em `HLS.js`.
   - Rejeição automática de sinais com DRM (`#EXT-X-KEY` diferente de `METHOD=NONE`, `SAMPLE-AES`, FairPlay/Widevine) ou streams exclusivos HEVC (`hvc1`/`hev1` sem variante H.264 `avc1`), preservando compatibilidade com TV Boxes modestas e navegadores desktop/mobile.
2. **Etapa 2 — Playlist de Variante (`#EXTINF`)**:
   - Resolução da variante H.264 + AAC (`avc1` + `mp4a.40.2`), validação de `HTTP 200`, CORS e presença de segmentos reais (`#EXTINF`).
3. **Etapa 3 — Segmento de Mídia (`Range: bytes=0-511`)**:
   - Requisição efetiva dos primeiros 512 bytes do primeiro segmento `.ts`/`.m4s`/`.cmfv` com verificação de `HTTP 200`/`206` e cabeçalho CORS.
   - Resultado salvo em `technicalValidation.segmentVerified: true` em todos os **101 novos canais** promovidos.

Das 450 fontes sondadas, **332** passaram nas 3 etapas técnicas; destas, foram selecionadas **101 fontes** após filtragem de higiene de direitos (excluindo retransmissões de terceiros não verificadas de redes comerciais abertas como Record/SBT em servidores genéricos e canais exclusivamente religiosos).

---

## 4. Auditoria das 16 Marcas Comerciais Solicitadas (TV por Assinatura)

Todas as 16 marcas solicitadas estão presentes no catálogo curado (`data/catalog.metadata.json`), classificadas por gênero editorial com `modality: "cabo"` e `accessStatus: "subscription_required"`, acompanhadas de portal oficial em `data/catalog.restricted.json` e **zero URLs `.m3u8` não autorizadas**:

| # | Canal / Marca | `channelId` | `iptvOrgId` | Categoria | Portal Oficial | EPG (`guides.json`) |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | **Cartoon Network** | `cartoon-network` | `CartoonNetworkLive.br` | Infantil | `https://www.max.com/` | Pendente (sem feed BR público ativo) |
| 2 | **Tooncast** | `tooncast` | `TooncastBrasil.br` | Infantil | `https://www.max.com/` | Pendente (feed US disponível via `Tooncast.us`) |
| 3 | **HBO** | `hbo` | `HBO.br` | Filmes | `https://www.max.com/` | Sim (2 guias) |
| 4 | **HBO Family** | `hbo-family` | `HBOFamily.br` | Filmes | `https://www.max.com/` | Sim (2 guias) |
| 5 | **TNT** | `tnt` | `TNT.us` | Filmes | `https://www.max.com/` | Sim (4 guias) |
| 6 | **Warner Channel** | `warner-channel` | `WarnerChannel.us` | Séries | `https://www.max.com/` | Sim (5 guias) |
| 7 | **Discovery** | `discovery-channel` | `DiscoveryTheater.br` | Documentários | `https://www.max.com/` | Sim (2 guias) |
| 8 | **Animal Planet** | `animal-planet` | `AnimalPlanet.br` | Documentários | `https://www.max.com/` | Sim (2 guias) |
| 9 | **National Geographic** | `national-geographic` | `NationalGeographic.br` | Documentários | `https://www.disneyplus.com/` | Sim (2 guias) |
| 10 | **ESPN** | `espn-brasil` | `ESPN.br` | Esportes / TV por Assinatura | `https://www.espn.com.br/` | Sim (2 guias) |
| 11 | **SporTV** | `sportv` | `SporTV.br` | Esportes / TV por Assinatura | `https://sportv.globo.com/` | Sim (2 guias) |
| 12 | **Telecine** | `telecine-premium` | `TelecinePremium.br` | Filmes | `https://globoplay.globo.com/telecine/` | Sim (2 guias) |
| 13 | **Nickelodeon** | `nickelodeon` | `Nickelodeon.br` | Infantil | `https://www.paramountplus.com/` | Sim (2 guias) |
| 14 | **Cartoonito** | `cartoonito` | `CartoonitoLive.br` | Infantil | `https://www.max.com/` | Pendente |
| 15 | **AXN** | `axn` | `AXN.br` | Séries | `https://br.axn.com/` | Sim (2 guias) |
| 16 | **Sony Channel** | `sony-channel` | `SonyChannel.br` | Entretenimento | `https://br.sonychannel.com/` | Sim (2 guias) |

---

## 5. Limitações Conhecidas e Transparência

1. **Idioma predominante nos canais FAST globais:** A maior oferta de canais FAST abertos sem DRM e com CORS liberado (Amagi, Wurl, CloudFront, Akamai, Ottera, Google DAI) está atualmente em **inglês** e **espanhol**; o catálogo brasileiro aberto/FAST com entrega HTTPS + CORS sem token de sessão ainda é mais restrito em filmes/desenhos.
2. **Georrestrição dinâmica em CDNs FAST:** Alguns provedores FAST (como Amagi/Wurl/Google DAI) aplicam georrestrição ou inserção dinâmica de anúncios (SSAI) por país do cliente final. O player do Vito IPTV já diferencia erros de rede/CORS/indisponibilidade sem contornar bloqueios geográficos.
3. **Canais por assinatura:** Nenhuma das 16 marcas de TV por assinatura possui stream público aberto autorizado sem autenticação/DRM. Elas permanecem visíveis no catálogo com indicação clara de assinatura e acesso ao portal oficial; usuários que possuam playlist particular autorizada continuam podendo importá-la localmente no dispositivo.
4. **EPG:** O `data/epg.br.json` foi ampliado de **48 para 144 mapeamentos** verificados no `iptv-org/epg` (`guides.json`). A ingestão periódica de grade XMLTV ao vivo depende do worker/agendador de atualização fora do escopo estático desta rodada.
