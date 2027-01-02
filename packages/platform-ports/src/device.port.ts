/**
 * Contrato de detecção de dispositivo e capacidades reais (R01.2 / R02).
 */

export type RuntimePlatform = 'web' | 'ios-pwa' | 'android-apk';
export type FormFactor = 'desktop' | 'mobile' | 'tv';
export type InputMode = 'pointer' | 'touch' | 'dpad';

export interface HardwareDecoderSupport {
  readonly avcH264: boolean;
  readonly hevcH265: boolean;
  readonly vp9: boolean;
  readonly av1: boolean;
}

export interface DeviceCapabilities {
  readonly platform: RuntimePlatform;
  readonly formFactor: FormFactor;
  readonly primaryInput: InputMode;
  readonly isTelevisionUiMode: boolean;
  readonly manualTvModeEnabled: boolean;
  readonly hasTouchscreen: boolean;
  readonly isLowRamDevice: boolean;
  readonly totalMemoryMb?: number;
  readonly availableMemoryMb?: number;
  readonly screenWidthPx: number;
  readonly screenHeightPx: number;
  readonly supportsNativeMedia3: boolean;
  readonly androidApiLevel?: number;
  readonly webViewMajorVersion?: number;
  readonly hardwareDecoders?: HardwareDecoderSupport;
  readonly recommendedMaxVideoHeight?: number;
}

export interface DevicePort {
  /** Retorna as capacidades reais detectadas no ambiente atual. */
  getCapabilities(): Promise<DeviceCapabilities>;
  /** Permite forçar ou desativar o modo TV manualmente (TV Boxes genéricas). */
  setManualTvMode(enabled: boolean): Promise<DeviceCapabilities>;
  /** Escuta alterações de modo de entrada (ex.: D-pad vs. air-mouse). */
  onInputModeChange(listener: (mode: InputMode) => void): () => void;
}
