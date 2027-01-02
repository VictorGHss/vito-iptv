# R08 — Compatibilidade e Segurança de Addons (Stremio Addon Protocol)

Este documento descreve o motor modular de addons do Vito IPTV implementado em `packages/core/src/addons/`, sua matriz de cobertura do **Stremio Addon Protocol** (HTTP JSON stateless sobre HTTPS), a política de segurança aplicada e a avaliação estrutural de compatibilidade com addons comunitários configuráveis.

> **Aviso de governança e direitos autorais:** O Vito IPTV **não** inclui addons de terceiros com conteúdo protegido, **não** presume autorização para obras de terceiros e **não** fornece proxies de mídia, contornos de DRM ou mecanismos P2P. A instalação de qualquer endpoint externo exige consentimento explícito do usuário (`userAuthorized: true`).

---

## 1. Matriz de Cobertura do Protocolo

| Recurso / Campo | Status | Implementação | Observações |
| --- | --- | --- | --- |
| Manifesto (`manifest.json`) | Suportado | `fetchManifest`, `parseAddonManifest` | Valida `id`, `version`, `name`, `types`, `resources` e `catalogs`. |
| Esquema `stremio://` | Suportado | `normalizeManifestUrlInput` | Converte `stremio://` → `https://` preservando caminho e query. |
| Prefixos configuráveis (`/{config}/manifest.json`) | Suportado | `normalizeAndValidateManifestUrl` | Preserva segmentos de configuração no `baseUrl` (ex.: `/cfg-ptbr-hd`). |
| `resources` como strings | Suportado | `hasResource` | Ex.: `["catalog", "meta", "stream"]`. |
| `resources` como objetos | Suportado | `hasResource` | Respeita `name`, `types` e `idPrefixes` por recurso. |
| `catalog` (`/catalog/{type}/{id}[/{extra}].json`) | Suportado | `buildCatalogUrl`, `getCatalog` | Suporta `search`, `genre` e `skip` com URL encoding e junção por `&`. |
| Paginação (`hasMore`) | Suportado | `getCatalog` | Usa flag explícita `hasMore` ou heurística `metas.length >= 20`. |
| `meta` (`/meta/{type}/{id}.json`) | Suportado | `buildMetaUrl`, `getMeta` | HTTP 404 ou `{ meta: null }` retorna `null`. |
| Episódios (`videos[]`) | Suportado | `parseVideos` | Ordena por temporada/episódio; infere `season`/`episode` de `tt123:1:1` e `idPrefixes` arbitrários. |
| `stream` (`/stream/{type}/{id}.json`) | Suportado | `buildStreamUrl`, `getStreams` | Retorna candidatos válidos e bloqueados (`blockedReason`) para transparência na UI. |
| Streams HLS (`.m3u8` / `.m3u`) | Suportado | `classifyStremioStream` | `mimeType: 'application/x-mpegURL'`. |
| Streams progressivos (`.mp4`, `.webm`, `.ts`) | Suportado | `classifyStremioStream` | `video/mp4`, `video/webm`, `video/mp2t`. |
| Links externos (`externalUrl`) | Suportado | `classifyStremioStream` | Apenas HTTPS público; convertido para `kind: 'external-link'`. |
| `ytId` | Suportado | `classifyStremioStream` | Sanitizado por regex; convertido para `https://www.youtube-nocookie.com/embed/{id}`. |
| Legendas embutidas (`subtitles[]`) | Suportado | `sanitizeStreamSubtitles` | Mantém apenas URLs HTTPS públicas válidas (limite de 30 por stream). |
| `behaviorHints.bingeGroup` / `notWebReady` | Suportado | `classifyStremioStream` | Preservados de forma sanitizada. |
| `behaviorHints.proxyHeaders` | **Ignorado/Descartado** | `detectProxyHeaders` | Nunca encaminha `Cookie`, `Authorization`, `Referer` ou cabeçalhos customizados; define `ignoredProxyHeaders: true`. |
| `infoHash` / `magnet:` / `acestream:` | **Bloqueado** | `classifyStremioStream` | Sem cliente BitTorrent/P2P embutido. |
| `nzbUrl` / `rarUrls` / `zipUrls` / `7zipUrls` / `tgzUrls` / `tarUrls` | **Bloqueado** | `classifyStremioStream` | Sem descompressão ou Usenet no player. |
| `subtitles` como recurso dedicado | Não implementado (R08) | — | Apenas legendas inline no objeto `stream`. |
| `addon_catalog` | Não implementado (R08) | — | Instalação direta por URL mediante consentimento. |
| `configure` UI | Delegado ao link externo | — | Usuário configura previamente no addon e cola a URL configurada. |

---

## 2. Política de Segurança e Códigos de Erro

| Regra | Comportamento | Código (`AddonErrorCode` / `blockedReason`) | Justificativa |
| --- | --- | --- | --- |
| Consentimento prévio | Bloqueia instalação se `userAuthorized !== true` | `CONSENT_REQUIRED` | Evita conexão silenciosa a hosts externos. |
| Apenas HTTPS | Rejeita `http://`, `rtmp:`, `udp:`, `mms:`, `ftp:` (exceto loopback estrito com `allowDebugLoopback: true` em QA) | `INSECURE_PROTOCOL` | Impede tráfego cleartext em produção. |
| Outros esquemas | Rejeita `rtmps:`, `rtsp:`, `file:`, `javascript:`, `data:`, `blob:` | `UNSUPPORTED_PROTOCOL` | Restringe superfície de execução. |
| Anti-SSRF | Rejeita RFC1918 (`10/8`, `172.16/12`, `192.168/16`), link-local (`169.254/16`), `.local`, `.internal` e loopback | `PRIVATE_HOST_BLOCKED` | Evita acesso à rede local e metadados de nuvem. |
| Credenciais na URL | Rejeita `https://user:pass@host/...` | `INVALID_URL` / `CREDENTIALS_IN_URL_BLOCKED` | Evita vazamento de segredos em logs/armazenamento. |
| Limite de tamanho | Rejeita URLs acima de 2048 caracteres | `INVALID_URL` | Mitiga abuso de memória e parsing. |
| Redirecionamentos | Revalida `response.url` após `fetch` | `INSECURE_PROTOCOL` / `PRIVATE_HOST_BLOCKED` | Defesa adicional contra redirect para HTTP ou IP privado. |
| P2P / Torrent / AceStream | Rejeita `infoHash`, `magnet:` e `acestream:` | `P2P_TORRENT_BLOCKED` / `P2P_STREAM_BLOCKED` | Zero runtime P2P no app; custo e risco reduzidos. |
| Usenet / Arquivos compactados | Rejeita `nzbUrl`, `rarUrls`, `zipUrls`, `7zipUrls`, `tgzUrls`, `tarUrls` e extensões `.zip`/`.rar`/`.7z`/`.tar`/`.tgz`/`.nzb` | `USENET_NZB_BLOCKED` / `ARCHIVE_STREAM_BLOCKED` | Apenas mídia direta reproduzível ou link oficial. |
| Cabeçalhos arbitrários | Descarta `behaviorHints.proxyHeaders` e define `credentials: 'omit'` | `ignoredProxyHeaders: true` | Bloqueia spoofing de `Cookie`, `Authorization` e `Referer`. |
| Timeout / Cancelamento | `AbortController` com padrão de `12000 ms` | `NETWORK_TIMEOUT` / `NETWORK_ERROR` | Evita requisições travadas. |
| CORS / HTTP / Schema | Normaliza `TypeError` de fetch, status não-2xx e JSON inválido | `CORS_BLOCKED` / `HTTP_ERROR` / `INVALID_MANIFEST_SCHEMA` / `INVALID_RESPONSE_SCHEMA` | Diagnóstico claro sem falhas silenciosas. |

---

## 3. Avaliação Estrutural de Compatibilidade — FenixFlix (v1.3.3)

Esta análise avalia **exclusivamente a compatibilidade de protocolo e estrutura**, com base nos atributos públicos da listagem da versão **1.3.3** do addon comunitário **FenixFlix**:

| Característica pública (v1.3.3) | Compatibilidade técnica no motor R08 | Detalhe / Limitação |
| --- | --- | --- |
| Catálogos em PT-BR (`movie`, `series`, `anime`, `novelas`) | **Compatível** | `normalizeAddonKind` mapeia `movie` → `'movie'`, `series`/`novela`/`novelas` → `'series'` e `anime` → `'anime'`. |
| Segmentos de configuração no path do manifesto (`/{config}/manifest.json`) | **Compatível** | `normalizeAndValidateManifestUrl` preserva o path completo como `baseUrl` para todas as chamadas de `catalog`, `meta` e `stream`. |
| Streams HTTP diretos | **Parcial (apenas HTTPS)** | Streams diretos em `https://` públicos (`.m3u8`, `.mp4`, `.webm`, `.ts`) são aceitos. Streams `http://` sem TLS são **bloqueados** (`INSECURE_PROTOCOL`) pela política de segurança obrigatória. |
| Cabeçalhos customizados (`proxyHeaders`) | **Descartados** | Se o endpoint exigir `Cookie`, `Referer` ou `Authorization` customizado via `behaviorHints.proxyHeaders`, os cabeçalhos são ignorados (`ignoredProxyHeaders: true`) e o stream pode falhar na origem por política de segurança. |
| Legendas associadas ao stream | **Compatível (apenas HTTPS)** | `subtitles[]` são preservadas quando servidas por HTTPS público; URLs HTTP ou privadas são descartadas. |
| CORS no navegador (Web) | **Dependente da origem** | Na web, o endpoint precisa enviar cabeçalhos CORS válidos; caso contrário, o adaptador reporta `CORS_BLOCKED`. No runtime nativo Android (Media3), não há restrição CORS do navegador, mas HTTPS e anti-SSRF permanecem obrigatórios. |

### Declaração explícita de não inclusão e uso legítimo

- O Vito IPTV **não** embute, **não** recomenda e **não** pré-configura o FenixFlix ou qualquer addon de terceiros com mídia protegida.
- O Vito IPTV **não** presume autorização para conteúdos de terceiros; cada addon externo exige ação e confirmação explícita do usuário.
- Todos os testes automatizados e demonstrações desta entrega usam **exclusivamente** fixtures sintéticas e legítimas (`SAMPLE_PUBLIC_DOMAIN_ADDON`), incluindo metadados de clássicos em domínio público, as obras sintéticas originais **"Sinais do Sul"** (2 temporadas, 4 episódios) e **"Horizonte Ciano"** (1 temporada, 2 episódios), a amostra técnica HLS pública de QA (`https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8`) e link oficial de acervo aberto (`https://archive.org/details/movies`).

---

## 4. Namespaces de Identidade e Persistência

- `INSTALLED_ADDONS_STORAGE_KEY`: `'vito_iptv_stremio_addons_v1'` (local ao dispositivo).
- IDs canônicos gerados por `makeAddonMediaId` e `makeEpisodeEntityId`:
  - Mídia: `addon:<addonId>:<kind>:<rawId>`
  - Episódio: `addon:<addonId>:episode:<seriesRawId>:s<season>:e<episode>`
  - Fonte de reprodução: `addon:<addonId>:stream:<streamId>`
- O roteador híbrido `createHybridStremioAdapter` atende `SAMPLE_PUBLIC_DOMAIN_ADDON` (`isFixture: true`) localmente em memória e direciona addons externos instalados pelo usuário para `createStremioAddonAdapter`.
