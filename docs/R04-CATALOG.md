# R04 — expansão do catálogo e playlists particulares

## Auditoria do pipeline R03

O pipeline `scripts/build-catalog-from-iptv-org.py` iterava somente a lista `CURATED_SPECS`; ela tinha 55 entradas embora o snapshot anotasse 833 canais brasileiros. A política de reprodução era intencional: apenas dois registros tinham provas em `playback.approved.json`. O pipeline também não fazia ingestão geral de metadados, logos ou EPG além dos canais curados. R04 mantém a allowlist e acrescenta metadados sem transformar listagem pública em permissão de playback.

## Importação de metadados

`data/catalog.metadata.json` mantém os 55 registros curados; `apps/web/public/data/catalog.metadata.extended.json` contém a expansão carregada como arquivo estático depois do shell. A visão combinada tem 9.841 registros. 9.786 foram acrescentados a partir de `iptv-org/database` (snapshot `channels.csv` SHA-256 `345389427e28ec43c58ff73ba2bdaa4c37781a7d75238c4eaef2ca5015bdd1d6`); 9.822 registros eram elegíveis na seleção. A seleção cobre BR e 20 países de referência, ignora registros NSFW/encerrados e registros sem categoria suportada. Canais comerciais não são filtrados. Todos os registros novos usam `official_link` como estado conservador, sem stream URL; os 55 curados preservam estados anteriores. A expansão adicionou categorias de TV aberta, notícias, esportes, filmes, séries, documentários, infantil e entretenimento. Dados de logo e EPG permanecem ausentes quando a fonte atual não os fornece para aquele registro.

Para reproduzir após o gerador curado, obtenha `channels.csv` de iptv-org/database e execute `python3 scripts/import-iptv-org-database.py /caminho/channels.csv`. O script não busca dados sozinho nem altera `playback.approved.json`.

## Playlists privadas

O parser rejeita HTTP/URLs com credenciais, limita entradas, identifica duplicatas e classifica todas como `pending_review`. `importPrivatePlaylist`, `savePrivatePlaylist` e `readPrivatePlaylists` armazenam somente playlists particulares no LocalStorage. Elas aparecem no catálogo da sessão, mas não passam para a allowlist nem recebem URL de reprodução. Usuário é responsável por fornecer playlist autorizada. Sem servidor e sem telemetria.

## Integridade e limitações

Catálogo padrão e playlist privada usam origens de dados distintas; nenhuma URL de stream foi importada do iptv-org. Falha de rede e restrição de acesso não foram inferidas a partir de metadata. O player e a camada Android não foram modificados. A expansão aumenta o bundle da aplicação; build R04 deve ser acompanhado antes de adoção em hardware de baixa memória. Compatibilidade visual/TV, logos licenciados e cobertura EPG não foram revalidados nesta tarefa.

## Verificações executadas

- `npm ci` em `apps/web`: concluído.
- `npm test`: 3 arquivos, 9 testes aprovados.
- `npm run build`: aprovado; catálogo estendido é JSON estático compacto de 4,9 MB em `apps/web/public/data`, carregado em runtime e não integrado ao chunk inicial. Chunk principal moderno 904,67 KB / 275,95 KB gzip; legado 973,09 KB / 284,56 KB gzip. Ambos ainda geram alerta Vite >500 KB.
- `npm audit --omit=dev --audit-level=high`: 0 vulnerabilidades de produção.
- `npm audit --audit-level=high`: reprovado em dependências de desenvolvimento já fixadas no R03 (Vitest 2.x e dependências Vite/esbuild/tinypool; 6 achados, 3 moderados e 3 críticos). `npm audit fix` não os resolveu sem atualização major.
- `npm run lint`/Playwright/browser visual não foram executados: não há script ESLint nem setup Playwright nesta baseline.
