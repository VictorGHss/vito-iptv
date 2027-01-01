# R02 — Relatório de Implementação Android / Android TV / TV Box (Vito IPTV)

## 1. Resumo da Entrega

- **Branch da baseline neutra:** `bootstrap/r01-multiplatform` (`28a14978c40a23ae133f700cb7fe6cd9e9f4ac39`)
- **Branch de desenvolvimento Android:** `agent/gemini/android-full-mvp`
- **Escopo modificado:** exclusivamente `native/android-capacitor/` (mais `packages/platform-ports/` e documentação na baseline neutra). Nenhum arquivo do Codex (`apps/web/`, `apps/lab/`, `packages/core/`, `packages/ui-tokens/`, `data/`) ou `main` foi alterado.
- **APK Debug compilado:** `app-debug.apk` (7,3 MB, `minSdk 24`, `targetSdk 36`, `compileSdk 36`)
- **SHA-256 do APK:** `24b874e859c22aab156c548f423b24c2ec98afcac9278204bd95fd37b514eeac`

## 2. Versões e Licenças Efetivamente Instaladas e Verificadas

| Dependência | Versão Real | Licença (SPDX) | Nota de Segurança / Compatibilidade |
| :--- | :--- | :--- | :--- |
| `@capacitor/core` | `8.7.2` | MIT | Mitiga advisory crítica `GHSA-rvm3-566m-v7fv` (`>= 8.5.1`) |
| `@capacitor/android` | `8.7.2` | MIT | `minSdk 24` / `targetSdk 36` / AGP `8.13.0` / Gradle `8.14.3` |
| `@capacitor/cli` | `8.7.2` | MIT | Empacotamento estático local em `www-staging/` |
| `@capacitor/app` | `8.1.3` | MIT | Suporte a `backButton` e predictive back (API 36) |
| `typescript` | `5.9.3` | Apache-2.0 | Typecheck estrito dos contratos em `packages/platform-ports` |
| `org.jetbrains.kotlin:kotlin-gradle-plugin` | `2.2.20` | Apache-2.0 | Alvo JVM 21 |
| `androidx.media3:media3-exoplayer` (+ `-hls`, `-ui`) | `1.11.2` | Apache-2.0 | `minSdk 23`, `SurfaceView`, `AudioAttributes`, `DefaultLoadControl` |
| `com.google.guava:guava` *(constraint)* | `33.7.2-android` | Apache-2.0 | Mitiga `CVE-2026-10255` transitivo do `media3-common:1.11.2` |
| `androidx.webkit:webkit` | `1.14.0` | Apache-2.0 | Detecção real da versão do pacote Android System WebView |

## 3. Resultados Reais de Compilação e Testes

- **Typecheck dos contratos (`packages/platform-ports`):** APROVADO (`tsc --noEmit`, 0 erros).
- **Testes unitários Kotlin (`./gradlew testDebugUnitTest`):** **14/14 APROVADOS** (0 falhas, 0 erros, 0 ignorados):
  - `StreamSecurityPolicyTest` (8/8): HTTPS permitido, HTTP bloqueado em produção (`CLEARTEXT_BLOCKED`), loopback liberado somente em debug, esquemas inválidos rejeitados, `channelId` fora da allowlist rejeitado (`UNAUTHORIZED_ORIGIN`), redirecionamento/segmento cross-origin bloqueado (`REDIRECT_BLOCKED`), prefixo de caminho validado e sanitização de query strings/tokens em logs.
  - `LowRamBufferProfileTest` (3/3): perfil conservador (10–20s, teto 12 MiB, segmento 32 KiB) para TV Boxes 1–1,5 GB RAM vs. perfil padrão para 4 GB RAM.
  - `PlayerStateMachineTest` (2/2): ciclo de vida completo, mute/volume e reconexão limitada com backoff exponencial (1s → 2s → 4s → parada).
  - `ExampleUnitTest` (1/1): baseline Capacitor.
- **Empacotamento APK (`./gradlew assembleDebug`):** `BUILD SUCCESSFUL`, validado via `aapt2 dump badging` confirmando `LAUNCHER`, `LEANBACK_LAUNCHER`, `banner='res/drawable/tv_banner.png'`, `touchscreen` e `leanback` com `required=false` e permissões mínimas (`INTERNET`, `ACCESS_NETWORK_STATE`).

## 4. Separação Rigorosa de Compatibilidade

| Nível | Status nesta Rodada | Evidência |
| :--- | :--- | :--- |
| **1. Compatibilidade Documental** | Concluída | `minSdk 24` (Android 7.0+), Media3 `1.11.2` (`minSdk 23`), manifesto universal Android TV + Mobile, Tailwind 3.4 LTS / Vite Legacy |
| **2. Validada por Compilação** | **Concluída** | APK debug `7,3 MB` gerado com JDK 21 + Android SDK 36 + 14/14 testes JUnit Kotlin aprovados + `aapt2 dump badging` validado |
| **3. Compatibilidade Emulada** | **Pendente (sem `/dev/kvm` neste sandbox)** | Workflow manual candidato pronto em `docs/workflow-candidate-android-manual.yml` (fora de `.github/workflows/`) para rodar emulador Android TV e Low-RAM 1024 MB quando autorizado |
| **4. Testada em Hardware Físico** | **Pendente de bancada física** | Nenhuma TV Box física (Amlogic/Rockchip/Allwinner), Android TV ou celular físico foi conectado nesta rodada |

## 5. Como Consumir o `dist` Produzido pelo Codex

Após a conclusão da branch `agent/codex/web-full-mvp` (com `apps/web/dist` compilado pelo Vite):

```bash
cd native/android-capacitor
npm ci
bash scripts/import-web-dist.sh ../../apps/web/dist
bash scripts/build-debug-apk.sh
```

O script `import-web-dist.sh` substitui o shell diagnóstico em `www-staging/` pelo bundle estático oficial do Codex e executa `npx cap sync android` sem alterar o lockfile raiz.

## 6. Bloqueios Restantes e Procedimento Futuro de Integração

1. **Push remoto no GitHub privado:** este sandbox de execução não possui token/SSH autenticado para `https://github.com/VictorGHss/vito-iptv` (regra: não reutilizar credenciais de outros projetos). O bundle Git exportado (`vito-iptv-r02-android-full-mvp.bundle`) contém exatamente as branches `bootstrap/r01-multiplatform` e `agent/gemini/android-full-mvp` prontas para push autenticado:
   ```bash
   git clone vito-iptv-r02-android-full-mvp.bundle vito-iptv-sync
   cd vito-iptv-sync
   git remote set-url origin https://github.com/VictorGHss/vito-iptv.git
   git push -u origin bootstrap/r01-multiplatform
   git push -u origin agent/gemini/android-full-mvp
   ```
2. **Emulação Android TV / Low-RAM em nuvem:** mover `native/android-capacitor/docs/workflow-candidate-android-manual.yml` para `.github/workflows/` somente após aprovação da Central e disparar manualmente via `workflow_dispatch`.
3. **Homologação física:** instalar `vito-iptv-debug.apk` via `adb install` ou sideload em celular Android, Android TV/Google TV e TV Box de 1–2 GB RAM (em rede isolada) para validar `MediaCodec` H.264/H.265, controle IR genérico e estabilidade de 30–60 min.

## 7. Adendo R02.1 — Identidade Independente Vito IPTV

- Removidas todas as referências institucionais/acadêmicas do `README.md`, do banner Android TV (`320×180`) e das splash screens (agora com identidade exclusiva **Vito IPTV**).
- Mantidos intactos todos os contratos, controles de segurança, testes unitários (14/14 aprovados) e o histórico Git anterior (alterações aplicadas em novo commit na branch `agent/gemini/android-full-mvp`).
- **SHA-256 atualizado do APK Debug (R02.1):** `bf092ce5e22590baae26c4ba9371811ec7cfc3158dad3bab616890f1eff39b66`

## Integração Web/PWA + APK Unificado (Branch `agent/gemini/web-full-mvp`)

- **Branch Web**: `agent/gemini/web-full-mvp` (SHA `69c503e57eb2a696af11c1cc0fb65b5a95705f0b`)
- **Stack Web Empacotada**: React `18.3.1` + Vite `6.4.6` + `@vitejs/plugin-legacy@6.1.2` (`chrome61`) + Tailwind CSS `3.4.19` + HLS.js `1.7.5` + `@noriginmedia/norigin-spatial-navigation-react@3.3.0` + `@capacitor/core@8.7.2`
- **Catálogo Público Curado**: 8 canais abertos brasileiros em HTTPS verificados com HTTP 200 (origem: `iptv-org/iptv`) + 1 stream público de referência Mux QA (`test-streams.mux.dev`), com importador M3U HTTPS-only e Laboratório Técnico de Segurança isolado (`apps/lab`).
- **Testes Web**: Vitest `3/3` aprovados (`packages/core/test/core.test.ts`), `tsc --noEmit` com 0 erros.
- **APK Unificado**: `app-debug.apk` (8.2 MB) compilado com o `dist/` real em `assets/public/` (chunks ESM modernos + SystemJS legacy) e testes unitários Kotlin `14/14` aprovados.
- **SHA-256 do APK Unificado**: `9d00b93db95bcadf610d982110ead30f70108af9e792a2a949054c1b08dfdc9a`
- **Matriz de Compatibilidade**: Documental, Compilado (Web + APK) e Testes Unitários (Vitest + JUnit) concluídos; validação em emulador Android TV / TV Box (GitHub Actions KVM manual) e hardware físico seguem pendentes por ausência de `/dev/kvm` neste sandbox.

### Atualização Visual Persona (`Victor-Portfolio`)

- **Branch Web**: `agent/gemini/web-full-mvp` (SHA `3804289b25e3dbec5bc9118483db074fcad3aba8`)
- **Identidade Aplicada**: paleta midnight/electric-blue/cyan/crimson (`#040b16`, `#0e7cff`, `#3ce2ff`, `#ff2e54`), tipografia `Anton` / `Space Grotesk` / `DM Sans` / `JetBrains Mono` com fallback nativo offline, `PersonaBackdrop` (halftone diagonal, slash, brilhos sutis), `WaveTransitionOverlay` em CSS puro na troca de modos/Lab e modo econômico automático em `isLowRamDevice`.
- **SHA-256 do APK Unificado (Persona)**: `1dd9cd292211e112327b69bbe3549e10ecac366c276af64d2cfc39653db54418` (8.5 MB).

### Integração R03 — Catálogo Real, Governança e Correções Web/TV

- **Branch Web R03**: `agent/gemini/r03-catalog-playback` (SHA `55787b9f689ee78424b0d3bc901bb664df803bda`)
- **Branch Android Base (preservada sem sobrescrita)**: `agent/gemini/android-full-mvp` (`178cc37b43575197a19d8903751f1f8f2475dd76`)
- **Catálogo R03**: 42 canais deduplicados da API `iptv-org` (2 `authorized_direct`, 1 `official_embed`, 31 `official_site_only`, 4 `restricted`, 4 `unavailable`, 31 com metadados EPG).
- **Correções integradas**: enfileiramento de `play()` até montagem do `<video>` (`playerAdapter.ts`), palco de reprodução integrado em `Tv10FootShell.tsx` e isolamento completo do validador M3U em `apps/lab`.
- **Testes**: Vitest `5/5`, `tsc --noEmit` 0 erros, JUnit Kotlin `14/14`, Gradle `assembleDebug` `BUILD SUCCESSFUL`.
- **SHA-256 do APK R03**: `577555c0c7c4bf5cabf4c1a5fadaa8b32c11e5d0f8884ed04418f9b6d61b8da2` (9.6 MB).

## Atualização R03-FONTES-BR (Contrato em 4 Arquivos)
- **Branch web integrada**: `agent/gemini/r03-catalog-playback` (`af9ddf0c67ff47e35073eb47bf7f2bf128daad1b`)
- **Contrato de catálogo**: 4 arquivos separados (`catalog.metadata.json`, `playback.approved.json`, `catalog.restricted.json`, `epg.br.json`) e 6 estados canônicos (`approved_direct`, `approved_embed`, `official_link`, `subscription_required`, `pending_review`, `unavailable`).
- **APK debug R03**: `app-debug.apk` (10.042.773 bytes) — SHA-256 `261fd6c7d295546fbe688059eee4582f097d5d8de0e9f9264ace4e33e3142c90`.
- **Verificação**: `testDebugUnitTest` + `assembleDebug` aprovados sem erros; reprodução audiovisual em dispositivo físico/emulador depende de hardware externo (sem `/dev/kvm` no ambiente de nuvem).
