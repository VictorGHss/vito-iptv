# VITO IPTV — R07: Estudo de Viabilidade — Suporte ao Protocolo de Addons Stremio

**Data:** 01/01/2027  
**Escopo:** Avaliação arquitetural, técnica e de conformidade para suportar o **Stremio Addon Protocol** no Vito IPTV para provedores legítimos, com custo adicional R$ 0.

---

## 1. Veredito Executivo

**Viável e altamente recomendado para uma rodada dedicada (R08+), com arquitetura modular e política estrita de segurança/conformidade.**

O protocolo de addons do Stremio é uma API HTTP JSON aberta, stateless e leve (`manifest.json`, `/catalog`, `/meta`, `/stream`), que se encaixa naturalmente no modelo já adotado pelo Vito IPTV (`CatalogProvider` separado do `PlayerAdapter`), permitindo integrar **catálogos públicos legítimos** (domínio público, Internet Archive, provedores FAST, canais abertos institucionais, bibliotecas pessoais do próprio usuário como Plex/Jellyfin via addon autorizado) **sem** hospedar mídia e com **custo R$ 0**.

---

## 2. Como Funciona o Protocolo Stremio (Superfície Mínima Útil)

Um addon compatível expõe apenas endpoints `GET` em JSON sobre HTTPS:

1. **`GET /manifest.json`**:
   - Declara `id`, `version`, `name`, `description`, `resources` (`catalog`, `meta`, `stream`), `types` (`tv`, `movie`, `series`, `channel`) e `catalogs`.
2. **`GET /catalog/{type}/{id}[/{extra}].json`**:
   - Retorna lista paginada/filtrável de `metas` (`id`, `type`, `name`, `poster`, `genres`, `description`).
3. **`GET /meta/{type}/{id}.json`** *(opcional para canais lineares)*:
   - Detalhes completos, episódios ou grade de programação.
4. **`GET /stream/{type}/{id}.json`**:
   - Retorna lista de objetos `Stream`. Para o Vito IPTV, **somente** entradas HTTP(S) diretas (`url` apontando para `.m3u8`/HLS ou MP4) ou `externalUrl` (portal oficial) devem ser aceitas.

---

## 3. Arquitetura Modular Proposta (Sem Acoplar ao Core)

```text
packages/core/src/addons/
  ├── addonPort.ts              # Interface neutra CatalogAddonPort (manifest, listCatalog, resolveStreams)
  ├── stremioAddonAdapter.ts    # Implementação Stremio HTTP JSON -> ChannelRecord / PlaybackCandidate
  ├── addonSecurityPolicy.ts    # Validação HTTPS, bloqueio SSRF/P2P/magnet/headers arbitrários
  └── addonStorage.ts           # Armazenamento 100% local no dispositivo (IndexedDB / Preferences)
```

### Integração com os Contratos Existentes
- **Separação estrita de catálogos:** Itens oriundos de addons instalados pelo usuário aparecem em aba/filtro próprio (**"Addons do Usuário"**), exatamente como já ocorre com playlists M3U particulares — **nunca** contaminam `catalog.metadata.json` nem `playback.approved.json`.
- **Reuso total dos players:** Quando um addon retorna `stream.url` (HLS `.m3u8` HTTPS válido), o Vito IPTV delega diretamente ao `HLS.js` (Web) ou `AndroidX Media3` (Android / Android TV), herdando tratamento de erro, troca rápida e navegação por controle remoto (D-pad).
- **Fallback para `externalUrl`:** Quando o addon retorna `externalUrl` (ex.: link para serviço oficial com assinatura), o app exibe o fluxo de abertura externa já existente, sem tentar raspar ou contornar login.

---

## 4. Guardrails Obrigatórios de Segurança e Conformidade

Para garantir uso exclusivamente legítimo e compatível com lojas (Google Play / Android TV) e navegadores:

| Vetor de Risco | Política Obrigatória no `addonSecurityPolicy.ts` |
| --- | --- |
| **P2P / BitTorrent (`infoHash`, `magnet:`)** | **Bloqueado por design.** O adaptador descarta qualquer `Stream` que contenha `infoHash`, `fileIdx` de torrent ou esquemas não-HTTPS (`magnet:`, `acestream:`, `rtmp:`). |
| **Bypass de DRM / Paywall / Headers falsificados** | **Bloqueado por design.** Ignorar `behaviorHints.proxyHeaders` com `Cookie`/`Authorization`/`Referer` spoofados para terceiros; nunca descriptografar ou remover DRM. |
| **SSRF / Rede Interna** | Bloquear URLs de manifesto ou stream apontando para `localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16` e `192.168.0.0/16` (exceto quando o usuário habilitar explicitamente modo "Servidor Local" para seu próprio Jellyfin/Plex). |
| **CORS em navegadores Web** | Na Web, o addon precisa enviar `Access-Control-Allow-Origin: *`. No Android/Android TV (Capacitor/Media3), a restrição de CORS do navegador não bloqueia a leitura JSON/HLS, mas o HTTPS válido continua obrigatório. |
| **Privacidade & Custo R$ 0** | Nenhuma lista de addons do usuário é enviada para servidores do Vito IPTV; tudo persiste localmente no dispositivo e o app não opera proxy de vídeo. |

---

## 5. Casos de Uso Legítimos de Alto Valor (R$ 0)

1. **Domínio Público e Acervos Abertos:** Addons oficiais de filmes clássicos em domínio público (ex.: Internet Archive / Public Domain Movies).
2. **Provedores FAST e TV Aberta Comunitária:** Agregadores de feeds FAST/abertos com metadados ricos (pôster, sinopse, gênero) sem inflar o bundle estático do app.
3. **Bibliotecas Pessoais Autorizadas:** Integração futura com instâncias pessoais do usuário (Jellyfin / Emby / Plex) via addon privado autenticado localmente.
4. **Catálogos Externos Oficiais (Deep Links):** Addons que devolvem `externalUrl` para serviços de assinatura do usuário (Max, Globoplay, Disney+, Paramount+), unificando a descoberta sem violar DRM.

---

## 6. Esforço Estimado e Recomendação de Roadmap

- **Esforço:** Médio-baixo (~1 rodada focada: `packages/core` + tela de gerenciamento de addons respeitando o design system Persona + testes unitários com fixtures mockadas).
- **Pré-requisito:** Manter o contrato `CatalogAddonPort` desacoplado do protocolo Stremio, permitindo no futuro suportar também Xtream Codes (somente credenciais próprias do usuário) ou feeds JSON customizados sem reescrever a UI.
- **Conclusão:** **Aprovado tecnicamente** para implementação modular na próxima rodada (R08), sob as restrições de conformidade acima.
