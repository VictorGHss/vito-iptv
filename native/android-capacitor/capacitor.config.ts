import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.vito.iptv',
  appName: 'Vito IPTV',
  webDir: 'www-staging',
  server: {
    // Carrega estritamente os assets estáticos empacotados localmente no APK
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
