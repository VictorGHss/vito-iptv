# Vito IPTV

Plataforma IPTV multiplataforma focada em desempenho, segurança de mídia e compatibilidade com celulares, navegadores, Android TV, Google TV e TV Boxes.

## Arquitetura Aprovada (R01 / R02)

- **Web / PC / iOS PWA:** React + TypeScript + Vite + HLS.js + Tailwind CSS 3.4 LTS (`3.4.19`) hospedados em Cloudflare Workers Static Assets Free.
- **Android Mobile / Android TV / Google TV / TV Box:** APK universal via **Capacitor 8** (`minSdk 24`, `targetSdk 36`) + **AndroidX Media3 / ExoPlayer** em `Activity` Kotlin fullscreen dedicada (`SurfaceView`).
- **Laboratório Técnico de Segurança:** mantido em módulo separado da aplicação principal.
- **Segurança:** HTTPS obrigatório em produção, validação de origem associada ao `channelId`, bloqueio de cleartext, ausência de cabeçalhos arbitrários via JS e nenhum contorno de DRM/controle de acesso.
- **Custo operacional adicional:** R$ 0.

## Branches de Trabalho

- `bootstrap/r01-multiplatform`: baseline compartilhada neutra (documentação, contratos hexagonais em `packages/platform-ports` e governança).
- `agent/codex/web-full-mvp`: aplicação React, catálogo, PWA, laboratório técnico de segurança e adaptadores TypeScript.
- `agent/gemini/android-full-mvp`: camada nativa Android/TV Box em `native/android-capacitor/`.
