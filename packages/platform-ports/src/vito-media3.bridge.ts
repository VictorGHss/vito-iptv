/**
 * Contrato da ponte nativa Capacitor 8 <-> AndroidX Media3 (`VitoMedia3`).
 * Permite ao Codex implementar o adaptador TypeScript sem depender de compilação Android.
 */

import type { DeviceCapabilities, InputMode } from './device.port.js';
import type { RemoteAction } from './navigation.port.js';
import type {
  ApprovedChannelOrigin,
  MediaStreamRef,
  PlayerClosedEvent,
  PlayerError,
  PlayerStateSnapshot,
} from './player.port.js';

export interface BridgeListenerHandle {
  remove(): Promise<void>;
}

export interface Media3SupportResult {
  readonly supported: boolean;
  readonly isTv: boolean;
  readonly isLowRam: boolean;
  readonly androidApiLevel: number;
}

export interface Media3PlayOptions extends MediaStreamRef {
  /** Perfil conservador de buffer forçado quando o dispositivo possui baixa memória. */
  readonly lowMemoryProfile?: boolean;
}

export interface VitoMedia3Plugin {
  /** Verifica suporte nativo do módulo Media3 e flags básicas do dispositivo. */
  isSupported(): Promise<Media3SupportResult>;
  /** Retorna as capacidades completas do dispositivo Android (DevicePort). */
  getDeviceCapabilities(): Promise<DeviceCapabilities>;
  /** Persiste e retorna a preferência manual de modo TV (TV Boxes genéricas). */
  setManualTvMode(options: { enabled: boolean }): Promise<DeviceCapabilities>;
  /** Registra a allowlist de origens aprovadas por channelId vinda do catálogo autorizado. */
  setApprovedCatalog(options: { channels: readonly ApprovedChannelOrigin[] }): Promise<{ count: number }>;

  /** Inicia a reprodução em Activity fullscreen dedicada com SurfaceView e Media3. */
  play(options: Media3PlayOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  seek?(options: { positionMs: number }): Promise<void>;
  setMuted(options: { muted: boolean }): Promise<void>;
  setVolume(options: { volume: number }): Promise<void>;
  getState(): Promise<PlayerStateSnapshot>;

  addListener(
    eventName: 'stateChanged',
    listener: (snapshot: PlayerStateSnapshot) => void,
  ): Promise<BridgeListenerHandle>;
  addListener(
    eventName: 'error',
    listener: (error: PlayerError) => void,
  ): Promise<BridgeListenerHandle>;
  addListener(
    eventName: 'closed',
    listener: (event: PlayerClosedEvent) => void,
  ): Promise<BridgeListenerHandle>;
  addListener(
    eventName: 'remoteAction',
    listener: (event: { action: RemoteAction }) => void,
  ): Promise<BridgeListenerHandle>;
  addListener(
    eventName: 'inputModeChanged',
    listener: (event: { mode: InputMode }) => void,
  ): Promise<BridgeListenerHandle>;
}
