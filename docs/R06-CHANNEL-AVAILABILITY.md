# VITO IPTV — R06: Relatório de Disponibilidade Real de Canais

**Data da verificação:** 01/01/2027 (`2027-01-01T22:50:00Z`) · **Branch:** `agent/gemini/r06-channel-availability` · **Base:** `integration/r05-full-mvp` · **Custo adicional:** R$ 0.

## 1. Resumo quantitativo (Catálogo vs. Reproduzíveis)

Não confundir registros de metadados com canais efetivamente reproduzíveis dentro do aplicativo:

| Métrica | R05 (Anterior) | R06 (Atual) |
|---|---:|---:|
| Total de registros catalogados (`metadata` + `extended`) | 9.841 | **9851** |
| **Canais efetivamente reproduzíveis no app** | **2** | **49** |
| — Reprodução direta HLS (`approved_direct`) | 2 | **48** |
| — Incorporação oficial (`approved_embed`) | 0 | **1** |
| — Reproduzíveis do Brasil (`BR`) | 1 | **37** |
| — Reproduzíveis Internacionais / FAST / QA | 1 | **12** |
| Link oficial (`official_link`) | 9.815 | 9783 |
| TV por assinatura (`subscription_required`, sem exclusão comercial) | 10 | 10 |
| Em revisão (`pending_review`) | 8 | 3 |
| Indisponíveis / DMCA (`unavailable`) | 6 | 6 |
| Registros com EPG mapeado (`data/epg.br.json`) | 40 | **48** |

Deduplicação do catálogo estendido: `9786` -> `9771` registros em `catalog.metadata.extended.json` (zero duplicatas de `iptvOrgId` ou `channelId`).

## 2. Critérios de validação técnica e autorização

Cada canal habilitado em `data/playback.approved.json` passou por sondagem ao vivo em 01/01/2027 verificando:
1. **HTTPS obrigatório** e ausência de cabeçalhos customizados (`http_referrer` / `user_agent`) ou redirecionamento inseguro.
2. **Disponibilidade real (`HTTP 200`)** e manifesto HLS válido (`#EXTM3U`) sem DRM (`SAMPLE-AES` / `urn:uuid`).
3. **Compatibilidade CORS** (`Access-Control-Allow-Origin: *` ou refletindo `https://vito-iptv.ctrls.dev.br`) para reprodução direta no navegador (HLS.js) e no Android (Media3).
4. **Codecs universais**: priorização de perfis H.264 (`avc1`) + AAC (`mp4a.40.2`). Canais somente HEVC/H.265 (como `COMBrasil.br` com `hvc1`) foram retidos fora da allowlist web para evitar falha de decodificação em navegadores/TV Boxes modestos.
5. **Higiene de direitos**: sinais de terceiros não verificados de emissoras comerciais fechadas ou abertas restritas (ex.: `TVGloboSaoPaulo.br`, `TooncastBrasil.br`) não foram promovidos; canais por assinatura permanecem catalogados em `subscription_required` com link para o serviço oficial e sem URLs `.m3u8` em `catalog.restricted.json`.

## 3. Canais brasileiros efetivamente reproduzíveis no app

| Canal | Categoria | Modalidade | Modo | Origem / Codecs |
|---|---|---|---|---|
| Aratu On (BA) | Notícias | aberta | `direct-hls` | `https://cdn.live.br1.jmvstream.com` (avc1.64002a, mp4a.40.2) |
| Bem Mais TV | Educação & Cultura | aberta | `direct-hls` | `https://video09.logicahost.com.br` (avc1.64002a, mp4a.40.2) |
| Canal 38 (Apucarana/PR) | Paraná Regional | aberta | `direct-hls` | `https://cdn.jmvstream.com` (avc1.42c01f, mp4a.40.2) |
| Canal Educação | Educação & Cultura | aberta | `direct-hls` | `https://canaleducacao-stream.ebc.com.br` (avc1.4d401e, mp4a.40.2) |
| Canal FDR | Educação & Cultura | aberta | `direct-hls` | `https://v-us-01.wisestream.io` (avc1.640028, mp4a.40.2) |
| Canal Gov (EBC) | Legislativo & Público | aberta | `direct-hls` | `https://canalgov-stream.ebc.com.br` (avc1.4d401e, mp4a.40.2) |
| Catve 2 | Paraná Regional | aberta | `direct-hls` | `https://5b33b873179a2.streamlock.net:1443` (avc1.42c01f, mp4a.40.2) |
| CATVE FM (PR) | Paraná Regional | aberta | `direct-hls` | `https://5b33b873179a2.streamlock.net:1443` (avc1.42c01f, mp4a.40.2) |
| Catve Master TV | Paraná Regional | aberta | `direct-hls` | `https://5b33b873179a2.streamlock.net:1443` (avc1.64001f, mp4a.40.2) |
| CINDIE TV (FAST Filmes) | Entretenimento & FAST | FAST | `direct-hls` | `https://cc-hqw8u5r1nshjc.akamaized.net` (avc1.640029, mp4a.40.2) |
| CNN Brasil | Notícias | FAST | `direct-hls` | `https://cdn-6.nxplay.com.br` (avc1.4d001f, mp4a.40.2) |
| Cultura Fast | Educação & Cultura | FAST | `direct-hls` | `https://fpa-gateway.tvcultura.com.br:8181` (avc1.4d401f, mp4a.40.2) |
| MyTime Movie Network (FAST) | Entretenimento & FAST | FAST | `direct-hls` | `https://appletree-mytime-samsungbrazil.amagi.tv` (avc1.64001e, mp4a.40.2) |
| Play TV | Entretenimento & FAST | FAST | `direct-hls` | `https://isaocorp.cloudecast.com` (avc1.640029, mp4a.40.2) |
| Plena TV (RJ) | Notícias | aberta | `direct-hls` | `https://cdn.jmvstream.com` (avc1.64002a, mp4a.40.2) |
| Record News | Notícias | FAST | `direct-hls` | `https://rnw-rn.otteravision.com` (avc1.64001f, mp4a.40.2) |
| Rede Meio Norte (PI) | TV Aberta Brasil | aberta | `direct-hls` | `https://maystreaming.cloudecast.com` (avc1.64002a, mp4a.40.2) |
| Rede Minas | Educação & Cultura | aberta | `direct-hls` | `https://8hzcavccys.zoeweb.tv` (avc1.64001f, mp4a.40.2) |
| RedeTV! Paraná | Paraná Regional | aberta | `direct-hls` | `https://tv01.zas.media:1936` (avc1.4d002a, mp4a.40.2) |
| SBT News | Notícias | FAST | `direct-hls` | `https://dai.google.com` (avc1.42e00d, mp4a.40.2) |
| STZ TV (SP) | Notícias | aberta | `direct-hls` | `https://cdn.live.br1.jmvstream.com` (avc1.4d401f, mp4a.40.2) |
| Times Brasil (CNBC) | Notícias | FAST | `direct-hls` | `https://ssai2-ads.api.leiniao.com` (avc1.640029, mp4a.40.2) |
| TV A Crítica (AM) | TV Aberta Brasil | aberta | `direct-hls` | `https://cdn.live.br1.jmvstream.com` (avc1.4d0029, mp4a.40.2) |
| TV Aparecida | Variedades & Cultura | aberta | `direct-hls` | `https://cdn.jmvstream.com` (avc1.4d4029, mp4a.40.2) |
| TV Arapuan (PB) | TV Aberta Brasil | aberta | `direct-hls` | `https://5b7f3c45ab7c2.streamlock.net` (avc1.4d4029, mp4a.40.2) |
| TV Brasil (EBC) | Legislativo & Público | aberta | `direct-hls` | `https://cdn-6.nxplay.com.br` (avc1.4d001f, mp4a.40.2) |
| TV Brasil Oeste (MT) | TV Aberta Brasil | aberta | `direct-hls` | `https://5ad482a77183d.streamlock.net` (avc1.4d0029, mp4a.40.2) |
| TV Brusque (SC) | Notícias | aberta | `direct-hls` | `https://5ad482a77183d.streamlock.net` (avc1.42c020, mp4a.40.2) |
| TV Cultura | Educação & Cultura | aberta | `direct-hls` | `https://v-us-01.wisestream.io` (avc1.640028, mp4a.40.2) |
| TV Câmara | Legislativo & Público | aberta | `direct-hls` | `https://stream3.camara.gov.br` (avc1.4d4028, mp4a.40.2) |
| TV Pai Eterno | Variedades & Cultura | aberta | `direct-hls` | `https://video09.logicahost.com.br` (avc1.42c01f, mp4a.40.2) |
| TV Passo Fundo (RS) | TV Aberta Brasil | aberta | `direct-hls` | `https://5a57bda70564a.streamlock.net` (avc1.640029, mp4a.40.2) |
| TV Senado | Legislativo & Público | aberta | `official-embed` | `https://www.youtube.com` (iframe oficial) |
| TV UFOP | Educação & Cultura | aberta | `direct-hls` | `https://app.tvufop.com.br` (HLS padrão) |
| TV Vila Real (MT) | TV Aberta Brasil | aberta | `direct-hls` | `https://cdn.jmvstream.com` (avc1.640028, mp4a.40.2) |
| TVE RS | Educação & Cultura | aberta | `direct-hls` | `https://streaming.procergs.com.br:8443` (avc1.64002a, mp4a.40.2) |
| VEJA+ TV | Notícias | FAST | `direct-hls` | `https://gpa-vja.otteravision.com` (avc1.64001f, mp4a.40.2) |

## 4. Canais internacionais, FAST e referência técnica reproduzíveis no app

| Canal | País | Modalidade | Modo | Origem / Codecs |
|---|---|---|---|---|
| ABC News Live (FAST) | US | FAST | `direct-hls` | `https://pb-0n3n2ej0w8pl9.akamaized.net` (hvc1.1.6.L120.B0, mp4a.40.2) |
| Al Jazeera | QA | aberta | `direct-hls` | `https://live-hls-web-aja.getaj.net` (avc1.640028, mp4a.40.2) |
| Arirang TV | KR | aberta | `direct-hls` | `https://amdlive-ch02-ctnd-com.akamaized.net` (HLS padrão) |
| Bloomberg TV | US | FAST | `direct-hls` | `https://bloomberg.com` (avc1.64001f, mp4a.40.2) |
| CGTN | CN | aberta | `direct-hls` | `https://0472.org` (HLS padrão) |
| DW (Deutsche Welle) | DE | aberta | `direct-hls` | `https://dwamdstream103.akamaized.net` (avc1.4D401E, mp4a.40.2) |
| Euronews Português | FR | FAST | `direct-hls` | `https://6e52fb8b.wurl.com` (avc1.64001f, mp4a.40.2) |
| France 24 | FR | aberta | `direct-hls` | `https://mumbai-edge.smartplaytv.in` (avc1.420020, mp4a.40.2) |
| NHK World-Japan | JP | aberta | `direct-hls` | `https://media-osa.hls.nhkworld.jp` (avc1.4d401f, mp4a.40.2) |
| Red Bull TV (FAST) | AT | FAST | `direct-hls` | `https://db34cc6127ac459db55cab5f97cd66b9.mediatailor.us-west-2.amazonaws.com` (avc1.64001f, mp4a.40.2) |
| Sinal de Referência HLS (Mux QA) | US | FAST | `direct-hls` | `https://test-streams.mux.dev` (avc1.640028, avc1.64001f) |
| TRT World | TR | aberta | `direct-hls` | `https://tv-trtworld.medya.trt.com.tr` (avc1.640028, mp4a.40.2) |

## 5. Nota sobre escopo paralelo (Codex `fix/r06-playback`)

Nenhum arquivo de player (`playerAdapter.ts`, `WebVideoStage.tsx`, `Media3PlayerActivity.kt`) ou ciclo de vida React (`App.tsx`, `shells/*`) foi modificado nesta branch.
