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

export type HlsErrorInput = Pick<ErrorData, 'type' | 'details' | 'response'> &
  Partial<Pick<ErrorData, 'reason' | 'networkDetails' | 'error'>>;

const GEO_KEYWORD_REGEX =
  /(?:^|[^a-z])geo(?:[^a-z]|$)|geoblock|georestricted|region|country|territory|not available in your|blocked in your/i;

const AUTH_KEYWORD_REGEX =
  /login|unauthorized|subscription|paywall|entitlement|token required|sign in/i;

const NON_RETRYABLE_HTTP_STATUSES = new Set([401, 403, 404, 410, 451]);

const MAX_RAW_REASON_LENGTH = 240;

/**
 * Sanitiza mensagens técnicas antes de anexá-las em `rawReason`, removendo query strings,
 * fragmentos e possíveis credenciais/tokens em linha.
 */
export function sanitizeRawReason(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  cleaned = cleaned.replace(/https?:\/\/[^\s"'<>]+/gi, (match) => {
    try {
      const parsed = new URL(match);
      return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch {
      return match.split(/[?#]/)[0] ?? match;
    }
  });
  cleaned = cleaned.replace(/([?&])(token|sig|signature|key|auth|access_token)=[^&\s]*/gi, '$1$2=[redacted]');
  cleaned = cleaned.replace(/\bauthorization\s*[:=]\s*(?:(?:bearer|basic)\s+)?[^\s,;]+/gi, 'authorization=[redacted]');
  cleaned = cleaned.replace(/\b(bearer|basic)\s+[^\s,;]+/gi, '$1 [redacted]');
  cleaned = cleaned.replace(/\b(token|sig|signature|access_token)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  if (!cleaned) return null;
  return cleaned.length > MAX_RAW_REASON_LENGTH
    ? `${cleaned.slice(0, MAX_RAW_REASON_LENGTH)}…`
    : cleaned;
}

function isErrorWithName(error: unknown, name: string): boolean {
  if (!error) return false;
  if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === name) {
    return true;
  }
  return typeof error === 'object' && (error as { name?: unknown }).name === name;
}

export function isAbortError(error: unknown): boolean {
  if (isErrorWithName(error, 'AbortError')) return true;
  if (typeof error === 'object' && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && /aborted/i.test(message)) return true;
  }
  if (typeof error === 'string' && /aborted/i.test(error)) return true;
  return false;
}

function isNotAllowedError(error: unknown): boolean {
  return isErrorWithName(error, 'NotAllowedError');
}

function extractHeaderValue(networkDetails: unknown, headerName: string): string | null {
  if (!networkDetails || typeof networkDetails !== 'object') return null;
  const target = headerName.toLowerCase();
  const candidate = networkDetails as {
    headers?: unknown;
    getResponseHeader?: (name: string) => string | null;
  };

  if (typeof candidate.getResponseHeader === 'function') {
    try {
      const value = candidate.getResponseHeader(headerName);
      if (value && value.trim()) return value.trim();
    } catch {
      // XHR pode lançar caso não esteja em estado adequado para ler headers
    }
  }

  const headers = candidate.headers;
  if (headers && typeof headers === 'object') {
    const withGet = headers as { get?: (name: string) => string | null };
    if (typeof withGet.get === 'function') {
      try {
        const value = withGet.get(headerName);
        if (value && value.trim()) return value.trim();
      } catch {
        // Ignora implementação incompatível de Headers
      }
    } else {
      for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
        if (key.toLowerCase() === target && typeof value === 'string' && value.trim()) {
          return value.trim();
        }
      }
    }
  }

  return null;
}

function collectResponseHeaderText(networkDetails: unknown): string {
  if (!networkDetails || typeof networkDetails !== 'object') return '';
  const values: string[] = [];
  const candidate = networkDetails as {
    headers?: unknown;
    getAllResponseHeaders?: () => string;
  };

  if (typeof candidate.getAllResponseHeaders === 'function') {
    try {
      const raw = candidate.getAllResponseHeaders();
      if (raw && raw.trim()) values.push(raw.slice(0, 2048));
    } catch {
      // Ignora falha ao ler headers do XHR
    }
  } else if (candidate.headers && typeof candidate.headers === 'object') {
    const headersObj = candidate.headers as {
      forEach?: (cb: (value: string, key: string) => void) => void;
    };
    if (typeof headersObj.forEach === 'function') {
      try {
        headersObj.forEach((value, key) => {
          if (typeof value === 'string') values.push(`${key}: ${value}`);
        });
      } catch {
        // Ignora falha ao iterar Headers
      }
    } else {
      for (const [key, value] of Object.entries(candidate.headers as Record<string, unknown>)) {
        if (typeof value === 'string') values.push(`${key}: ${value}`);
      }
    }
  }

  return values.join('\n').slice(0, 2048);
}

function buildErrorSearchContext(data: HlsErrorInput): {
  searchText: string;
  rawReason: string | null;
  wwwAuthenticate: string | null;
} {
  const details = String(data.details ?? '');
  const responseText = typeof data.response?.text === 'string' ? data.response.text : '';
  const responseDataText =
    typeof data.response?.data === 'string' ? data.response.data.slice(0, 2048) : '';
  const reasonText = typeof data.reason === 'string' ? data.reason : '';
  const errorMsg = data.error instanceof Error ? data.error.message : '';
  const wwwAuthenticate = extractHeaderValue(data.networkDetails, 'www-authenticate');
  const headerText = collectResponseHeaderText(data.networkDetails);

  const searchText = [responseText, responseDataText, reasonText, errorMsg, headerText]
    .filter(Boolean)
    .join(' ');

  const rawReason = sanitizeRawReason(
    [details, responseText, reasonText, errorMsg].filter(Boolean).join(' | '),
  );

  return { searchText, rawReason, wwwAuthenticate };
}

/**
 * Classifica falhas do HLS.js na taxonomia unificada R09 (espelhada no Android Media3):
 * rede, timeout, formato incompatível, codec, acesso negado (403 genérico),
 * restrição regional (451 / 403 geo), autenticação (401 / 403 com desafio),
 * abort e DRM.
 */
export function classifyHlsError(data: HlsErrorInput, channelId: string): PlayerError {
  const status = data.response?.code ?? null;
  const details = String(data.details ?? '');
  const detailsLower = details.toLowerCase();
  const { searchText, rawReason, wwwAuthenticate } = buildErrorSearchContext(data);

  if (detailsLower.includes('keysystem') || data.type === Hls.ErrorTypes.KEY_SYSTEM_ERROR) {
    return {
      code: 'DRM_PROTECTED',
      message: 'Esta transmissão exige proteção DRM não disponível neste player.',
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'O Vito IPTV não contorna DRM. Utilize o aplicativo ou portal oficial da emissora.',
      rawReason,
    };
  }

  if (
    isAbortError(data.error) ||
    detailsLower.includes('abort') ||
    (typeof data.reason === 'string' && /aborted/i.test(data.reason))
  ) {
    return {
      code: 'PLAYBACK_ABORTED',
      message: 'Reprodução cancelada ou interrompida antes de iniciar.',
      recoverable: true,
      channelId,
      httpStatus: status,
      suggestion: 'Toque em Reproduzir ou tente selecionar o canal novamente.',
      rawReason,
    };
  }

  if (status === 401) {
    return {
      code: 'AUTH_REQUIRED',
      message: 'Autenticação exigida pelo servidor (HTTP 401).',
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Verifique sua autorização no provedor ou acesse pelo serviço oficial.',
      rawReason,
    };
  }

  if (status === 451 || (status === 403 && GEO_KEYWORD_REGEX.test(searchText))) {
    return {
      code: 'GEO_BLOCKED',
      message: 'Transmissão com restrição regional no servidor de origem.',
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Este conteúdo não está disponível para a sua região segundo o servidor de origem.',
      rawReason,
    };
  }

  if (status === 403) {
    if (wwwAuthenticate || AUTH_KEYWORD_REGEX.test(searchText)) {
      return {
        code: 'AUTH_REQUIRED',
        message: 'Autenticação exigida pelo servidor (HTTP 403).',
        recoverable: false,
        channelId,
        httpStatus: status,
        suggestion: 'Verifique sua autorização no provedor ou acesse pelo serviço oficial.',
        rawReason,
      };
    }
    return {
      code: 'ACCESS_DENIED',
      message:
        'Acesso recusado pelo servidor de origem (HTTP 403). Isso não comprova exigência de assinatura.',
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion:
        'O servidor recusou a solicitação (CDN/WAF/referer/hotlink). Tente abrir no portal oficial da emissora.',
      rawReason,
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
      rawReason,
    };
  }

  if (detailsLower.includes('timeout')) {
    return {
      code: 'NETWORK_TIMEOUT',
      message: 'Tempo limite esgotado ao aguardar resposta da transmissão.',
      recoverable: true,
      channelId,
      httpStatus: status,
      suggestion: 'Verifique sua conexão de rede e tente reconectar.',
      rawReason,
    };
  }

  if (
    details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR ||
    details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR ||
    detailsLower === 'manifestincompatiblecodecserror' ||
    detailsLower === 'manifestparsingerror'
  ) {
    return {
      code: 'FORMAT_UNSUPPORTED',
      message: `Formato ou manifesto da transmissão incompatível com este player (${details}).`,
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Experimente reproduzir no app Android/TV Box (Media3) ou no portal oficial.',
      rawReason,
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
        rawReason,
      };
    }
    return {
      code: 'NETWORK_ERROR',
      message: `Erro de rede ao carregar a transmissão (${details}).`,
      recoverable: true,
      channelId,
      httpStatus: status,
      suggestion: 'Verifique a conexão de internet e tente novamente.',
      rawReason,
    };
  }

  if (
    data.type === Hls.ErrorTypes.MEDIA_ERROR ||
    detailsLower.includes('codec') ||
    detailsLower.includes('buffer')
  ) {
    return {
      code: 'CODEC_UNSUPPORTED',
      message: `Codec de áudio ou vídeo incompatível com este navegador/aparelho (${details}).`,
      recoverable: false,
      channelId,
      httpStatus: status,
      suggestion: 'Experimente reproduzir no app Android/TV Box com decodificação Media3.',
      rawReason,
    };
  }

  return {
    code: 'UNKNOWN',
    message: `Falha inesperada na reprodução (${details || 'erro desconhecido'}).`,
    recoverable: true,
    channelId,
    httpStatus: status,
    suggestion: 'Tente recarregar o canal ou escolher outra transmissão.',
    rawReason,
  };
}

/**
 * Decide se devemos preferir HLS nativo do `<video>` em vez de HLS.js:
 * - Retorna `true` em iOS/iPadOS (incluindo modo desktop via `maxTouchPoints > 1`) e Safari WebKit
 *   sem Chrome/Chromium/CriOS/FxiOS/EdgiOS/Firefox/Android.
 * - Mantém HLS.js em Chrome/Firefox/Edge desktop e Android WebView.
 */
export function shouldPreferNativeHls(
  video: Pick<HTMLVideoElement, 'canPlayType'> | null | undefined,
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0,
  vendor: string = typeof navigator !== 'undefined' ? navigator.vendor ?? '' : '',
): boolean {
  if (!video || typeof video.canPlayType !== 'function') return false;
  if (video.canPlayType('application/vnd.apple.mpegurl') === '') return false;
  if (/Google/i.test(vendor || '')) return false;

  const ua = userAgent || '';
  if (/Chrome|Chromium|CriOS|FxiOS|EdgiOS|Firefox|Android/i.test(ua)) {
    return false;
  }

  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) || (maxTouchPoints > 1 && /Macintosh/i.test(ua));
  const isSafari = /Safari/i.test(ua);

  return isIosDevice || isSafari;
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
  const rawReason = sanitizeRawReason(
    video.error?.message || (mediaErrCode > 0 ? `HTMLMediaError code ${mediaErrCode}` : null),
  );

  if (mediaErrCode === 1) {
    return {
      code: 'PLAYBACK_ABORTED',
      message: 'Reprodução cancelada ou interrompida antes de iniciar.',
      recoverable: true,
      channelId,
      suggestion: 'Toque em Reproduzir ou tente selecionar o canal novamente.',
      rawReason,
    };
  }

  if (mediaErrCode === 3) {
    return {
      code: 'CODEC_UNSUPPORTED',
      message: `Codec de áudio ou vídeo incompatível no player ${formatLabel}.`,
      recoverable: false,
      channelId,
      suggestion: 'Teste no app Android/TV Box (Media3) ou em navegador compatível.',
      rawReason,
    };
  }

  if (mediaErrCode === 4) {
    return {
      code: 'FORMAT_UNSUPPORTED',
      message: `Formato de transmissão não suportado pelo player ${formatLabel}.`,
      recoverable: false,
      channelId,
      suggestion: 'Teste no app Android/TV Box (Media3) ou no portal oficial da emissora.',
      rawReason,
    };
  }

  return {
    code: 'SOURCE_UNAVAILABLE',
    message: `Não foi possível carregar a transmissão no player ${formatLabel}.`,
    recoverable: true,
    channelId,
    suggestion: 'Verifique a conexão de rede ou tente novamente.',
    rawReason,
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

  const clearVideoEventHandlers = (video: HTMLVideoElement) => {
    video.onplaying = null;
    video.onwaiting = null;
    video.onpause = null;
    video.onended = null;
    video.onerror = null;
    video.onloadedmetadata = null;
    video.oncanplay = null;
    video.ontimeupdate = null;
  };

  const ensureInlinePlaybackAttrs = (video: HTMLVideoElement) => {
    video.playsInline = true;
    if (typeof video.setAttribute === 'function') {
      video.setAttribute('webkit-playsinline', 'true');
    }
  };

  const teardownWebSession = (releaseMediaElement: boolean) => {
    playbackGeneration += 1;
    lastProgressEmitAt = 0;
    clearPlaybackWatchdog();
    const previous = hlsInstance;
    hlsInstance = null;
    if (previous) {
      previous.destroy();
    }
    if (videoEl) {
      clearVideoEventHandlers(videoEl);
      if (releaseMediaElement) {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      }
    }
  };

  const attachNativeSrcPlayback = (
    v: HTMLVideoElement,
    stream: MediaStreamRef,
    formatLabel: string,
    isCurrent: () => boolean,
    requestPlayback: () => void,
  ) => {
    v.onerror = () => {
      if (!isCurrent()) return;
      clearPlaybackWatchdog();
      emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
      emitError(mapNativeMediaError(v, stream.channelId, formatLabel));
    };
    v.src = stream.streamUrl;
    requestPlayback();
  };

  const startWebPlayback = (stream: MediaStreamRef, v: HTMLVideoElement) => {
    // Nunca chamar v.load() imediatamente antes de atribuir v.src na troca de canal;
    // apenas incrementar geração, destruir HLS anterior e limpar listeners.
    teardownWebSession(false);
    const generation = playbackGeneration;
    ensureInlinePlaybackAttrs(v);
    v.muted = snapshot.isMuted;
    v.volume = snapshot.volume;

    let abortRetried = false;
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
      if (isAbortError(error)) {
        if (!abortRetried) {
          abortRetried = true;
          requestPlayback();
          return;
        }
        clearPlaybackWatchdog();
        emitState({ ...snapshot, state: 'paused', channelId: stream.channelId });
        emitError({
          code: 'PLAYBACK_ABORTED',
          message: 'Reprodução cancelada ou interrompida antes de iniciar.',
          recoverable: true,
          channelId: stream.channelId,
          suggestion: 'Toque em Reproduzir ou tente selecionar o canal novamente.',
          rawReason: sanitizeRawReason(error instanceof Error ? error.message : String(error)),
        });
        return;
      }

      clearPlaybackWatchdog();
      if (isNotAllowedError(error)) {
        emitState({ ...snapshot, state: 'paused', channelId: stream.channelId });
        emitError({
          code: 'AUTOPLAY_BLOCKED',
          message: 'Toque em Reproduzir para iniciar com áudio.',
          recoverable: true,
          channelId: stream.channelId,
          suggestion: 'O navegador exige interação do usuário para iniciar a reprodução com áudio.',
          rawReason: sanitizeRawReason(error instanceof Error ? error.message : String(error)),
        });
        return;
      }

      const rawReason = sanitizeRawReason(error instanceof Error ? error.message : String(error));
      const isNotSupported =
        (error instanceof Error && error.name === 'NotSupportedError') ||
        (typeof error === 'object' &&
          error !== null &&
          'name' in error &&
          (error as { name?: unknown }).name === 'NotSupportedError') ||
        (typeof rawReason === 'string' && /no supported source/i.test(rawReason));

      if (isNotSupported) {
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError({
          code: 'FORMAT_UNSUPPORTED',
          message: 'Formato de vídeo não suportado neste navegador.',
          recoverable: false,
          channelId: stream.channelId,
          suggestion: 'Escolha outra fonte disponível, abra o site oficial ou use o app Android.',
          rawReason,
        });
        return;
      }

      emitState({ ...snapshot, state: 'paused', channelId: stream.channelId });
      emitError({
        code: 'UNKNOWN',
        message: `O navegador não conseguiu iniciar o vídeo${rawReason ? ` (${rawReason})` : ''}.`,
        recoverable: true,
        channelId: stream.channelId,
        suggestion: 'Tente novamente ou verifique se o formato é compatível com este navegador.',
        rawReason,
      });
    };

    const requestPlayback = () => {
      if (!isCurrent()) return;
      try {
        const playResult = v.play();
        if (playResult && typeof playResult.catch === 'function') {
          playResult.catch(reportPlayFailure);
        }
      } catch (error) {
        reportPlayFailure(error);
      }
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
      attachNativeSrcPlayback(v, stream, 'HTML5 nativo', isCurrent, requestPlayback);
      return;
    }

    if (shouldPreferNativeHls(v)) {
      attachNativeSrcPlayback(v, stream, 'HLS nativo', isCurrent, requestPlayback);
      return;
    }

    if (Hls.isSupported()) {
      let networkRecoveryAttempts = 0;
      let mediaRecoveryAttempts = 0;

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
        if (!isCurrent() || hlsInstance !== hls || !data.fatal) return;

        const httpStatus = data.response?.code ?? null;
        const details = String(data.details ?? '');
        const detailsLower = details.toLowerCase();
        const isManifestFormatError =
          details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR ||
          details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR ||
          detailsLower === 'manifestincompatiblecodecserror' ||
          detailsLower === 'manifestparsingerror';

        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          !isManifestFormatError &&
          (httpStatus === null || !NON_RETRYABLE_HTTP_STATUSES.has(httpStatus)) &&
          networkRecoveryAttempts < 1
        ) {
          networkRecoveryAttempts += 1;
          hls.startLoad();
          return;
        }

        if (
          data.type === Hls.ErrorTypes.MEDIA_ERROR &&
          !isManifestFormatError &&
          mediaRecoveryAttempts < 1
        ) {
          mediaRecoveryAttempts += 1;
          hls.recoverMediaError();
          return;
        }

        clearPlaybackWatchdog();
        emitState({ ...snapshot, state: 'error', channelId: stream.channelId });
        emitError(classifyHlsError(data, stream.channelId));
      });
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (isCurrent() && hlsInstance === hls) requestPlayback();
      });
      hls.loadSource(stream.streamUrl);
    } else if (typeof v.canPlayType === 'function' && v.canPlayType('application/vnd.apple.mpegurl') !== '') {
      attachNativeSrcPlayback(v, stream, 'HLS nativo', isCurrent, requestPlayback);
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
        teardownWebSession(true);
      }
      videoEl = video;
      if (videoEl) {
        ensureInlinePlaybackAttrs(videoEl);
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
      const targetVideo = videoEl;
      if (!targetVideo) return;
      const generation = playbackGeneration;
      const channelId = snapshot.channelId;
      try {
        await targetVideo.play();
      } catch (error) {
        if (generation !== playbackGeneration || videoEl !== targetVideo) return;
        if (!channelId) return;
        const rawReason = sanitizeRawReason(error instanceof Error ? error.message : String(error));
        if (isAbortError(error)) {
          emitState({ ...snapshot, state: 'paused', channelId });
          emitError({
            code: 'PLAYBACK_ABORTED',
            message: 'Reprodução cancelada ou interrompida antes de iniciar.',
            recoverable: true,
            channelId,
            suggestion: 'Toque em Reproduzir ou tente selecionar o canal novamente.',
            rawReason,
          });
          return;
        }
        if (isNotAllowedError(error)) {
          emitState({ ...snapshot, state: 'paused', channelId });
          emitError({
            code: 'AUTOPLAY_BLOCKED',
            message: 'Toque em Reproduzir para iniciar com áudio.',
            recoverable: true,
            channelId,
            suggestion: 'O navegador exige interação do usuário para iniciar a reprodução com áudio.',
            rawReason,
          });
          return;
        }
        emitState({ ...snapshot, state: 'paused', channelId });
        emitError({
          code: 'UNKNOWN',
          message: `Não foi possível retomar o vídeo${rawReason ? ` (${rawReason})` : ''}.`,
          recoverable: true,
          channelId,
          suggestion: 'Use os controles do vídeo ou tente novamente.',
          rawReason,
        });
      }
    },

    async stop(): Promise<void> {
      const prev = snapshot.channelId;
      pendingStream = null;
      if (isNative) {
        await VitoMedia3.stop();
        return;
      }
      teardownWebSession(true);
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
