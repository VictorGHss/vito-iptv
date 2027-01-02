# VITO IPTV — R08: Pesquisa Arquitetural e Decisões Reuse-First (AGENT-01)

**Data:** 02/01/2027  
**Base de referência:** `integration/r07-full-mvp` (`b6fcfc4bcbb3bb4bfcc34b61fc8510aae1bedd9e`)  
**Custo adicional obrigatório:** R$ 0  

---

## 1. Matriz de Avaliação Open Source (Reuse-First)

| Camada | Solução Selecionada | Licença | Manutenção / Compatibilidade | Desempenho & Decisão |
| --- | --- | --- | --- | --- |
| **Player Web (HLS + MP4)** | `hls.js@1.7.5` + `<video>` nativo (MP4/WebM e Safari HLS) | Apache-2.0 | Ativo; MSE Chrome 60+, Android 7+, iOS 15+ (HLS nativo) | Reuso total da R06/R07; adicionado suporte direto a MP4/WebM e `seek` sem passar MP4 pelo HLS.js. |
| **Player Nativo Android / TV Box** | `AndroidX Media3 / ExoPlayer 1.11.2` + override `com.google.guava:guava:33.7.2-android` | Apache-2.0 | Ativo (Google); `minSdk 24`, `targetSdk 36`; mitiga `CVE-2026-10255` | Reuso total da camada nativa; expansão com `CodecSelectionPolicy` e perfil low-RAM até 2.048 MB. |
| **Protocolo de Addons** | Especificação HTTP JSON `Stremio/stremio-addon-sdk` (adaptador cliente leve próprio) | MIT (especificação aberta) | Padrão de mercado para `/manifest.json`, `/catalog`, `/meta`, `/stream` | Não empacotamos o SDK servidor Node.js no browser/APK (evita bloat e polyfills Node); implementamos cliente HTTP JSON stateless com zero dependências extras. |
| **Catálogo, Logos e EPG** | `iptv-org/database` + `iptv-org/api` (`channels.json`, `logos.json`, `streams.json`, `guides.json`) + `iptv-org/epg` | CC0 / metadados abertos | Atualizado continuamente pela comunidade | Reuso do pipeline Python R07; expansão incremental de logos HTTPS, canais validados em 3 etapas e mapeamentos EPG. |
| **Virtualização de Listas** | `@tanstack/react-virtual` | MIT | Ativo; React 18 compatível; compatível com `@vitejs/plugin-legacy` | ~3 KB gzipped; substitui paginação fixa de DOM por janelamento eficiente em grades de 9.872+ itens. |
| **Navegação Espacial / 10-Foot** | `@noriginmedia/norigin-spatial-navigation-react@3.3.0` + `-core@4.2.1` | MIT | Mantido; compatível com WebView antiga e D-pad de TV Box | Inicialização síncrona preservada (hotfix R06) + recuperação explícita de `focusKey` após fechamento do player. |
| **Metadados Cinematográficos** | Respostas `meta` do protocolo Stremio + metadados FAST curados | R$ 0 (sem API paga) | N/A (desacoplado por addon) | Sem dependência de chaves pagas (ex.: TMDB comercial); addons legítimos fornecem pôster, sinopse, ano, classificação e episódios. |
| **Empacotamento Multiplataforma** | Capacitor `8.5.1` + Vite `6.0.7` + `@vitejs/plugin-legacy` + Tailwind CSS `3.4.19` | MIT | Estável; `cssTarget: 'chrome61'` para TV Boxes AOSP antigas | Bundle splitting via `manualChunks` (`vendor-react`, `vendor-hls`, `vendor-spatial`, `vendor-virtual`). |
| **Fontes Oficiais / FAST** | Emissoras abertas BR/internacionais + FAST sem DRM com CORS explícito | Público / Aberto | Validado por sonda em 3 etapas (Master, Variante H.264/AAC, Segmento 512 bytes) | Nunca presumimos autorização de canais pagos nem contornamos DRM/georrestrição. |

---

## 2. Análise Estrutural: Stremio Addon Protocol & FenixFlix

Referências analisadas:
- `https://github.com/Stremio/stremio-addon-sdk`
- `https://stremio-addons.net/addons/fenixflix` (listagem pública v1.3.3, idioma PT-BR)

### Observações Técnicas
1. **Superfície REST JSON do protocolo:**
   - `GET {baseUrl}/manifest.json`: declara `id`, `version`, `name`, `description`, `resources` (strings ou objetos `{ name, types, idPrefixes }`), `types` e `catalogs` (com `extra`: `search`, `genre`, `skip`).
   - `GET {baseUrl}/catalog/{type}/{id}[/{extra}].json`: retorna `{ metas: [...] }` paginável.
   - `GET {baseUrl}/meta/{type}/{id}.json`: retorna `{ meta: { ..., videos: [...] } }` para séries/animes com `season`, `episode`, `title`, `overview`, `released`, `thumbnail`.
   - `GET {baseUrl}/stream/{type}/{id}.json`: retorna `{ streams: [...] }` com `url`, `externalUrl`, `ytId`, `subtitles` e `behaviorHints`.
2. **Compatibilidade estrutural com o padrão FenixFlix (sem presumir autorização):**
   - Addons comunitários como FenixFlix utilizam segmentos de caminho configuráveis na URL antes de `/manifest.json`, catálogos segmentados por tipo (filmes, séries, anime, novelas), streams HTTP diretos (em vez de torrents) e legendas externas.
   - O `StremioAddonAdapter` do Vito IPTV suporta estruturalmente esse formato (preservação do `baseUrl` configurável, `stremio://` -> `https://`, `resources` objeto/string, paginação `skip`, `videos[]` de séries/animes e legendas HTTPS).
   - **Política inviolável:** o Vito IPTV **não** embute o FenixFlix, **não** presume autorização para conteúdo de terceiros e valida todos os testes de integração exclusivamente com **fixtures próprias/sintéticas e fontes autorizadas**. Streams com `infoHash`, `magnet:`, `acestream:`, `rtmp:`, `nzbUrl`, arquivos compactados ou `proxyHeaders` falsificados são rejeitados/ignorados por política de segurança.

---

## 3. Decisões Arquiteturais Entregues aos Demais Agentes

1. **Namespaces de ID canônicos** para evitar colisões entre catálogo integrado, playlists M3U e múltiplos addons instalados (`packages/core/src/contracts.ts`).
2. **Contrato `CatalogAddonPort`** em `packages/platform-ports/src/addon.port.ts`, desacoplado de qualquer addon específico.
3. **Extensão retrocompatível de `PlayerPort` e `VitoMedia3Plugin`** para suportar `addon_stream`, `video/mp4`, `video/webm`, `startPositionMs` e `seek`.
4. **Distinção explícita nos relatórios e na UI** entre total catalogado (metadados), canais verificados para reprodução interna, reprodução em fixture local e homologação física pendente em hardware real.
5. **Custo R$ 0 e zero proxies de mídia:** todo acesso ocorre diretamente do cliente para origens HTTPS públicas com validação anti-SSRF tanto no Web quanto no Android nativo.
