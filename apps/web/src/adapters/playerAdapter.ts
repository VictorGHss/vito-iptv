import { Capacitor } from '@capacitor/core';
import Hls, { type ErrorData } from 'hls.js';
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
  setLowMemoryProfile(enabled: boolean): void;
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
 * Classifica falhas do HLS.js na taxonomia unificada R04 (espelhada no Android Media3):
 * rede, CORS, codecs, autenticação, DRM e indisponibilidade.
 */
export function classifyHlsError(
  data: Pick<ErrorData, 'type' | 'details' | 'response'>,
  channelId: string,
): PlayerError {
  const status = data.response?.code ?? null;
  const details = String(data.details ?? '');

  if (details.toLowerCase().includes('keysystem') || data.type === Hls.ErrorTypes.KEY_SYSTEM_ERROR) {
    return {
      code: 'DRM_PROTECTED',
      message: 'Esta transmissão exige proteção DRM não disponível neste player.',
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'O Vito IPTV não contorna DRM. Utilize o aplicativo ou portal oficial da emissora.',
    };
  }

  if (status === 401) {
    return {
      code: 'AUTH_REQUIRED',
      message: `Acesso negado pelo servidor (HTTP ${status}). Autenticação ou assinatura necessária.`,
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Verifique sua autorização no provedor ou acesse pelo serviço oficial.',
    };
  }

  if (status === 403) {
    return {
      code: 'SOURCE_UNAVAILABLE',
      message: 'O servidor recusou o acesso à transmissão (HTTP 403).',
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Consulte as condições de acesso do provedor ou utilize o portal oficial.',
    };
  }

  if (status === 404 || status === 410 || (status !== null && status >= 500)) {
    return {
      code: 'SOURCE_UNAVAILABLE',
      message: `Transmissão indisponível no servidor de origem (HTTP ${status}).`,
      recoverable: true,
      channelId,
      httpStatus: status,
      suggestion: 'O sinal pode estar temporariamente fora do ar. Tente novamente em instantes.',
    };
  }

  if (details.toLowerCase().includes('timeout')) {
    return {
      code: 'NETWORK_TIMEOUT',
      message: 'Tempo limite esgotado ao aguardar resposta da transmissão.',
      recoverable: true,
      channelId,
      httpStatus: status,
      suggestion: 'Verifique sua conexão de rede e tente reconectar.',
    };
  }

  if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
    if (status === 0 || status === null) {
      return {
        code: 'NETWORK_ERROR',
        message: 'Falha ao conectar à origem. O navegador não informou se houve bloqueio de CORS.',
        recoverable: true,
        channelId,
        httpStatus: status,
        suggestion:
          'Verifique a conexão. Para confirmar CORS, consulte o diagnóstico de rede do navegador.',
      };
    }
    return {
      code: 'NETWORK_ERROR',
      message: `Erro de rede ao carregar a transmissão (${details}).`,
      recoverable: true,
      channelId,
      httpStatus: status,
      suggestion: 'Verifique a conexão de internet e tente novamente.',
    };
  }

  if (
    data.type === Hls.ErrorTypes.MEDIA_ERROR ||
    details.toLowerCase().includes('codec') ||
    details.toLowerCase().includes('buffer')
  ) {
    return {
      code: 'CODEC_UNSUPPORTED',
      message: `Codec de áudio ou vídeo incompatível com este navegador/aparelho (${details}).`,
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Experimente reproduzir no app Android/TV Box com decodificação Media3.',
    };
  }

  return {
    code: 'UNKNOWN',
    message: `Falha inesperada na reprodução (${details || 'erro desconhecido'}).`,
    recoverable: true,
    channelId,
    httpStatus: status,
    suggestion: 'Tente recarregar o canal ou escolher outra transmissão.',
  };
}

/**
 * Detecta se a referência de mídia deve ser reproduzida diretamente pelo `<video>` HTML5
 * (MP4/WebM autorizados) em vez de ser encaminhada ao HLS.js.
 */
export function isDirectVideoStream(
  stream: Pick<MediaStreamRef, 'streamUrl' | 'mimeType'>,
): boolean {
  if (stream.mimeType === 'video/mp4' || stream.mimeType === 'video/webm') return true;
  if (stream.mimeType === 'application/x-mpegURL' || stream.mimeType === 'video/mp2t') return false;
  try {
    const path = new URL(stream.streamUrl).pathname.toLowerCase();
    return path.endsWith('.mp4') || path.endsWith('.m4v') || path.endsWith('.webm');
  } catch {
    return false;
  }
}

function readDurationMs(video: HTMLVideoElement): number | null {
  return Number.isFinite(video.duration) && video.duration > 0
    ? Math.round(video.duration * 1000)
    : null;
}

function mapNativeMediaError(
  video: HTMLVideoElement,
  channelId: string,
  formatLabel: string,
): PlayerError {
  const mediaErrCode = video.error?.code ?? 0;
  if (mediaErrCode === 3 || mediaErrCode === 4) {
    return {
      code: 'CODEC_UNSUPPORTED',
      message: `Formato ou codec de vídeo não suportado pelo player ${formatLabel}.`,
      recoverable: false,
      channelId,
      suggestion: 'Teste no app Android/TV Box (Media3) ou em navegador compatível.',
    };
  }
  return {
    code: 'SOURCE_UNAVAILABLE',
    message: `Não foi possível carregar a transmissão no player ${formatLabel}.`,
    recoverable: true,
    channelId,
    suggestion: 'Verifique a conexão de rede ou tente novamente.',
  };
}

/**
 * Adaptador unificado R04/R08 do PlayerPort:
 * - Android APK / Android TV / TV Box: delega ao VitoMedia3Plugin (Media3 1.11.2 fullscreen).
 * - Web / Mobile Browser / Smart TV: HLS.js com perfil low-RAM, MP4/WebM direto, seek e retomada VOD.
 */
export function createUnifiedPlayerAdapter(): UnifiedPlayerController {
  const isNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  let allowlist: readonly ApprovedChannelOrigin[] = [];
  let lowMemoryProfile = false;
  let snapshot: PlayerStateSnapshot = { ...INITIAL_SNAPSHOT };
  let videoEl: HTMLVideoElement | null = null;
  let hlsInstance: Hls | null = null;
  let pendingStream: MediaStreamRef | null = null;
  let playbackGeneration = 0;
  let playbackWatchdog: ReturnType<typeof setTimeout> | null = null;
  let lastProgressEmitAt = 0;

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

  const clearPlaybackWatchdog = () => {
    if (playbackWatchdog) clearTimeout(playbackWatchdog);
    playbackWatchdog = null;
  };

  const destroyWebHls = () => {
    playbackGeneration += 1;
    lastProgressEmitAt = 0;
    clearPlaybackWatchdog();
    const previous = hlsInstance;
    hlsInstance = null;
    if (previous) {
      previous.destroy();
    }
    if (videoEl) {
      videoEl.onplaying = null;
      videoEl.onwaiting = null;
      videoEl.onpause = null;
      videoEl.onended = null;
      videoEl.onerror = null;
      videoEl.onloadedmetadata = null;
      videoEl.ontimeupdate = null;
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    }
  };

  const startWebPlayback = (stream: MediaStreamRef, v: HTMLVideoElement) => {
    destroyWebHls();
    const generation = playbackGeneration;
    v.muted = snapshot.isMuted;
    v.volume = snapshot.volume;

    let pendingStartSec =
      !stream.isLive &&
      typeof stream.startPositionMs === 'number' &&
      Number.isFinite(stream.startPositionMs) &&
      stream.startPositionMs > 0
        ? stream.startPositionMs / 1000
        : null;

    const isCurrent = () => generation === playbackGeneration && videoEl === v;
    const reportPlayFailure = (error: unknown) => {
      if (!isCurrent()) return;
      clearPlaybackWatchdog();
      const blocked = error instanceof DOMException && error.name === 'NotAllowedError';
      const message = blocked
        ? 'O navegador bloqueou o início automático. Use Reproduzir no controle do vídeo para continuar.'
        : `O navegador não conseguiu iniciar o vídeo${error instanceof Error ? ` (${error.message})` : ''}.`;
      emitState({ ...snapshot, state: 'paused', channelId: stream.channelId });
      emitError({
        code: 'UNKNOWN',
        message,
        recoverable: true,
        channelId: stream.channelId,
        suggestion: 'A reprodução só começa após uma ação explícita quando o navegador exige interação.',
      });
    };
    const requestPlayback = () => {
      void v.play().catch(reportPlayFailure);
    };

    playbackWatchdog = setTimeout(() => {
      if (!isCurrent() || snapshot.channelId !== stream.channelId || snapshot.state === 'playing') return;
      emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
      emitError({
        code: 'NETWORK_TIMEOUT',
        message: 'A transmissão não começou dentro do tempo esperado.',
        recoverable: true,
        channelId: stream.channelId,
        suggestion: 'Verifique a origem e tente novamente. O navegador pode bloquear CORS ou a origem pode estar indisponível.',
      });
    }, 20_000);

    v.onloadedmetadata = () => {
      if (!isCurrent()) return;
      const durationMs = readDurationMs(v);
      if (pendingStartSec !== null) {
        const targetSec =
          durationMs !== null && durationMs > 0
            ? Math.min(pendingStartSec, Math.max(0, durationMs / 1000 - 1))
            : pendingStartSec;
        pendingStartSec = null;
        if (targetSec > 0) {
          try {
            v.currentTime = targetSec;
          } catch {
            // Navegador pode ignorar seek antes do buffer inicial estar disponível
          }
        }
      }
      emitState({
        ...snapshot,
        channelId: stream.channelId,
        positionMs: Math.round((v.currentTime || 0) * 1000),
        durationMs,
      });
    };

    v.ontimeupdate = () => {
      if (!isCurrent()) return;
      const now = Date.now();
      if (now - lastProgressEmitAt < 2000) return;
      lastProgressEmitAt = now;
      emitState({
        ...snapshot,
        channelId: stream.channelId,
        positionMs: Math.round((v.currentTime || 0) * 1000),
        durationMs: readDurationMs(v),
      });
    };

    v.onplaying = () => {
      if (!isCurrent()) return;
      clearPlaybackWatchdog();
      lastProgressEmitAt = Date.now();
      emitState({
        ...snapshot,
        state: 'playing',
        channelId: stream.channelId,
        positionMs: Math.round((v.currentTime || 0) * 1000),
        durationMs: readDurationMs(v),
      });
    };
    v.onwaiting = () => {
      if (isCurrent()) emitState({ ...snapshot, state: 'buffering', channelId: stream.channelId });
    };
    v.onpause = () => {
      if (isCurrent() && snapshot.state === 'playing') {
        emitState({
          ...snapshot,
          state: 'paused',
          channelId: stream.channelId,
          positionMs: Math.round((v.currentTime || 0) * 1000),
          durationMs: readDurationMs(v),
        });
      }
    };
    v.onended = () => {
      if (isCurrent()) {
        emitState({
          ...snapshot,
          state: 'ended',
          channelId: stream.channelId,
          positionMs: Math.round((v.currentTime || 0) * 1000),
          durationMs: readDurationMs(v),
        });
      }
    };

    if (isDirectVideoStream(stream)) {
      v.onerror = () => {
        if (!isCurrent()) return;
        clearPlaybackWatchdog();
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError(mapNativeMediaError(v, stream.channelId, 'HTML5 nativo'));
      };
      v.src = stream.streamUrl;
      requestPlayback();
      return;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        lowLatencyMode: false,
        enableWorker: true,
        capLevelToPlayerSize: lowMemoryProfile,
        backBufferLength: lowMemoryProfile ? 10 : 30,
        maxBufferLength: lowMemoryProfile ? 12 : 25,
        maxMaxBufferLength: lowMemoryProfile ? 18 : 45,
        manifestLoadingTimeOut: 12000,
        fragLoadingTimeOut: 15000,
      });
      hlsInstance = hls;
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (isCurrent() && hlsInstance === hls && data.fatal) {
          clearPlaybackWatchdog();
          emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
          emitError(classifyHlsError(data, stream.channelId));
        }
      });
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (isCurrent() && hlsInstance === hls) requestPlayback();
      });
      hls.loadSource(stream.streamUrl);
    } else if (typeof v.canPlayType === 'function' && v.canPlayType('application/vnd.apple.mpegurl')) {
      v.onerror = () => {
        if (!isCurrent()) return;
        clearPlaybackWatchdog();
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError(mapNativeMediaError(v, stream.channelId, 'HLS nativo'));
      };
      v.src = stream.streamUrl;
      requestPlayback();
    } else {
      emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
      emitError({
        code: 'CODEC_UNSUPPORTED',
        message: 'Navegador sem suporte a MSE (HLS.js) ou HLS nativo.',
        recoverable: false,
        channelId: stream.channelId,
        suggestion: 'Utilize um navegador moderno ou o APK Android/TV Box do Vito IPTV.',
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

    setLowMemoryProfile(enabled: boolean): void {
      lowMemoryProfile = enabled;
    },

    attachVideoElement(video: HTMLVideoElement | null): void {
      if (video === videoEl) return;
      if (videoEl) {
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
      const sourceType = stream.sourceType ?? 'builtin_catalog';
      const check = validateStreamUrl(stream.channelId, stream.streamUrl, allowlist, sourceType);
      if (!check.ok) {
        pendingStream = null;
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError(check.error);
        throw new Error(`${check.error.code}: ${check.error.message}`);
      }

      if (isNative) {
        await VitoMedia3.play({
          channelId: stream.channelId,
          itemId: stream.itemId,
          title: stream.title,
          streamUrl: stream.streamUrl,
          isLive: stream.isLive,
          mediaKind: stream.mediaKind,
          sourceType,
          mimeType: stream.mimeType,
          startPositionMs: stream.startPositionMs,
          posterUrl: stream.posterUrl,
          subtitleUrls: stream.subtitleUrls,
          addonId: stream.addonId,
          lowMemoryProfile,
        });
        return;
      }

      emitState({
        ...snapshot,
        state: 'preparing',
        channelId: stream.channelId,
        positionMs: !stream.isLive && stream.startPositionMs ? Math.max(0, Math.round(stream.startPositionMs)) : 0,
        durationMs: null,
      });

      if (!videoEl) {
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
      const video = videoEl;
      const generation = playbackGeneration;
      if (!video) return;
      try {
        await video.play();
      } catch (error) {
        if (generation !== playbackGeneration || video !== videoEl) return;
        const channelId = snapshot.channelId;
        if (channelId) {
          const blocked = error instanceof DOMException && error.name === 'NotAllowedError';
          emitState({ ...snapshot, state: 'paused', channelId });
          emitError({
            code: 'UNKNOWN',
            message: blocked
              ? 'O navegador bloqueou a reprodução automática. Pressione Reproduzir no vídeo.'
              : `Não foi possível retomar o vídeo${error instanceof Error ? ` (${error.message})` : ''}.`,
            recoverable: true,
            channelId,
            suggestion: 'Use os controles do vídeo ou tente novamente.',
          });
        }
      }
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

    async seek(positionMs: number): Promise<void> {
      const clampedMs = Number.isFinite(positionMs) ? Math.max(0, Math.round(positionMs)) : 0;
      if (isNative) {
        if (typeof VitoMedia3.seek === 'function') {
          await VitoMedia3.seek({ positionMs: clampedMs });
        }
        return;
      }
      if (!videoEl) return;
      const durationMs = readDurationMs(videoEl);
      const boundedMs = durationMs !== null ? Math.min(clampedMs, durationMs) : clampedMs;
      videoEl.currentTime = boundedMs / 1000;
      emitState({
        ...snapshot,
        positionMs: boundedMs,
        durationMs: durationMs ?? snapshot.durationMs,
      });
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
