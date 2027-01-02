# VITO IPTV — R09: Relatório de Saúde Audiovisual de Canais (AGENT-02)

**Branch:** `fix/r09-channel-health`  
**Ambiente:** `headless-chromium-1255 (US VM egress)` + `hls.js` local (`http://127.0.0.1:<port>`)  
**Cobertura:** `220 / 220` canais de `data/playback.approved.json` (`219` `direct-hls`, `1` `official-embed`)  
**Integridade:** `data/catalog.metadata.json` e `data/playback.approved.json` preservados intactos; nenhum proxy de mídia ou contorno de DRM/acesso foi utilizado.  
**Janela de execução:** `2027-01-02T01:48:10.289Z` → `2027-01-02T07:19:01.802Z` (`generatedAt: 2027-01-02T07:19:18.204Z`).  
**Execução incremental (`--resume`):** os 90 canais já validados na primeira passada (59 BR + 31 internacionais) foram preservados sem re-teste (`baseline90Mutated = 0`); os 130 canais internacionais restantes foram sondados em lotes retomáveis (`--resume --concurrency 3`) e consolidados na ordem exata de `data/playback.approved.json`.

---

## 1. Critérios de Validação (`direct-hls` e `official-embed`)

- **`verified_playback`:** decodificação real em `<video>` com `videoWidth > 0`, `readyState >= 2`, retenção de parede `>= 15s` após o primeiro frame decodificado, avanço contínuo clamped `>= 11s` e ausência de erro fatal. Métricas lidas **antes** de `hls.destroy()`.
- **`source_available`:** fonte alcançável/decodificação parcial sem atingir o hold/avanço mínimo (ou timeout de 30s), além do canal `official-embed` (`tv-senado`) alcançável via HTTP 200 sem bloqueio de `X-Frame-Options` / `CSP frame-ancestors` (métricas de vídeo cross-origin não legíveis diretamente).
- **`unconfirmed_compat`:** erro de carregamento/compatibilidade no Chromium (ex.: CORS ausente ou bloqueio de fragmento/manifesto no browser) enquanto o `GET` secundário retornou HTTP 200.
- **`unavailable`:** indisponibilidade real (timeout sem decodificação ou HTTP 404/410/5xx).
- **`access_denied`:** HTTP 401/403/451 ou exigência de DRM/KeySystem.
- Timeouts: manifesto `8s`, fragmento `10s`, hard timeout por canal `30s`, concorrência `3`.

---

## 2. Resumo Geral (220 Canais)

| Escopo | Total | `verified_playback` | `source_available` | `unconfirmed_compat` | `unavailable` | `access_denied` | Startup mediano |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Geral** | **220** | **210 (95,5%)** | **5 (2,3%)** | **4 (1,8%)** | **1 (0,5%)** | **0 (0,0%)** | **789 ms** |
| **Brasil (BR)** | 59 | 55 (93,2%) | 3 (5,1%) | 1 (1,7%) | 0 (0,0%) | 0 (0,0%) | 1.897 ms |
| **Internacional** | 161 | 155 (96,3%) | 2 (1,2%) | 3 (1,9%) | 1 (0,6%) | 0 (0,0%) | 682 ms |

### Verificação de Integridade do Artefato (`data/channel.health.r09.json`)

- Total gravado: `220` (`uniqueIds = 220`, ordem idêntica a `data/playback.approved.json`).
- Todos os registros possuem `healthStatus` válido no contrato R09 (`badStatusCount = 0`).
- Todos os `210` registros `verified_playback` satisfazem `videoWidth > 0`, `readyState >= 2`, `durationVerifiedSec >= 11` e `holdWallSec >= 14.9` (`badVerifiedCount = 0`).
- Resoluções observadas nos `210` canais `verified_playback`: `1920x1080` (142), `1280x720` (59), `640x360` (2), `2560x1440` (1), `1024x576` (1), `960x540` (1), `856x480` (1), `854x480` (1), `800x450` (1), `576x432` (1).

---

## 3. Distribuição de Startup (`verified_playback`)

| Escopo | n | Mín. | p25 | Mediana | p75 | p95 | Máx. |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Geral** | 210 | 275 ms | 578 ms | **789 ms** | 1.400 ms | 3.190 ms | 6.710 ms |
| **Brasil (BR)** | 55 | 485 ms | 1.201 ms | **1.897 ms** | 3.002 ms | 4.948 ms | 6.710 ms |
| **Internacional** | 155 | 275 ms | 525 ms | **682 ms** | 954 ms | 1.966 ms | 3.726 ms |

> **Nota de rede:** o egress da VM remota é nos EUA; por isso o startup mediano dos canais brasileiros (`1.897 ms`) é ~2,8× maior que o dos canais internacionais (`682 ms`). Em redes residenciais brasileiras a latência tende a ser menor.

---

## 4. Distribuição por País (19 Países)

| País | Total | `verified_playback` | `source_available` | `unconfirmed_compat` | `unavailable` | `access_denied` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| US | 106 | 101 | 1 | 3 | 1 | 0 |
| BR | 59 | 55 | 3 | 1 | 0 | 0 |
| FR | 11 | 11 | 0 | 0 | 0 | 0 |
| CA | 9 | 9 | 0 | 0 | 0 | 0 |
| DE | 8 | 8 | 0 | 0 | 0 | 0 |
| ES | 7 | 6 | 1 | 0 | 0 | 0 |
| IT | 4 | 4 | 0 | 0 | 0 | 0 |
| MX | 3 | 3 | 0 | 0 | 0 | 0 |
| CH | 2 | 2 | 0 | 0 | 0 | 0 |
| NL | 2 | 2 | 0 | 0 | 0 | 0 |
| PT, JP, QA, AT, KR, TR, CN, AR, AU (1 cada) | 9 | 9 | 0 | 0 | 0 | 0 |

---

## 5. Principais Causas de Falha / Não Verificação (10 Canais)

| Causa (`healthStatus` / `errorCode`) | Qtde | Canais |
| --- | ---: | --- |
| `unconfirmed_compat` / `CORS_BLOCKED` | 4 | `kartoon-channel` (US), `pac-12-insider` (US), `times-brasil` (BR), `bloomberg-tv` (US) |
| `source_available` / `null` (avanço < 11s ou embed cross-origin) | 3 | `canal-fdr` (BR), `vevo-pop` (US), `tv-senado` (BR — `official-embed`) |
| `source_available` / `NETWORK_TIMEOUT` (startup lento ou sem decode em 30s) | 2 | `catve-fm` (BR), `rtve-somos-cine` (ES) |
| `unavailable` / `NETWORK_TIMEOUT` (hard timeout sem decode) | 1 | `abc-news-live-fast` (US) |

### Detalhamento dos 10 Canais Não Verificados

| Canal | País | Modo | Status | Código | HTTP | Startup / Avanço | Detalhe |
| --- | --- | --- | --- | --- | ---: | --- | --- |
| `kartoon-channel` | US | `direct-hls` | `unconfirmed_compat` | `CORS_BLOCKED` | 200 | — | `manifestLoadError` no Chromium; `GET` HTTP 200 sem header `Access-Control-Allow-Origin`. |
| `pac-12-insider` | US | `direct-hls` | `unconfirmed_compat` | `CORS_BLOCKED` | 200 | — | `manifestLoadError` no Chromium; `GET` HTTP 200 sem header `Access-Control-Allow-Origin`. |
| `times-brasil` | BR | `direct-hls` | `unconfirmed_compat` | `CORS_BLOCKED` | 200 | — | `fragLoadError` no Chromium; `GET` HTTP 200 no manifesto retornou `ACAO="*"` (possível restrição/falha CORS em redirect ou segmento). |
| `bloomberg-tv` | US | `direct-hls` | `unconfirmed_compat` | `CORS_BLOCKED` | 200 | — | `manifestLoadError` no Chromium; `GET` HTTP 200 no manifesto retornou `ACAO="*"` (bloqueio no browser/TLS/redirect durante `hls.js`). |
| `canal-fdr` | BR | `direct-hls` | `source_available` | — | 200 | 8.439 ms / 10,90 s | Decodificou `1920x1080` (`readyState=4`, hold `15,59s`), porém com `stalledSamples=9` (0,10s abaixo do limiar de `11s`). |
| `vevo-pop` | US | `direct-hls` | `source_available` | — | 200 | 2.222 ms / 9,28 s | Decodificou `1920x1080` (`readyState=4`, hold `15,29s`), porém com `stalledSamples=11` (abaixo de `11s`). |
| `tv-senado` | BR | `official-embed` | `source_available` | — | 200 | — | Embed oficial (YouTube) alcançável sem `X-Frame-Options` ou `CSP frame-ancestors` restritivo; métricas cross-origin não legíveis diretamente. |
| `catve-fm` | BR | `direct-hls` | `source_available` | `NETWORK_TIMEOUT` | 200 | 18.031 ms / 10,45 s | Decodificou `1280x720` (`readyState=4`, `stalledSamples=0`), mas startup lento (`18s`) fez o hard timeout de `30s` cortar o hold em `10,49s`. |
| `rtve-somos-cine` | ES | `direct-hls` | `source_available` | `NETWORK_TIMEOUT` | 200 | — / 0 s | Manifesto HTTP 200 parseado (`codecs=[avc1.640029, mp4a.40.2]`), sem decodificação de vídeo em `30s` (`readyState=0`). |
| `abc-news-live-fast` | US | `direct-hls` | `unavailable` | `NETWORK_TIMEOUT` | 200 | — / 0 s | `hard_timeout` de `30s` sem parse de manifesto nem decodificação no Chromium. |

### Observações em Canais `verified_playback` com Baixo Avanço Pontual

Apenas 2 dos 210 canais verificados tiveram alerta não bloqueante em `errorDetail` (ambos cumpriram `hold >= 15s` e `durationVerifiedSec >= 11s`):
- `tv-cultura` (BR): `13,23s` em `15,53s` de hold (`5` amostras com baixo avanço).
- `vevo-latino` (US): `11,25s` em `15,63s` de hold (`8` amostras com baixo avanço).

---

## 6. Padrões Notáveis e Recomendações para Integração R09

1. **Bloqueio de CORS domina falhas (`4/10`):** `kartoon-channel` e `pac-12-insider` não enviam `ACAO`; já `times-brasil` e `bloomberg-tv` retornaram `ACAO="*"` no `GET` direto do Node mas dispararam erro CORS/rede no Chromium (`fragLoadError` / `manifestLoadError`) — candidatos prioritários para validação em Android/Media3 nativo (sem CORS) e inspeção de redirecionamentos de CDN.
2. **Nenhuma negação 401/403/451 ou DRM (`access_denied = 0`):** nenhum stream aprovado exigiu autenticação ou bloqueou o egress US por HTTP 403/451 nesta rodada.
3. **Stalls limítrofes em 3 streams (`canal-fdr`, `vevo-pop`, `catve-fm`):** todos decodificaram HD/Full HD com `readyState=4` e ficaram próximos de `11s` de avanço contínuo; mantê-los como `source_available` evita falso positivo e permite revalidação futura ou teste em rede BR.
4. **Suporte `--resume` adicionado ao probe:** `scripts/probe_r09_channel_health.mjs` agora suporta `--resume`, pulando `channelId`s já presentes no JSON de saída, mesclando na ordem de `data/playback.approved.json`, recalculando `summary` e salvando incrementalmente a cada `15` canais.
