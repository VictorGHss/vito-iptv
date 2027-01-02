# VITO IPTV — R09: Relatório do Catálogo Brasil First (`feat/r09-brasil-catalog`)

**Branch:** `feat/r09-brasil-catalog` (base `f05932b`)  
**Artefato principal:** [`data/catalog.brasil.r09.json`](../data/catalog.brasil.r09.json) (`schemaVersion: "3.0.0"`, `version: "2027.01.02-r09-brasil-catalog"`)  
**Custo adicional:** R$ 0.  
**Política de segurança/direitos:** somente sinais HTTPS públicos, sem DRM, sem proxies de mídia, sem tokens JWT/assinados efêmeros, sem cabeçalhos HTTP arbitrários e zero TV paga/pirataria.

---

## 1. Fontes Autorizadas Avaliadas

A coleta e higienização foi executada por [`scripts/expand_r09_brasil_catalog.py`](../scripts/expand_r09_brasil_catalog.py) (`--prepare`), avaliando exclusivamente bases públicas/oficiais:

| Fonte | Escopo avaliado | Observações |
| --- | --- | --- |
| `iptv-org` API oficial (`channels.json`, `streams.json`, `feeds.json`, `logos.json`, `guides.json`, `blocklist.json`) | 833 canais `BR` (801 ativos não-NSFW) + feeds marcados com idioma `por` | Aplicada `blocklist.json` oficial (DMCA/copyright), bloqueio de hosts redirecionadores (`jmp2.uk`), cabeçalhos customizados e streams HTTP cleartext. |
| `joaoguidugli/FTA-IPTV-Brasil` (`channels.csv`) | 109 linhas de emissoras abertas/regionais brasileiras | Deduplicação por URL e nome normalizado; filtros anti-TV paga, HTTPS e tokens efêmeros. |
| Curadoria oficial existente (`data/catalog.metadata.json`, `data/playback.approved.json`) | 104 registros `BR`/`PT`/`por` existentes (64 com URL candidata ativa) | Lidos apenas em modo read-only para reconciliação; `data/catalog.metadata.json` e `data/playback.approved.json` não foram alterados. |
| Sinais oficiais extras em `EXTRA_OFFICIAL_CANDIDATES` | Emissoras públicas/legislativas/educativas e backups oficiais (EBC, TV Cultura UOL, Câmara, Senado, ALMG, ALBA, ALECE, ALMT, Câmara SP, Canal Saúde, Rede Vida, TV Evangelizar, ALL Sports TV) | Incluindo embeds oficiais do YouTube verificados via oEmbed. |
| Seed de saúde (`fix-r09-channel-health/data/channel.health.r09.json`, commit `07d7ad5`, somente leitura) | 220 veredictos (59 `BR` + 161 internacionais) | Reaproveitados **62 veredictos** (59 `BR` + 3 `PT`/`FR` em português) sem re-probe de vídeo. |

Total preparado para avaliação de reprodução: **154 candidatos BR/PT-BR** (64 existentes + 90 novos descobertos; 152 `direct-hls` + 2 `official-embed`).  
Total excluído preventivamente por política antes do teste de rede: **345 registros** em `rejectedOrUnavailable` (`mode: "policy-excluded"`).

---

## 2. Metodologia de Validação

Executada via [`scripts/validate_r09_brasil_playback.mjs`](../scripts/validate_r09_brasil_playback.mjs) com a nova opção `--seed-health`:

```bash
node scripts/validate_r09_brasil_playback.mjs \
  --input /tmp/r09_brasil_candidates.json \
  --seed-health /home/antigravity/worktrees/fix-r09-channel-health/data/channel.health.r09.json \
  --output /tmp/r09_brasil_validation_seeded_results.json
```

1. **Reaproveitamento sem re-probe (`62/154`):** os 59 canais `BR` (55 `verified_playback`, 3 `source_available`, 1 `unconfirmed_compat`) e os 3 canais lusófonos já presentes em `channel.health.r09.json` (`fuel-tv`, `euronews-pt`, `trace-brazuca`, todos `verified_playback`) foram reaproveitados diretamente com suas métricas e timestamps originais.
   - Nota: para `tv-senado`, manteve-se o veredicto `source_available` do seed (embed cross-origin cuja URL avaliada no seed difere da candidata mais recente), evitando inflar artificialmente a contagem de `verified_playback`.
2. **Validação real de novos/não-semeados (`92/154`):**
   - **Logos HTTPS (`no-referrer`):** 117/123 URLs únicas responderam HTTP 200 como imagem (92 dos 96 canais aprovados possuem logo verificado).
   - **Pré-probe HLS (`timeout=7s`):** 45/91 manifestos `#EXTM3U` não-semeados responderam saudáveis (sem DRM/403/404/timeout).
   - **Playwright Chromium 1255 + `hls.js` (`concurrency=2`):** cada um dos 45 streams vivos foi mantido por ~15,5s (`HOLD_DURATION_MS = 15500`), exigindo `!fatalError && videoWidth > 0 && readyState >= 2 && durationVerifiedSec >= 11.0`. As propriedades `videoWidth`, `videoHeight`, `readyState` e `currentTime` foram capturadas **antes** de `hls.destroy()`.
   - **Embed oficial YouTube (`1`):** `tv-brasil-youtube-embed` (oEmbed HTTP 200 + iframe sem erro; deduplicado como backup de `tv-brasil`).
3. **Ambiente:** VM Linux remota com egresso de rede dos EUA (`US-VM`). Emissoras brasileiras com geo-bloqueio ou bloqueio de CORS podem aparecer como `access_denied` ou `unavailable` neste ambiente.

---

## 3. Resultados Consolidados

| Métrica | Quantidade |
| --- | ---: |
| Candidatos avaliados (`totalTested`) | 154 |
| Veredictos reaproveitados do seed (`channel.health.r09.json`) | 62 (59 BR + 3 PT/FR) |
| Candidatos efetivamente testados nesta rodada | 92 (91 HLS + 1 YouTube embed) |
| **Total aprovado único (`verified_playback`)** | **96** |
| — Aprovados `BR` totais (55 reaproveitados + **22 novos**) | **77** |
| — Aprovados lusófonos não-`BR` (`PT`/`MZ`/`AO`/`FR`/`US`/`CH`/`CV`/`UK`: 3 reaproveitados + **16 novos**) | **19** |
| **Total de novos canais verificados (`newChannelsVerified`)** | **38** |
| Canais aprovados com logo HTTPS HTTP 200 | 92 / 96 |
| Backups verificados e deduplicados (não contados à parte) | 3 (`tv-brasil-ebc-oficial`, `tv-brasil-youtube-embed`, `tv-cultura-uol-backup`) |
| `startupMs` mediano (todos 96 / novos 38) | 1.645 ms / 1.512 ms |
| Rejeitados após teste (`rejectedTestedFailed`) | 55 |
| Excluídos por política (`policyExcludedCount`) | 345 |

### Distribuição por Categoria Padronizada (PT-BR)

| Categoria | Existentes BR | Novos BR | Total BR | Existentes PT/Intl | Novos PT/Intl | Total Geral |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Documentários | 1 | 0 | 1 | 0 | 0 | 1 |
| Educação & Cultura | 8 | 1 | 9 | 0 | 1 | 10 |
| Entretenimento | 7 | 5 | 12 | 0 | 6 | 18 |
| Esportes | 0 | 0 | 0 | 1 | 1 | 2 |
| Filmes & Séries FAST | 2 | 1 | 3 | 0 | 1 | 4 |
| Infantil | 0 | 0 | 0 | 0 | 2 | 2 |
| Legislativo & Público | 4 | 0 | 4 | 0 | 1 | 5 |
| Música | 2 | 0 | 2 | 1 | 4 | 7 |
| Notícias | 10 | 1 | 11 | 1 | 0 | 12 |
| Regional Brasil | 16 | 6 | 22 | 0 | 0 | 22 |
| TV Aberta Brasil | 5 | 8 | 13 | 0 | 0 | 13 |
| **Total** | **55** | **22** | **77** | **3** | **16** | **96** |

### Distribuição por País (`approved`)

`BR`: 77 · `PT`: 6 · `MZ`: 4 · `AO`: 2 · `FR`: 2 · `US`: 2 · `CH`: 1 · `CV`: 1 · `UK`: 1.

---

## 4. Novos Canais Verificados (`38`)

### Brasil (`22` novos canais `verified_playback`)

- **TV Aberta Brasil (8):** Boas Novas (`1920x1080`, 16.01s), COM Brasil (`1920x1080`, 15.98s), ConecTV Brasil (`1280x720`, 15.96s), EUTV (`1280x720`, 16s), Rede TV! Mais (`1280x720`, 16.01s), SBT Interior (`1280x720`, 16s), TVNBN (`1920x1080`, 16.01s), TVitape (`1920x1080`, 16s).
- **Regional Brasil (6):** Conexao TV (`1280x720`, 16.01s), SIC TV (`1920x1080`, 16s), TV Difusao (`1920x1080`, 16s), TV Marajoara (`1920x1080`, 16s), TV Metropole (`1280x720`, 16.01s), TV Sao Raimundo (`1440x1080`, 16s).
- **Entretenimento (5):** Conecta Mais TV (`1920x1080`, 16s), ElyTV (`1280x720`, 16.01s), NTV (`640x360`, 16s), TV Curuca (`1920x1080`, 16s), UMA TV (`720x1280` vertical, 16s).
- **Educação & Cultura (1):** ISTV (`1920x1080`, 15.96s).
- **Filmes & Séries FAST (1):** +MaisUm (`1280x720`, 16s).
- **Notícias (1):** TCM 10 HD (`1280x720`, 16s).

### Lusófonos / FAST em Português (`16` novos canais `verified_playback`)

- **Entretenimento (6):** Porto Canal (`PT`, `1280x720`), RTP Mundo (`PT`, `960x540`), TV Zimbo (`AO`, `1920x1080`), TVM (`MZ`, `1920x1080`), TVM Internacional (`MZ`, `1920x1080`, `rs=2`, 14.81s), wedotv Amor (`CH`, FAST, `1920x1080`).
- **Música (4):** Muzangala TV (`AO`, `1920x1080`), ON FM (`PT`, `1280x720`), Radio Sines (`PT`, `1920x1080`), TV Cidade (`CV`, `1092x614`).
- **Infantil (2):** BabyFirst (`US`, FAST, `1920x1080`), Reino Infantil (`MZ`, `1920x1080`).
- **Educação & Cultura (1):** Televisao Academica (`MZ`, `1280x720`).
- **Esportes (1):** FIFA+ (`UK`, FAST em português, `1280x720`).
- **Filmes & Séries FAST (1):** Z Nation (`US`, FilmRise FAST, `1280x720`).
- **Legislativo & Público (1):** ARTV (`PT`, Assembleia da República, `1280x720`).

### Backups Oficiais Verificados (Deduplicados)

Mantidos fora da contagem de `approved` porque os canais principais já estão `verified_playback` no seed:
- `tv-brasil-ebc-oficial` (`1280x720`, `rs=4`, `16.01s`, `startupMs=2767ms`) — backup oficial EBC para `tv-brasil`.
- `tv-brasil-youtube-embed` (oEmbed HTTP 200 + iframe sem erro) — backup embed YouTube para `tv-brasil`.
- `tv-cultura-uol-backup` (`960x540`, `rs=4`, `16s`, `startupMs=1518ms`) — backup oficial UOL para `tv-cultura`.

---

## 5. Auditoria de Exclusões e Falhas (`400`)

### Exclusões Preventivas de Política (`345`)

| Motivo | Quantidade |
| --- | ---: |
| Marcas comerciais de TV paga / canais fechados (`paytv_brand`) | 193 |
| Redirecionadores `jmp2.uk` (JWT efêmero) | 83 |
| Apenas HTTP cleartext (sem HTTPS) | 24 |
| Host ou token suspeito (`token=`, `jwt=`, `playplus`, relay restrito, etc.) | 22 |
| Exigência de cabeçalhos HTTP customizados (`referrer`/`user_agent`) | 16 |
| Blocklist oficial `iptv-org` (DMCA/copyright) | 3 |
| Loops de filmes/séries não oficiais (`srvif.com`) | 2 |
| Feed HTTPS disponível fora do idioma português | 2 |

### Reprovados / Não Confirmados em Teste Real (`55`)

- `unavailable` (44): principalmente HTTP 404/400/500/503/504 ou timeout/DNS em emissoras regionais e legislativas brasileiras (`tv-camara-2`, `tv-almg`, `tv-alba`, `tv-assembleia-ce`, `tv-assembleia-mt`, `tv-camara-sp`, `canal-saude`, `all-sports-tv-br`, `sesc-tv`, `show-do-milhao`, afiliadas `cnt-*`, `canal-do-boi`, `canal-rural`, `tv-mackenzie`, etc.).
- `access_denied` (6): HTTP 403 (`blitstv`, `tv-cidade-verde-piaui`) ou bloqueio CORS no navegador (`canal-uol`, `ebs-be`, `ebs-be-2`, `trace-urban-fr`).
- `source_available` (3, reaproveitados do seed): `canal-fdr`, `catve-fm` e `tv-senado`.
- `unconfirmed_compat` (2): `times-brasil` (reaproveitado do seed) e `l-ke` (`manifestIncompatibleCodecsError` — stream H.265/HEVC).

---

## 6. Preferência Persistente Brasil/Português (`vito_iptv_region_pref_v1`)

Implementação em [`packages/core/src/preferences.ts`](../packages/core/src/preferences.ts) coberta por [`packages/core/test/r09BrasilCatalog.test.ts`](../packages/core/test/r09BrasilCatalog.test.ts):

- **Chave `localStorage`:** `vito_iptv_region_pref_v1` (`REGION_PREFERENCE_STORAGE_KEY`), com fallback seguro para `globalThis.localStorage` e captura de exceções (SSR/modo privado/quota).
- **Padrão (`DEFAULT_REGION_PREFERENCE`):** `{ scope: 'br_pt', preferBrazil: true, preferPortuguese: true }`.
- **Resiliência:** valores corrompidos (`{broken`, `null`, `[]`, strings/números) ou `scope`/booleanos inválidos retornam de forma segura aos defaults por campo.
- **Detecção (`isBrazilOrPortugueseItem`):** normaliza diacríticos e reconhece códigos de país (`BR`, `BRA`, `BRASIL`, `BRAZIL`, `PT`, `PRT`, `PORTUGAL`), aliases de idioma (`por`, `pt`, `pt-br`, `pt_br`, `pt-pt`, `português`), categorias brasileiras (`TV Aberta Brasil`, `Regional Brasil`, `Paraná Regional`) e regiões/subtítulos com UF (`BR • PR • Curitiba`) sem falsos positivos em canais internacionais.
- **Escopos (`filterItemsByRegionScope`):**
  - `br_pt`: mantém itens BR/PT **e sempre mantém `user_playlist`** visível.
  - `international`: apenas itens não-BR/PT (exclui `user_playlist`).
  - `all`: todos os itens.
- **Ordenação (`sortItemsBrazilAndHealthFirst`):** imutável; prioriza estritamente o rank de reprodutibilidade (`verified_playback` [7] > `approved_embed` [6] > `user_playlist` [5] > `source_available` [4] > `unconfirmed_compat` [3] > `access_denied` / `official_link` / `subscription_required` / `pending_review` [1] > `unavailable` [0]) e desempata por pontuação regional (`+2` Brasil se `preferBrazil`, `+1` português/BR se `preferPortuguese`).

---

## 7. Verificação Automatizada

| Comando | Resultado |
| --- | --- |
| `npm --prefix /home/antigravity/worktrees/feat-r09-brasil-catalog/apps/web test` | **8/8 arquivos passaram (53/53 testes)**, incluindo 10/10 em `r09BrasilCatalog.test.ts` |
| `tsc -p tsconfig.json --noEmit` (em `apps/web`) | **0 erros** (exit code `0`) |
