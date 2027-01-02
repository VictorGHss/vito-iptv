# R09 · Auditoria independente de Safari e iOS PWA

Base `main` v0.8.0 em `c010ee08a2d872d7fa73bc1c18d5b8dc13e8cecc`. A auditoria usa playlists sintéticas e o fixture HLS do projeto. A mediana de 2509 ms, o resultado 24/24 e a ocorrência de `AbortError` em iPhone são dados informados pelo Antigravity.

## Player web

- **Montagem e ativação.** `handleSelectChannel` chama `PlayerPort.play` no toque. Sem elemento anexado, o adaptador enfileira o stream e o inicia quando o efeito de `WebVideoStage` anexa o vídeo. Com HLS.js, a chamada a `video.play()` ocorre em `MANIFEST_PARSED`. Ambos os caminhos podem executar fora do gesto original. `playsInline` habilita reprodução inline e `autoPlay` solicita início automático. Safari pode exigir novo gesto para mídia com áudio. Se o iPhone exigir gesto, oferecer um botão **Reproduzir** que chame `resume()` diretamente no clique, inclusive em canais ao vivo, e limpar o aviso quando chegar `playing`. [App.tsx, handleSelectChannel](../apps/web/src/App.tsx#L700) · [WebVideoStage.tsx, efeito e vídeo](../apps/web/src/components/WebVideoStage.tsx#L117) · [playerAdapter.ts, play e fila](../apps/web/src/adapters/playerAdapter.ts#L451)
- **Escolha do pipeline.** `startWebPlayback` prefere HLS.js se `Hls.isSupported()` passar. O HLS.js pode detectar Managed Media Source no Safari recente. HLS nativo só é tentado quando a checagem falha e `canPlayType()` informa suporte. Chromium usa o pipeline MSE nesta auditoria. No iPhone, registrar o pipeline escolhido, testar a mesma URL autorizada em ambos os caminhos quando suportados e medir o avanço de `currentTime`. Na via nativa, `MediaError` pode agrupar falha de carregamento e formato no mesmo código e não fornece um status HTTP confiável. Evitar reclassificar automaticamente como codec, assinatura ou CORS. [playerAdapter.ts, startWebPlayback](../apps/web/src/adapters/playerAdapter.ts#L392) · [playerAdapter.ts, mapNativeMediaError](../apps/web/src/adapters/playerAdapter.ts#L166)
- **Cancelamentos.** `destroyWebHls` invalida a geração e executa `pause()` / remoção de `src` / `load()`. O teste injeta `AbortError` após uma troca no mesmo elemento. O início já descartava a rejeição antiga. Em `resume()`, a rejeição da sessão A era publicada como erro de B e mudava B de `playing` para `paused`. A correção verifica a geração e a identidade do vídeo. Ainda falta uma trilha de eventos do iPhone para associar o `AbortError` reportado a esse caminho. [playerAdapter.ts, destroyWebHls](../apps/web/src/adapters/playerAdapter.ts#L234) · [playerAdapter.ts, resume](../apps/web/src/adapters/playerAdapter.ts#L519)
- **Desmontagem React.** As renderizações de progresso mantêm o callback de anexação estável. Quando o Shell muda ou o vídeo é removido, o cleanup anexa `null` e destrói a sessão. O próximo elemento só inicia se existir `pendingStream`, consumido no primeiro attach. Ao integrar a R09, testar modo TV, saída do Shell e montagem em desenvolvimento com StrictMode. Definir explicitamente se a transição preserva a sessão ou encerra o player. [App.tsx, handleAttachVideo e ramos de Shell](../apps/web/src/App.tsx#L1178) · [WebVideoStage.tsx, efeito](../apps/web/src/components/WebVideoStage.tsx#L117) · [main.tsx, StrictMode](../apps/web/src/main.tsx#L14)

## Layout e instalação

O estágio é inserido antes do catálogo ao abrir o player. O cabeçalho, o botão **Topo** e a virtualização acompanham a rolagem do documento. O grid recalcula `scrollMargin` ao abrir e fechar o player, mas essa medida só posiciona as linhas virtualizadas. A correção mobile usa o mesmo scroll do botão **Topo** após a seleção e mantém o cabeçalho visível. Na integração, concentrar o scroll no elemento que realmente contém o player se o redesign introduzir outro scroll container. [MobileShell.tsx, useLayoutEffect e estágio](../apps/web/src/shells/MobileShell.tsx#L117) · [VirtualizedCatalogGrid.tsx, useWindowVirtualizer](../apps/web/src/components/VirtualizedCatalogGrid.tsx#L73)

O manifest pede modo standalone e o HTML já especifica `viewport-fit=cover`. O CSS reserva safe areas no cabeçalho, nas laterais e na navegação fixa, com fallback `100vh` e depois `100dvh`. A detecção de plataforma usa o user-agent, inclusive em uma aba Safari. Para distinguir a instalação no diagnóstico, registrar `matchMedia('(display-mode: standalone)').matches` e `navigator.standalone`, incluindo rotação e retorno do segundo plano. O WebKit Linux permite verificar geometria e safe areas injetadas. A barra do sistema, o teclado real, a política de mídia e o retorno do segundo plano precisam de iPhone com o PWA instalado. [index.html](../apps/web/index.html#L5) · [manifest](../apps/web/public/manifest.webmanifest#L5) · [index.css](../apps/web/src/index.css#L362) · [deviceAdapter.ts, getCapabilities](../apps/web/src/adapters/deviceAdapter.ts#L35)

## Diagnóstico de console

| Grupo | Como atribuir |
| --- | --- |
| Mídia com resposta HTTP | Correlacionar status, tipo de recurso e fase (manifesto, variante, segmento ou chave). A fixture devolve 403 com CORS autorizado. `classifyHlsError` agora conserva 403 como `SOURCE_UNAVAILABLE` e 401 como `AUTH_REQUIRED`. [playerAdapter.ts, classifyHlsError](../apps/web/src/adapters/playerAdapter.ts#L34) |
| Transporte e política do navegador | Falha sem resposta acessível ao JS é registrada como rede. Separar CORS, DNS, TLS, conteúdo misto e cancelamento pela aba Rede. A aplicação já classifica status 0 como `NETWORK_ERROR`. [playerAdapter.ts, classifyHlsError](../apps/web/src/adapters/playerAdapter.ts#L93) |
| Imagem de catálogo | O navegador pode registrar falha de imagem mesmo quando o card funciona. `CompactMediaCard` carrega arte externa sob demanda e troca para iniciais no `onError`. Agrupar por host e status, separadamente dos pedidos de manifesto e segmentos. [CompactMediaCard.tsx, img](../apps/web/src/components/CompactMediaCard.tsx#L73) |
| JavaScript e ciclo de vida | Capturar exceções não tratadas em `pageerror`. As rejeições de `play()` observadas pelo adaptador vão para o estado/aviso da aplicação. Para reproduzir o caso físico, anotar geração da sessão, pipeline, `play`/pause/load, motivo de detach, `visibilityState`, `readyState` e nome da rejeição, omitindo parâmetros de URL. [playerAdapter.ts, reportPlayFailure](../apps/web/src/adapters/playerAdapter.ts#L272) |

Na coleta independente em WebKit 27.2, com imagens reais habilitadas, os 137 erros de console corresponderam a 134 respostas 403 de imagem de `i.imgur.com`, 2 de `a.jsrdn.com` e 1 do manifesto sintético via XHR. Houve zero exceções JavaScript. A contagem de arte coincide com os 136 informados. A atribuição da execução original depende do log ou HAR daquela execução.

## Resultados

| Execução a 390 × 844 | Scroll antes → depois | Topo do player | Borda inferior do vídeo / topo da navegação |
| --- | --- | ---: | ---: |
| WebKit 27.2, build anterior à correção de scroll, com arte real | 700 → 1409 | −1253 px | −669,4 / 756 px |
| WebKit 27.2, com correção e arte interceptada | 700 → 0 | 170 px | 753,6 / 756 px |
| Chromium 161, com correção e arte interceptada | 700 → 0 | 156 px | 739,6 / 756 px |

Os dois testes R09 passaram no dev server com a correção. A verificação de tipos passou e os 11 testes do adaptador passaram. O WebKit Linux usou um `blob:` com MSE e anunciou Managed Media Source. O `canPlayType` para HLS nativo retornou vazio nesse ambiente. O teste R09 mede visibilidade e falha HTTP controlada. O teste R06 de reprodução sintética no dev server chegou a decodificar e avançar o vídeo, mas estourou o limite de 30 s do teste antes de verificar 10 s contínuos. O teste R07 de rotação e busca em WebKit também excedeu 30 s neste runner. A reprodução prolongada e o PWA físico permanecem sem validação nesta rodada.

## Regressão

```sh
cd apps/web
npm ci
npx playwright install chromium webkit
npm run build
npm test -- src/adapters/playerAdapter.test.ts
npx playwright test r09-ios-audit --workers=1
R07_WEBKIT=1 npx playwright test r07-mobile --grep iphone-390 --workers=1
```

O teste R09 anexa `r09-diagnostics.json` com geometria, capacidade de mídia e contagens de console, exceções, respostas HTTP e falhas de requisição. Os recursos de arte externos são substituídos por padrão. `R09_EXTERNAL_IMAGES=1` permite diagnosticar a arte real, sujeita à disponibilidade de cada origem e às políticas da rede do runner.

No iPhone, testar uma URL autorizada com H.264/AAC primeiro na aba Safari e depois pelo ícone instalado. Abrir após rolar, iniciar com um toque, trocar A → B durante a carga, fechar e reabrir. Confirmar avanço de `currentTime`, ausência de erro tardio de A, vídeo abaixo do cabeçalho e controles acima do indicador de início. Repetir a orientação e o retorno do segundo plano sem alterar a lista.
