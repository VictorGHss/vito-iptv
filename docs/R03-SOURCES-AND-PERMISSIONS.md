# Vito IPTV — R03: Relatório de Fontes, Permissões e Contrato de Catálogo

## 1. Snapshot Canônico (`iptv-org/api`) e Contagens Separadas

- **Snapshot `channels.json`**: `32400` canais mundiais | **`833` BR** | **`801` BR ativos não-NSFW** (SHA-256: `2e4c0be4f0b4a7eb0fbbbcf77926ede61fffb6060d5668343fb86f496f476455`).
- **Catálogo curado e deduplicado (`data/catalog.metadata.json`)**: **55 canais**.

| Estado | Quantidade | Comportamento no Vito IPTV |
| :--- | ---: | :--- |
| `approved_direct` | **2** | Reprodução direta via HLS.js / HLS nativo / AndroidX Media3 |
| `approved_embed` | **0** | Player/embed oficial incorporado (nenhum ativo nesta revisão após teste de `X-Frame-Options`) |
| `official_link` | **29** | Metadados + EPG + botão para assistir no portal oficial |
| `subscription_required` | **10** | Canais por assinatura (GloboNews, SporTV, Premiere, Combate, GNT, Multishow, Gloob, BandSports, ESPN) visíveis no catálogo com link para o serviço oficial, sem prometer acesso grátis nem expor streams pagos |
| `pending_review` | **8** | Emissoras públicas/regionais (TV Senado, TV Brasil, Canal Gov, Canal Educação, Canal Saúde, TV Assembleia PR, TV Paraná Turismo, TV Cultura) aguardando validação formal de embed/autorização |
| `unavailable` | **6** | Fontes na `blocklist.json` (DMCA) ou sem sinal HTTPS funcional |
| **Com metadados EPG (`epg.br.json`)** | **40** | Guias indexados via `iptv-org/guides.json` + compatibilidade futura `BrazilTVEPG` |

## 2. Sinais Habilitados em `data/playback.approved.json`

| Canal | Modo | Endpoint Validado | Validação Técnica Real | Evidência / Termos |
| :--- | :--- | :--- | :--- | :--- |
| `tv-camara` | `direct-hls` | `https://stream3.camara.gov.br/tv1/manifest.m3u8` | HTTPS=True | HTTP 200 | CORS=* | Codecs=avc1.4d4028, mp4a.40.2 | Serviço público federal (Câmara dos Deputados); endpoint HLS de 1ª parte publicado em camara.leg.br/tv com CORS=*. Nota técnica: https://www.camara.leg.br/tv/aovivo/embed retornou X-Frame-Options: SAMEORIGIN na inspeção de 01/01/2027, inviabilizando iframe cross-origin. (CC BY 4.0 (conteúdo legislativo) — https://www.camara.leg.br/tv/termos-de-uso) |
| `mux-qa-reference` | `direct-hls` | `https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8` | HTTPS=True | HTTP 200 | CORS=* | Codecs=avc1.640028, avc1.64001f, mp4a.40.2, mp4a.40.5 | Stream público oficial da Mux (Big Buck Bunny / CC-BY) disponibilizado para testes de players HLS; homologado no preview vito-iptv.ctrls.dev.br em modo desktop e TV. (CC-BY / Public Test Stream (Mux)) |

## 3. Nota Técnica sobre Embed da TV Câmara

- Em 01/01/2027, o endpoint `https://www.camara.leg.br/tv/aovivo/embed` respondeu `HTTP 200`, porém com cabeçalho **`X-Frame-Options: SAMEORIGIN`**, o que faz navegadores bloquearem a incorporação em `<iframe>` cross-origin a partir de `https://vito-iptv.ctrls.dev.br`.
- Por essa razão, a TV Câmara foi mantida em `approved_direct` utilizando o manifesto HLS oficial de primeira parte `https://stream3.camara.gov.br/tv1/manifest.m3u8` (publicado no próprio portal `camara.leg.br/tv`, com `Access-Control-Allow-Origin: *`, `1920x1080`, `avc1.4d4028,mp4a.40.2`), preservando atribuição e link para os termos CC BY 4.0.
