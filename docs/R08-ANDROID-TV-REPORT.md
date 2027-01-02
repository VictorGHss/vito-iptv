# VITO IPTV — R08: Relatório Android / Android TV / TV Box

**Branch:** `feat/r08-android-tv`  
**Escopo:** `native/android-capacitor/**` e `docs/R08-ANDROID-TV-REPORT.md`  
**Versão do app:** `versionCode 8` / `versionName "0.8.0-r08"`  
**Status da homologação em hardware físico:** **PENDENTE** (celulares Android, Android TV/Google TV e TV Boxes de 1–2 GB ainda não homologados em aparelhos físicos nesta rodada).

---

## 1. Perfis de Buffer e Limites de Vídeo por Faixa de RAM

Arquivo: `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/player/LowRamBufferProfile.kt`

O limiar de baixa memória foi elevado de `1536 MB` para **`2048 MB`**, garantindo que tanto TV Boxes de **1 GB** quanto de **2 GB** recebam otimizações dedicadas de memória, resolução, bitrate e decodificação:

| Faixa de RAM | `isLowRam` | `minBufferMs` / `maxBufferMs` | Playback / After Rebuffer | Target Buffer / Segmento | Teto Vídeo (`W×H`) | Bitrate Máx. | `preferHardwareAvc` | `disableTunneling` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `<= 1536 MB` ou flag `isLowRamDevice` do SO | `true` | `10_000` / `20_000` | `2_000` / `4_000` | `12 MiB` / `32 KiB` | `1280×720` | `4.5 Mbps` | `true` | `true` |
| `1537..2048 MB` | `true` | `12_000` / `24_000` | `2_500` / `4_500` | `16 MiB` / `32 KiB` | `1920×1080` | `8.0 Mbps` | `true` | `true` |
| `> 2048 MB` ou desconhecida | `false` | `15_000` / `45_000` | `2_500` / `5_000` | `32 MiB` / `64 KiB` | `Int.MAX_VALUE` | `Int.MAX_VALUE` | `false` | `false` |

No `DeviceCapabilitiesDetector.kt`:
- `isLowRamSystemFlag(context)` preserva a flag bruta do `ActivityManager` para que o `Media3PlayerActivity` diferencie corretamente `<= 1536 MB` (720p) de `1537..2048 MB` (1080p) sem colapsar aparelhos de 2 GB no perfil ultra-conservador.
- `isLowRamDevice(context)` retorna `lowRam || (totalMb in 1..2048L)`.
- `recommendedMaxVideoHeight(isLowRamFlag, totalMemoryMb)` expõe `720` (`<= 1536 MB` ou flag de SO), `1080` (`1537..2048 MB`) ou `2160` (`> 2048 MB`), alinhado ao contrato `DevicePort`.

---

## 2. Política de Seleção de Codecs (`CodecSelectionPolicy`)

Arquivo: `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/player/CodecSelectionPolicy.kt`

- Implementado como helper puro em Kotlin (`CodecSelectionDecision` + `CodecSelectionPolicy.resolve(...)`), testável diretamente em JVM sem stubs Android.
- **Dispositivos low-RAM (1 GB e 2 GB):** priorizam `video/avc` (H.264) para evitar decodificação por software de HEVC/VP9/AV1 e reduzir pressão de memória/CPU.
- **Dispositivos com mais de 2 GB de RAM:** priorizam `video/hevc`, `video/x-vnd.on2.vp9` e `video/av01` conforme disponibilidade de decoders de hardware via `MediaCodecList`, com fallback para `video/avc`.
- **Fallback de decoder:** sempre habilitado (`enableDecoderFallback = true`) no `DefaultRenderersFactory`.
- **Tunneling:** desativado em low-RAM e em API `< 28`; habilitado apenas em dispositivos padrão (`!disableTunneling`) com `apiLevel >= 28`.
- `applyToTrackSelector(trackSelector, decision)` aplica `setMaxVideoSize`, `setMaxVideoBitrate`, `setPreferredVideoMimeTypes` e `setTunnelingEnabled`, preservando `setPreferredAudioLanguage("pt")`.

---

## 3. Segurança de Streams (`builtin_catalog`, `user_playlist` e `addon_stream`)

Arquivo: `native/android-capacitor/android/app/src/main/java/br/com/vito/iptv/security/StreamSecurityPolicy.kt`

- **`addon_stream`:** exige **HTTPS estrito** (HTTP bloqueado inclusive em `debug` com `CLEARTEXT_BLOCKED`) e bloqueia hosts privados, loopback, `.local`, `.internal`, IPv6 link-local/ULA e IPv4-mapped (`::ffff:127.0.0.1`) com `PRIVATE_NETWORK_BLOCKED`, tanto em `validateInitialUrl` quanto em `validateRedirectOrSubordinateUrl`.
- **`user_playlist`:** valida URL inicial e requisições subordinadas/redirecionamentos exigindo HTTPS e anti-SSRF (em `debug`, apenas `127.0.0.1`, `localhost` e `10.0.2.2` são permitidos como fixture local; RFC1918 e `169.254.169.254` permanecem bloqueados).
- **`builtin_catalog`:** mantém allowlist estrita de origens e prefixos de caminho aprovados, emitindo `REDIRECT_BLOCKED` em desvios de origem/prefixo durante redirecionamentos ou segmentos subordinados.
- `DefaultHttpDataSource.Factory` mantém `setAllowCrossProtocolRedirects(false)`. Zero cleartext global (`network_security_config.xml`), zero cabeçalhos HTTP arbitrários vindos do JavaScript e sanitização de logs sem query strings/tokens/credenciais.

---

## 4. Ciclo de Vida Media3, Suporte MP4/WebM/HLS e Telemetria VOD

Arquivos: `PlayerSessionBus.kt`, `VitoMedia3Plugin.kt`, `Media3PlayerActivity.kt`

- **Ponte nativa (`VitoMedia3Plugin`):**
  - Novo método `@PluginMethod fun seek(call: PluginCall)` + `ActivePlayerController.seekTo(positionMs: Long)`.
  - `play(...)` encaminha `startPositionMs`, `mimeType` e `mediaKind`, e aceita `sourceType` em `"builtin_catalog"`, `"user_playlist"` e `"addon_stream"`.
  - Repasse de `remoteAction` do player nativo para o JS via `PlayerSessionBus.emitRemoteAction(...)`.
- **Reprodução HLS e VOD progressivo:**
  - `MediaItem` agora define `mimeType` explícito (`MimeTypes.APPLICATION_M3U8`, `VIDEO_MP4`, `VIDEO_WEBM`, `VIDEO_MP2T`) a partir do parâmetro recebido ou inferência por extensão (ignorando query string/fragmento).
- **Retomada ("Continuar Assistindo"):**
  - Após `player.prepare()`, quando `!isLive && startPositionMs > 0L`, executa `seekTo(startPositionMs)` uma única vez; ao pausar em `onStop()` e retornar, preserva a posição VOD para retomada.
- **Snapshots periódicos:**
  - `mainHandler` publica `stateChanged` com `positionMs` e `durationMs` a cada `3s` enquanto `player.isPlaying == true`, e imediatamente em `pause`, `ended`, `stop` e `seek`.
  - Todos os callbacks pendentes (`positionUpdateRunnable`, `pendingReconnect`, `pendingBannerHide`, `pendingErrorClose`) são cancelados em `onStop()`, `onDestroy()` e `stopPlayback()`.
- **Áudio e teardown:**
  - Mantidos `setAudioAttributes(audioAttributes, true)` (foco de áudio) e `setHandleAudioBecomingNoisy(true)`.
  - `releasePlayer()` executa `stop()`, `clearMediaItems()`, `removeListener`, `playerView.player = null` e `release()` para evitar vazamento de decoders e `SurfaceView` em TV Boxes de 1–2 GB.

---

## 5. Navegação D-pad e Recuperação de Foco

Arquivos: `Media3PlayerActivity.kt`, `MainActivity.kt`

- **`KEYCODE_DPAD_LEFT` / `KEYCODE_DPAD_RIGHT`:** em conteúdo VOD (`!isLive`) com controles ocultos, realizam seek de `-10s` / `+10s` e exibem banner transitório (`±10s • MM:SS` por `1,5s`); com controles visíveis, navegam normalmente pelo `PlayerView`.
- **`KEYCODE_DPAD_CENTER` / `KEYCODE_ENTER`:** alternam play/pause com feedback transitório quando controles estão ocultos; delegam ao `PlayerView` quando visíveis.
- **`KEYCODE_MEDIA_PLAY_PAUSE`:** alterna play/pause com feedback transitório.
- **`KEYCODE_CHANNEL_UP` / `KEYCODE_CHANNEL_DOWN`:** emitem `channelUp` / `channelDown` via `PlayerSessionBus`.
- **`KEYCODE_BACK`:** primeiro toque oculta controles se visíveis; segundo toque encerra com `stopPlayback("user-back")`.
- **Recuperação de foco na WebView:** `MainActivity.onResume()` retoma timers (`resumeTimers()`) e agenda `webView.post { webView.requestFocus() }` para que o foco D-pad retorne ao catálogo de forma confiável após o fechamento da Activity de vídeo.

---

## 6. Status do APK Universal e Dependências

Arquivo: `native/android-capacitor/android/app/build.gradle`

- APK universal mantido (`touchscreen` e `leanback` com `android:required="false"`, `LAUNCHER` + `LEANBACK_LAUNCHER`).
- Versão atualizada para `versionCode 8` e `versionName "0.8.0-r08"`.
- Preservados: `minSdk 24`, `targetSdk 36`, `media3Version = '1.11.2'` e constraint `com.google.guava:guava:33.7.2-android` (mitigação de **CVE-2026-10255**).
- Conforme coordenação R08, `import-web-dist.sh` e a geração final do APK debug ficam a cargo do **AGENT-07** após o merge da interface web.

---

## 7. Testes Unitários JVM e Validações

Suíte em `native/android-capacitor/android/app/src/test/java/br/com/vito/iptv/`:
- `LowRamBufferProfileTest.kt` — faixas `1 GB`, `1536 MB`, flag do SO, `1537..2048 MB`, `> 2048 MB` / `4 GB` e memória desconhecida.
- `CodecSelectionPolicyTest.kt` — preferência H.264 em 1–2 GB, fallback para H.264 sem HW HEVC/AV1, habilitação HEVC/VP9/AV1 em alta RAM e gate de tunneling em `API >= 28`.
- `StreamSecurityPolicyTest.kt` — `addon_stream` e `user_playlist` (inicial e redirect/subordinado), anti-SSRF (RFC1918, loopback, link-local, IPv6/IPv4-mapped), `builtin_catalog` allowlist e sanitização de logs.
- `PlayerStateMachineTest.kt` — ciclo de vida, clamp de volume/mute e backoff exponencial de reconexão.

> **Homologação pendente:** testes automatizados JVM validam a lógica pura e a compilação Kotlin/Media3, mas **a validação em hardware físico (celulares Android, Android TV/Google TV e TV Boxes reais de 1–2 GB de RAM) permanece PENDENTE**.
