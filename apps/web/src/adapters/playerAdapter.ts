import { Capacitor } from '@capacitor/core';
import Hls from 'hls.js';
import type {
  ApprovedChannelOrigin,
  MediaStreamRef,
  PlayerClosedEvent,
  PlayerError,
  PlayerPort,
  PlayerStateSnapshot,
} from '../../../../packages/platform-ports/src/index.js';
import { validateStreamUrl } from '../../../../packages/core/src/index.js';
import { VitoMedia3 } from './deviceAdapter.js';

export interface UnifiedPlayerController extends PlayerPort {
  readonly isNativeMedia3: boolean;
  syncApprovedCatalog(origins: readonly ApprovedChannelOrigin[]): Promise<void>;
  attachVideoElement(video: HTMLVideoElement | null): void;
}

const INITIAL_SNAPSHOT: PlayerStateSnapshot = {
  state: 'idle',
  channelId: null,
  positionMs: 0,
  durationMs: null,
  isMuted: false,
  volume: 1,
};

/**
 * Adaptador unificado do PlayerPort:
 * - No APK Android: usa VitoMedia3Plugin (Media3 1.11.2 fullscreen nativo).
 * - No iOS Safari / Web / Navegadores de TV: usa HLS.js 1.7.5 ou HLS nativo com allowlist HTTPS.
 *
 * Correção R03 (Bug 1): se play() for invocado antes da montagem do <video> no DOM,
 * o stream fica enfileirado em pendingStream e inicia automaticamente ao montar o elemento.
 */
export function createUnifiedPlayerAdapter(): UnifiedPlayerController {
  const isNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  let allowlist: readonly ApprovedChannelOrigin[] = [];
  let snapshot: PlayerStateSnapshot = { ...INITIAL_SNAPSHOT };
  let videoEl: HTMLVideoElement | null = null;
  let hlsInstance: Hls | null = null;
  let pendingStream: MediaStreamRef | null = null;

  const stateListeners = new Set<(s: PlayerStateSnapshot) => void>();
  const errorListeners = new Set<(e: PlayerError) => void>();
  const closedListeners = new Set<(e: PlayerClosedEvent) => void>();

  const emitState = (next: PlayerStateSnapshot) => {
    snapshot = next;
    stateListeners.forEach((fn) => fn(next));
  };
  const emitError = (err: PlayerError) => {
    errorListeners.forEach((fn) => fn(err));
  };
  const emitClosed = (evt: PlayerClosedEvent) => {
    snapshot = { ...INITIAL_SNAPSHOT, isMuted: snapshot.isMuted, volume: snapshot.volume };
    closedListeners.forEach((fn) => fn(evt));
  };

  if (isNative) {
    VitoMedia3.addListener('stateChanged', (s) => emitState(s)).catch(() => {});
    VitoMedia3.addListener('error', (e) => emitError(e)).catch(() => {});
    VitoMedia3.addListener('closed', (c) => emitClosed(c)).catch(() => {});
  }

  const destroyWebHls = () => {
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    if (videoEl) {
      videoEl.onplaying = null;
      videoEl.onwaiting = null;
      videoEl.onpause = null;
      videoEl.onended = null;
      videoEl.onerror = null;
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    }
  };

  const startWebPlayback = (stream: MediaStreamRef, v: HTMLVideoElement) => {
    destroyWebHls();
    v.muted = snapshot.isMuted;
    v.volume = snapshot.volume;

    v.onplaying = () =>
      emitState({
        ...snapshot,
        state: 'playing',
        channelId: stream.channelId,
        positionMs: Math.round((v.currentTime || 0) * 1000),
      });
    v.onwaiting = () => emitState({ ...snapshot, state: 'buffering', channelId: stream.channelId });
    v.onpause = () => {
      if (snapshot.state === 'playing') {
        emitState({ ...snapshot, state: 'paused', channelId: stream.channelId });
      }
    };
    v.onended = () => emitState({ ...snapshot, state: 'ended', channelId: stream.channelId });

    if (Hls.isSupported()) {
      const hls = new Hls({
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 25,
      });
      hlsInstance = hls;
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
          emitError({
            code:
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? 'SOURCE_UNAVAILABLE'
                : 'DECODER_INIT_FAILED',
            message: `Erro HLS.js (${data.details}).`,
            recoverable: false,
            channelId: stream.channelId,
          });
        }
      });
      hls.loadSource(stream.streamUrl);
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        v.play().catch(() => {});
      });
    } else if (typeof v.canPlayType === 'function' && v.canPlayType('application/vnd.apple.mpegurl')) {
      // Caminho nativo iOS Safari / WebKit
      v.onerror = () => {
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError({
          code: 'SOURCE_UNAVAILABLE',
          message: 'Falha ao carregar transmissão no player HLS nativo.',
          recoverable: false,
          channelId: stream.channelId,
        });
      };
      v.src = stream.streamUrl;
      v.play().catch(() => {});
    } else {
      emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
      emitError({
        code: 'DECODER_INIT_FAILED',
        message: 'Navegador sem suporte a MSE ou HLS nativo.',
        recoverable: false,
        channelId: stream.channelId,
      });
    }
  };

  return {
    isNativeMedia3: isNative,

    async syncApprovedCatalog(origins: readonly ApprovedChannelOrigin[]): Promise<void> {
      allowlist = origins;
      if (isNative) {
        await VitoMedia3.setApprovedCatalog({ channels: origins });
      }
    },

    attachVideoElement(video: HTMLVideoElement | null): void {
      if (video === videoEl) return;
      if (!video && videoEl) {
        destroyWebHls();
      }
      videoEl = video;
      if (videoEl) {
        videoEl.muted = snapshot.isMuted;
        videoEl.volume = snapshot.volume;
        if (pendingStream && !isNative) {
          const queued = pendingStream;
          pendingStream = null;
          startWebPlayback(queued, videoEl);
        }
      }
    },

    async play(stream: MediaStreamRef): Promise<void> {
      const check = validateStreamUrl(stream.channelId, stream.streamUrl, allowlist);
      if (!check.ok) {
        pendingStream = null;
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError(check.error);
        throw new Error(`${check.error.code}: ${check.error.message}`);
      }

      if (isNative) {
        await VitoMedia3.play({
          channelId: stream.channelId,
          title: stream.title,
          streamUrl: stream.streamUrl,
          isLive: stream.isLive,
        });
        return;
      }

      emitState({
        ...snapshot,
        state: 'preparing',
        channelId: stream.channelId,
        positionMs: 0,
        durationMs: null,
      });

      if (!videoEl) {
        // Aguarda a montagem do <video> pelo React e inicia automaticamente em attachVideoElement()
        pendingStream = stream;
        return;
      }

      pendingStream = null;
      startWebPlayback(stream, videoEl);
    },

    async pause(): Promise<void> {
      if (isNative) return VitoMedia3.pause();
      videoEl?.pause();
    },

    async resume(): Promise<void> {
      if (isNative) return VitoMedia3.resume();
      await videoEl?.play().catch(() => {});
    },

    async stop(): Promise<void> {
      const prev = snapshot.channelId;
      pendingStream = null;
      if (isNative) {
        await VitoMedia3.stop();
        return;
      }
      destroyWebHls();
      emitClosed({ reason: 'stopped', channelId: prev });
    },

    async setMuted(muted: boolean): Promise<void> {
      if (isNative) {
        await VitoMedia3.setMuted({ muted });
        return;
      }
      if (videoEl) videoEl.muted = muted;
      emitState({ ...snapshot, isMuted: muted });
    },

    async setVolume(volume: number): Promise<void> {
      const clamped = Math.max(0, Math.min(1, volume));
      if (isNative) {
        await VitoMedia3.setVolume({ volume: clamped });
        return;
      }
      if (videoEl) {
        videoEl.volume = clamped;
        videoEl.muted = clamped === 0;
      }
      emitState({ ...snapshot, volume: clamped, isMuted: clamped === 0 });
    },

    async getState(): Promise<PlayerStateSnapshot> {
      if (isNative) return VitoMedia3.getState();
      return snapshot;
    },

    onStateChange(listener: (s: PlayerStateSnapshot) => void): () => void {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },

    onError(listener: (e: PlayerError) => void): () => void {
      errorListeners.add(listener);
      return () => errorListeners.delete(listener);
    },

    onClosed(listener: (e: PlayerClosedEvent) => void): () => void {
      closedListeners.add(listener);
      return () => closedListeners.delete(listener);
    },
  };
}
