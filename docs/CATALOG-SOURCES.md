# Fontes Públicas e Abertas de Catálogo (Vito IPTV)

O Vito IPTV opera estritamente sobre transmissões abertas, públicas e autorizadas em **HTTPS**, sem contorno de DRM ou controles de acesso.

## Repositórios Open Source Recomendados para Curadoria

1. **[iptv-org/iptv](https://github.com/iptv-org/iptv)** — Principal índice comunitário de canais de TV abertos publicamente disponíveis no mundo (playlist Brasil: `https://iptv-org.github.io/iptv/countries/br.m3u`).
2. **[iptv-org/database](https://github.com/iptv-org/database)** — Metadados abertos (nomes, categorias, países, logos) para enriquecimento de catálogo sem depender de scrapers proprietários.
3. **[Free-TV/IPTV](https://github.com/Free-TV/IPTV)** — Curadoria mais enxuta e focada em emissoras públicas/abertas oficiais (menor índice de links quebrados).
4. **Streams Públicos de Referência Técnica (QA 24/7):**
   - Mux Public HLS Test Stream (`https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8`).

## Política de Ingestão

- Todo item importado via M3U passa pelo `parseHttpsM3u()` (`packages/core`), que descarta automaticamente qualquer URL fora de `https://` e gera a `allowedOrigins` correspondente para aplicação simultânea na Web e no módulo nativo Android (`StreamSecurityPolicy`).
