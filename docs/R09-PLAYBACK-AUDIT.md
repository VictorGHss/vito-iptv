# VITO IPTV — R09: Auditoria e Correção de Reprodução (AGENT-01)

**Branch:** `fix/r09-playback` (base `f05932b`)  
**Escopo exclusivo:** `apps/web/src/adapters/playerAdapter.ts`, `apps/web/src/adapters/playerAdapter.test.ts`, `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/player/PlaybackErrorClassifier.kt`, `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/player/Media3PlayerActivity.kt`, `native/android-capacitor/android/app/src/test/java/br/com/vito/iptv/player/PlaybackErrorClassifierTest.kt`, `docs/R09-PLAYBACK-AUDIT.md`.

---

## 1. Causas-raiz corrigidas

### Web (`apps/web/src/adapters/playerAdapter.ts`)
- **HTTP 403 classificado erroneamente como assinatura/login (`AUTH_REQUIRED`):** substituído por taxonomia granular diferenciando `ACCESS_DENIED`, `GEO_BLOCKED` e `AUTH_REQUIRED`.
- **Rejeição `AbortError` obsoleta entre sessões no mesmo `<video>`:**
  - `teardownWebSession(false)` na troca de canal incrementa `playbackGeneration`, destrói a instância HLS anterior e limpa listeners (incluindo `oncanplay`) **sem** chamar `v.load()`/`removeAttribute('src')` antes de atribuir `v.src` (evitando abortos desnecessários e preservando o gesto no iOS/Safari).
  - `startWebPlayback` (`reportPlayFailure`) verifica `isCurrent()` (`generation === playbackGeneration && videoEl === v`) antes de fazer retry ou emitir erro/estado.
  - `resume()` captura `targetVideo`, `generation` e `channelId` antes de `await targetVideo.play()` e ignora silenciosamente qualquer rejeição (inclusive `AbortError`) após troca de sessão, `stop()` ou unmount.
  - Quando a sessão ainda está ativa, `AbortError` no startup recebe 1 retry limpo antes de emitir `PLAYBACK_ABORTED` (`recoverable: true`).
- **Autoplay bloqueado (`NotAllowedError`):** mapeado para `AUTOPLAY_BLOCKED` (`recoverable: true`, estado `paused`) tanto no startup quanto em `resume()`.
- **Distinção de formato vs codec:** `MANIFEST_INCOMPATIBLE_CODECS_ERROR` / `MANIFEST_PARSING_ERROR` e `HTMLMediaError` código `4` (`MEDIA_ERR_SRC_NOT_SUPPORTED`) mapeados para `FORMAT_UNSUPPORTED`; erros de buffer/codec e código `3` (`MEDIA_ERR_DECODE`) mapeados para `CODEC_UNSUPPORTED`; código `1` (`MEDIA_ERR_ABORTED`) mapeado para `PLAYBACK_ABORTED`.
- **Recuperação HLS.js limitada e sem retries inúteis:** no máximo 1 `startLoad()` para `NETWORK_ERROR` transitório e 1 `recoverMediaError()` para `MEDIA_ERROR`; **0 retries** para HTTP `401`, `403`, `404`, `410`, `451` e erros de formato de manifesto.
- **Sanitização de `rawReason`:** remove query strings, fragmentos e credenciais inline (`token`, `sig`, `signature`, `key`, `auth`, `access_token`, `Authorization`, `Bearer`/`Basic`) truncando em 240 caracteres.

### Android Media3 (`PlaybackErrorClassifier.kt` + `Media3PlayerActivity.kt`)
- **Extração de causa HTTP encadeada:** `findHttpCause` percorre até 5 níveis da cadeia `cause` em busca de `HttpDataSource.InvalidResponseCodeException` (antes olhava apenas `error.cause`).
- **Classificador puro Kotlin/JVM (`PlaybackErrorClassifier`):** paridade direta com `classifyHlsError`, ignorando headers sensíveis (`cookie`, `set-cookie`, `authorization`, `proxy-authorization`) na inspeção de palavras-chave e sanitizando `rawReason` nos logs.
- **Propagação de `recoverable`:** `handleFatalError(code, message, recoverable)` agora repassa o flag real para `PlayerSessionBus.emitError` (e erros `ERROR_CODE_PARSING_*` mapeiam para `FORMAT_UNSUPPORTED`).
- **Legendas validadas (`buildSubtitleConfigurations`):** valida `EXTRA_SUBTITLE_URLS` via `StreamSecurityPolicy.validateRedirectOrSubordinateUrl` (HTTPS/anti-SSRF) com detecção de MIME (`.srt`, `.ttml`/`.xml`/`.dfxp`, `.ssa`/`.ass`, fallback `.vtt`).

---

## 2. Taxonomia HTTP 401 / 403 / 451 (Paridade Web + Android Media3)

| Condição HTTP / Contexto | `code` | `recoverable` | Observação |
| --- | --- | --- | --- |
| HTTP `401` | `AUTH_REQUIRED` | `false` | Autenticação exigida pelo servidor. |
| HTTP `451` | `GEO_BLOCKED` | `false` | Restrição legal/regional. |
| HTTP `403` + indicador geo no corpo/mensagem/headers (`geo`, `geoblock`, `georestricted`, `region`, `country`, `territory`, `not available in your`, `blocked in your`) | `GEO_BLOCKED` | `false` | Restrição regional no servidor de origem. |
| HTTP `403` + header `WWW-Authenticate` ou palavra-chave explícita (`login`, `unauthorized`, `subscription`, `paywall`, `entitlement`, `token required`, `sign in`) | `AUTH_REQUIRED` | `false` | Desafio explícito de autenticação/assinatura. |
| HTTP `403` genérico (sem desafio de auth ou geo; ex.: CDN/WAF/referer/hotlink) | `ACCESS_DENIED` | `false` | Nunca infere exigência de assinatura a partir de 403 genérico. |
| HTTP `404`, `410`, `5xx` | `SOURCE_UNAVAILABLE` | `true` | Indisponibilidade temporária/sinal fora do ar (sem retry automático imediato no HLS.js para 404/410). |
| HTTP `0` / `null` em `NETWORK_ERROR` (Web) | `NETWORK_ERROR` | `true` | Não afirma bloqueio de CORS sem confirmação do navegador. |

Demais códigos preservados/adicionados: `DRM_PROTECTED` (`recoverable: false`, sem contorno de DRM), `PLAYBACK_ABORTED` (`true`), `AUTOPLAY_BLOCKED` (`true`), `NETWORK_TIMEOUT` (`true`), `FORMAT_UNSUPPORTED` (`false`), `CODEC_UNSUPPORTED` (`false`), `UNKNOWN` (`true`).

---

## 3. Safari/iOS HLS nativo vs HLS.js

- `shouldPreferNativeHls(video, userAgent, maxTouchPoints)` retorna `true` somente quando `video.canPlayType('application/vnd.apple.mpegurl') !== ''` **e** o dispositivo é iOS/iPadOS (incluindo modo desktop via `maxTouchPoints > 1 && /Macintosh/i`) ou Safari WebKit, excluindo `Chrome`, `Chromium`, `CriOS`, `FxiOS`, `EdgiOS`, `Firefox` e `Android`.
- **iOS/Safari:** reproduz via `v.src` nativo (mesmo quando `Hls.isSupported() === true`), aplica `playsInline = true` e `webkit-playsinline="true"`, chama `v.play()` sincronamente para preservar o gesto do usuário e não executa `v.load()` antes de trocar `v.src`.
- **Chrome/Firefox/Edge desktop e Android WebView:** usam HLS.js com perfil `lowMemoryProfile` (`backBufferLength` 10s vs 30s, `maxBufferLength` 12s vs 25s, `maxMaxBufferLength` 18s vs 45s, `capLevelToPlayerSize`).
- **Streams diretos (`video/mp4`, `video/webm`, `.mp4`, `.m4v`, `.webm`):** vão direto ao `<video>` HTML5 em todos os navegadores, com seek e `startPositionMs` aplicados apenas em VOD.

---

## 4. Disposição dos commits Codex (`5a42c66` e `71e3391`)

- **`5a42c66`** (*Classify web HLS HTTP 403 without inferring authentication*): **não aplicado / não cherry-picked**. Mapeava HTTP `403` genérico para `SOURCE_UNAVAILABLE`; a branch `fix/r09-playback` já implementa a taxonomia R09 mais rica compartilhada em `packages/platform-ports/src/player.port.ts` (`403` genérico → `ACCESS_DENIED`, `403` com `WWW-Authenticate`/desafio → `AUTH_REQUIRED`, `451`/`403` geo → `GEO_BLOCKED`, `401` → `AUTH_REQUIRED`).
- **`71e3391`** (*Ignore resume rejections from a superseded web playback session*): **verificado e coberto**. A guarda `generation !== playbackGeneration || videoEl !== targetVideo` já existia em `resume()` e `isCurrent()` já existia em `startWebPlayback()` (`reportPlayFailure`) em `apps/web/src/adapters/playerAdapter.ts`. O teste de regressão parametrizado `it.each(['startup', 'resume'])` de isolamento de `AbortError` entre sessões no mesmo `<video>` foi adicionado em `apps/web/src/adapters/playerAdapter.test.ts`.

---

## 5. Resultados de verificação

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Vitest (`apps/web`) | `npm --prefix apps/web test` | **7/7 arquivos, 53/53 testes passaram** (`src/adapters/playerAdapter.test.ts`: **18/18** passou em 87 ms; duração total 2.66 s). |
| TypeScript (`apps/web`) | `npm --prefix apps/web exec -- tsc -p apps/web/tsconfig.json --noEmit` (em `apps/web`) | **0 erros** (exit 0). |
| Android JVM (`testDebugUnitTest`) | `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ANDROID_HOME=/opt/android-sdk native/android-capacitor/android/gradlew -p native/android-capacitor/android testDebugUnitTest --no-daemon` | **BUILD SUCCESSFUL** em 28 s (`75 actionable tasks: 75 up-to-date`). Relatórios XML: **6 suítes, 31/31 testes passaram, 0 falhas, 0 erros, 0 ignorados** — `PlaybackErrorClassifierTest`: **6/6 (100%)** (`CodecSelectionPolicyTest`: 6/6, `LowRamBufferProfileTest`: 6/6, `PlayerStateMachineTest`: 2/2, `StreamSecurityPolicyTest`: 10/10, `ExampleUnitTest`: 1/1). |

### Ressalvas
- Os testes Gradle JVM foram executados como `UP-TO-DATE` (nenhum arquivo Kotlin/Java foi modificado após a compilação/execução registrada em `2027-01-02T01:53:12Z`).
- `npm --prefix .../apps/web exec tsc -- --noEmit` executado a partir da raiz do worktree não encontra `tsconfig.json` porque o `npm exec` mantém o `cwd` do chamador; a checagem foi validada passando `-p apps/web/tsconfig.json --noEmit` em `apps/web`.
- Esta auditoria cobre testes unitários/JVM e análise estática; validação de reprodução real em Safari/iPhone físico e TV Box Android permanece no escopo de QA integrado (AGENT-06).
