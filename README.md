# Vito IPTV

## Base de desenvolvimento

A branch `main` é a base oficial para todo desenvolvimento futuro. Atualize sua
cópia de `main` antes de criar uma branch de trabalho. Integrações chegam à
`main` após a validação dos gates e autorização explícita.


Plataforma IPTV multiplataforma focada em desempenho, segurança de mídia e compatibilidade com celulares, navegadores, Android TV, Google TV e TV Boxes.

## Arquitetura

- **Web / PC / iOS PWA (`apps/web`):** React + TypeScript + Vite + `@vitejs/plugin-legacy` + Tailwind CSS 3.4 + HLS.js + Norigin Spatial Navigation.
- **Catálogo:** dados curados separados da expansão estática iptv-org; streams só no catálogo aprovado. Playlists particulares persistem localmente e usam origem HTTPS indicada pelo usuário após declaração de autorização.
- **Player:** HLS.js no navegador; ponte Capacitor para AndroidX Media3 / ExoPlayer em `native/android-capacitor`.
- **Android Mobile / Android TV / Google TV / TV Box:** APK universal via Capacitor 8 (`minSdk 24`, `targetSdk 36`) e atividade Media3 fullscreen.
- **Laboratório Técnico de Segurança:** módulo separado da aplicação principal.
- **Segurança:** HTTPS obrigatório, bloqueio de hosts locais/SSRF, validação por origem para catálogo padrão e sem bypass de DRM ou autenticação.
- **Custo operacional adicional:** R$ 0.

## Desenvolvimento

```sh
cd apps/web
npm ci
npm test
npm run build
npm run dev
```

## Build Android local

```sh
cd apps/web
npm ci
npm run build
cd ../../native/android-capacitor
npm ci
npm run import:web-dist
npm run build:apk:debug
```

O APK debug é gerado em `native/android-capacitor/android/app/build/outputs/apk/debug/`. Não há publicação ou deploy automático configurado para esta integração.

## Catálogo e playlists

O catálogo estendido vem de `apps/web/public/data/catalog.metadata.extended.json` e é carregado fora do bundle principal. O procedimento de regeneração está em `scripts/import-iptv-org-database.py`. A interface de playlists particulares está separada da allowlist padrão; o player valida HTTPS e bloqueia hosts locais.

## Branches de trabalho

- `integration/r05-full-mvp`: integração R05.
- `agent/codex/r04-catalog`: expansão de metadados e importação catalogada.
- `agent/gemini/r04-iptv-player`: player web, playlists particulares e zapping.
- `agent/gemini/r04-android-integration`: ponte e implementação nativa Android/Media3.
