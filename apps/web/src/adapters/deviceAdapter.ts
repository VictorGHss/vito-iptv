import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  DeviceCapabilities,
  DevicePort,
  InputMode,
  VitoMedia3Plugin,
} from '../../../../packages/platform-ports/src/index.js';

export const VitoMedia3 = registerPlugin<VitoMedia3Plugin>('VitoMedia3');

const MANUAL_TV_STORAGE_KEY = 'vito_iptv_manual_tv_mode';

function isIosUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

function readWebManualTvMode(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'tv') return true;
    return window.localStorage.getItem(MANUAL_TV_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Implementação hexagonal do DevicePort:
 * - No APK Android: consulta capacidades reais via VitoMedia3.getDeviceCapabilities().
 * - Na Web / iOS PWA: detecta viewport, ponteiro e override manual/?mode=tv.
 */
export function createDeviceAdapter(): DevicePort {
  return {
    async getCapabilities(): Promise<DeviceCapabilities> {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        try {
          return await VitoMedia3.getDeviceCapabilities();
        } catch {
          // Fallback seguro caso o plugin não responda
        }
      }

      const manualTv = readWebManualTvMode();
      const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
      const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const height = typeof window !== 'undefined' ? window.innerHeight : 720;
      const isIos = isIosUserAgent();

      const formFactor = manualTv ? 'tv' : coarse || width < 768 ? 'mobile' : 'desktop';
      const primaryInput: InputMode = manualTv ? 'dpad' : coarse ? 'touch' : 'pointer';

      return {
        platform: isIos ? 'ios-pwa' : 'web',
        formFactor,
        primaryInput,
        isTelevisionUiMode: false,
        manualTvModeEnabled: manualTv,
        hasTouchscreen: Boolean(coarse || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)),
        isLowRamDevice: false,
        screenWidthPx: width,
        screenHeightPx: height,
        supportsNativeMedia3: false,
      };
    },

    async setManualTvMode(enabled: boolean): Promise<DeviceCapabilities> {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        return VitoMedia3.setManualTvMode({ enabled });
      }
      try {
        window.localStorage.setItem(MANUAL_TV_STORAGE_KEY, enabled ? '1' : '0');
      } catch {
        // Ignora ambientes sem localStorage
      }
      return this.getCapabilities();
    },

    onInputModeChange(listener: (mode: InputMode) => void): () => void {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        let handlePromise = VitoMedia3.addListener('inputModeChanged', (e) => listener(e.mode));
        return () => {
          handlePromise.then((h) => h.remove()).catch(() => {});
        };
      }
      const onKey = (e: KeyboardEvent) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) {
          listener('dpad');
        }
      };
      const onPointer = () => listener('pointer');
      window.addEventListener('keydown', onKey);
      window.addEventListener('pointermove', onPointer, { passive: true });
      return () => {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('pointermove', onPointer);
      };
    },
  };
}
