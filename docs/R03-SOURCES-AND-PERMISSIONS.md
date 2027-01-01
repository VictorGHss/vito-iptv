# Vito IPTV — R03: Relatório de Fontes, Permissões e Validação Técnica

## Resumo do Catálogo Deduplicado

- **Base consultada (`iptv-org/api`)**: `32400` canais, `18330` streams, `181158` guias EPG e `712` registros na blocklist oficial.
- **Total catalogado e normalizado no Vito IPTV**: **42 canais** (deduplicados por `channelId` / `iptvOrgId`).
- **Reprodução direta autorizada (`authorized_direct`)**: **2**
- **Player / Embed oficial (`official_embed`)**: **1**
- **Apenas site oficial (`official_site_only`)**: **31**
- **Restritos (`restricted`)**: **4**
- **Fontes indisponíveis (`unavailable`)**: **4**
- **Canais com metadados de EPG vinculados (`guides.json`)**: **31**

> **Regra de Governança**: presença em playlist pública ou resposta HTTP 200 **não** comprova autorização de redistribuição. O Vito IPTV não retransmite vídeo por infraestrutura própria e habilita playback apenas para sinais expressamente autorizados ou players/embeds oficiais de primeira parte.

## Sinais Habilitados para Reprodução (Com Evidência)

| Canal | Modo | Origem / Endpoint | Validação Técnica (HTTPS / CORS / Codecs) | Evidência de Autorização |
| :--- | :--- | :--- | :--- | :--- |
| TV Câmara | `authorized_direct` | `https://stream3.camara.gov.br/tv1/manifest.m3u8` | HTTPS=True | HTTP 200 | CORS=* | Codecs=avc1.4d4028, mp4a.40.2 | Serviço público federal de transparência legislativa (Câmara dos Deputados); manifesto HLS HTTPS de 1ª parte publicado abertamente em camara.leg.br/tv (stream3.camara.gov.br) com cabeçalho CORS Access-Control-Allow-Origin: * e sem DRM. |
| Sinal de Referência HLS (Mux QA) | `authorized_direct` | `https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8` | HTTPS=True | HTTP 200 | CORS=* | Codecs=avc1.640028, avc1.64001f, mp4a.40.2, mp4a.40.5 | Stream público oficial disponibilizado pela Mux (test-streams.mux.dev) explicitamente para testes de reprodutores HLS, ABR e validação técnica. |
| TV Senado | `official_embed` | `https://www.youtube.com/embed/rmxbTYoopV8?rel=0` | HTTPS=True | HTTP 200 | CORS=embed-iframe | Codecs=embed-youtube-official | Player oficial incorporado extraído diretamente de www12.senado.leg.br/tv (serviço público federal de transparência legislativa); streams HTTP-only listados no iptv-org foram descartados em favor do embed oficial HTTPS. |

## Catálogo Completo por Status de Acesso

| Canal | ID `iptv-org` | País | Categoria | Status | EPG (`guides.json`) | Site Oficial |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TV Câmara | `TVCamara.br` | BR | Legislativo & Público | `authorized_direct` | Sim (2 guias) | https://www.camara.leg.br/tv |
| Sinal de Referência HLS (Mux QA) | `n/a` | US | Referência Técnica | `authorized_direct` | Não | https://www.mux.com/ |
| TV Senado | `TVSenado.br` | BR | Legislativo & Público | `official_embed` | Sim (2 guias) | https://www12.senado.leg.br/tv |
| RPC TV Curitiba | `RPCTVCuritiba.br` | BR | Paraná (Regional) | `official_site_only` | Sim (1 guias) | https://redeglobo.globo.com/rpc/ |
| RPC TV Maringá | `RPCTVMaringa.br` | BR | Paraná (Regional) | `official_site_only` | Sim (1 guias) | https://redeglobo.globo.com/rpc/ |
| RPC TV Foz do Iguaçu | `RPCTVFozdoIguacu.br` | BR | Paraná (Regional) | `official_site_only` | Sim (1 guias) | https://redeglobo.globo.com/rpc/ |
| Band Curitiba | `BandCuritiba.br` | BR | Paraná (Regional) | `official_site_only` | Sim (1 guias) | https://www.band.uol.com.br/ |
| Rede Massa (SBT PR) | `RedeMassa.br` | BR | Paraná (Regional) | `official_site_only` | Sim (1 guias) | https://redemassa.com.br/ |
| RedeTV! Paraná | `RedeTVParana.br` | BR | Paraná (Regional) | `official_site_only` | Não | https://www.redetvparana.com.br/ |
| Catve 2 | `Catve2.br` | BR | Paraná (Regional) | `official_site_only` | Não | https://catve.com/ |
| Catve Master TV | `CatveMasterTV.br` | BR | Paraná (Regional) | `official_site_only` | Não | https://catve.com/ |
| TV Brasil (EBC) | `TVBrasil.br` | BR | Cultura & Educação | `official_site_only` | Sim (3 guias) | https://tvbrasil.ebc.com.br/webtv |
| TV Cultura | `TVCultura.br` | BR | Cultura & Educação | `official_site_only` | Não | https://cultura.uol.com.br/aovivo/ |
| Cultura Fast | `CulturaFast.br` | BR | Variedades & FAST | `official_site_only` | Não | https://cultura.uol.com.br/ |
| Rede Minas | `RedeMinas.br` | BR | Cultura & Educação | `official_site_only` | Sim (1 guias) | https://redeminas.tv/ |
| TVE RS | `TVERS.br` | BR | Cultura & Educação | `official_site_only` | Sim (1 guias) | https://www.tve.com.br/ |
| Canal Futura | `CanalFutura.br` | BR | Cultura & Educação | `official_site_only` | Sim (2 guias) | https://www.futura.org.br/ |
| SBT Nacional | `SBTNacional.br` | BR | Abertas & Regionais | `official_site_only` | Sim (1 guias) | https://www.sbt.com.br/ao-vivo |
| SBT News | `SBTNews.br` | BR | Notícias | `official_site_only` | Não | https://sbtnews.sbt.com.br/ |
| SBT Kids (FAST) | `SBTKids.br` | BR | Variedades & FAST | `official_site_only` | Não | https://mais.sbt.com.br/ |
| Record | `Record.br` | BR | Abertas & Regionais | `official_site_only` | Sim (3 guias) | https://www.playplus.com/ |
| Record News | `RecordNews.br` | BR | Notícias | `official_site_only` | Sim (7 guias) | https://noticias.r7.com/record-news/ |
| CNN Brasil | `CNNBrasil.br` | BR | Notícias | `official_site_only` | Sim (1 guias) | https://www.cnnbrasil.com.br/ao-vivo/ |
| Jovem Pan News | `JovemPanNews.br` | BR | Notícias | `official_site_only` | Sim (2 guias) | https://jovempan.com.br/ |
| DW (Deutsche Welle) | `DW.de` | DE | Internacional & FAST | `official_site_only` | Sim (52 guias) | https://www.dw.com/en/live-tv/channel-english |
| France 24 | `France24.fr` | FR | Internacional & FAST | `official_site_only` | Sim (118 guias) | https://www.france24.com/en/live |
| NHK World-Japan | `NHKWorldJapan.jp` | JP | Internacional & FAST | `official_site_only` | Sim (54 guias) | https://www3.nhk.or.jp/nhkworld/en/live/ |
| Al Jazeera | `AlJazeera.qa` | QA | Internacional & FAST | `official_site_only` | Sim (91 guias) | https://www.aljazeera.com/live |
| Euronews Português | `EuronewsPortuguese.fr` | FR | Internacional & FAST | `official_site_only` | Sim (11 guias) | https://pt.euronews.com/live |
| Euronews English | `EuronewsEnglish.fr` | FR | Internacional & FAST | `official_site_only` | Sim (59 guias) | https://www.euronews.com/live |
| Bloomberg TV | `BloombergTV.us` | US | Internacional & FAST | `official_site_only` | Sim (73 guias) | https://www.bloomberg.com/live/us/btv |
| Red Bull TV (FAST) | `RedBullTV.at` | AT | Esportes | `official_site_only` | Sim (12 guias) | https://www.redbull.com/int-en/live-events |
| ABC News Live (FAST) | `ABCNewsLive.us` | US | Internacional & FAST | `official_site_only` | Sim (7 guias) | https://abcnews.go.com/Live |
| RTP África | `RTPAfrica.pt` | PT | Internacional & FAST | `official_site_only` | Sim (5 guias) | https://www.rtp.pt/play/direto/rtpafrica |
| CazéTV | `CazeTV.br` | BR | Esportes | `restricted` | Não | https://www.livemode.com/cazetv |
| Sky News UK | `SkyNews.uk` | GB | Internacional & FAST | `restricted` | Sim (33 guias) | https://news.sky.com/ |
| GloboNews | `GloboNews.br` | BR | Notícias | `restricted` | Sim (2 guias) | https://globoplay.globo.com/globonews/ |
| BandSports | `BandSports.br` | BR | Esportes | `restricted` | Sim (2 guias) | https://bandsports.band.uol.com.br/ |
| TV Justiça (STF) | `TVJustica.br` | BR | Legislativo & Público | `unavailable` | Sim (2 guias) | https://tvjustica.jus.br/ |
| TV Câmara 2 | `TVCamara2.br` | BR | Legislativo & Público | `unavailable` | Não | https://www.camara.leg.br/tv |
| Aula Paraná | `AulaParana.br` | BR | Paraná (Regional) | `unavailable` | Não | https://www.educacao.pr.gov.br/ |
| NASA TV (Legado → NASA+) | `NASATV.us` | US | Ciência & Cultura | `unavailable` | Sim (1 guias) | https://plus.nasa.gov/ |
