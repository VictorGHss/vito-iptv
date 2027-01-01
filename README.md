# Vito IPTV

Plataforma IPTV multiplataforma focada em desempenho, segurança de mídia e compatibilidade com celulares, navegadores, Android TV, Google TV e TV Boxes.

## Arquitetura

- **Web / PC / iOS PWA (`apps/web`):** React + TypeScript + Vite + `@vitejs/plugin-legacy` + Tailwind CSS 3.4 LTS (`3.4.19`) + HLS.js (`1.7.5`) + Norigin Spatial Navigation (`3.3.0`).
- **Laboratório Técnico de Segurança (`apps/lab`):** módulo separado para diagnósticos de rede, validação de origem HTTPS, capacidades do dispositivo e inspeção de playlists M3U.
- **Android Mobile / Android TV / Google TV / TV Box (`native/android-capacitor`):** APK universal via Capacitor 8 (`minSdk 24`, `targetSdk 36`) + AndroidX Media3 (`1.11.2`) em `Activity` fullscreen dedicada (`SurfaceView`).
- **Custo operacional adicional:** R$ 0.
