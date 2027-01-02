/**
 * Contrato hexagonal de reprodução de mídia R04 (Web HLS.js <-> AndroidX Media3).
 * Suporta catálogo integrado autorizado e playlists particulares M3U/M3U8 locais do usuário.
 * Não aceita cabeçalhos arbitrários, cookies injetados por JS ou bypass de DRM.
 */

export type PlaybackState =
  | 'idle'
  | 'preparing'
  | 'playing'
  | 'buffering'
  | 'paused'
  | 'ended'
  | 'error';

export type PlayerCloseReason = 'user-back' | 'ended' | 'error' | 'replaced' | 'stopped';

export type StreamSourceType = 'builtin_catalog' | 'user_playlist' | 'addon_stream';

export interface SubtitleTrackRef {
  readonly id: string;
  readonly lang: string;
  readonly label: string;
  readonly url: string;
}

export type PlayerErrorCode =
  | 'INVALID_URL'
  | 'CLEARTEXT_BLOCKED'
  | 'PRIVATE_NETWORK_BLOCKED'
  | 'UNAUTHORIZED_ORIGIN'
  | 'REDIRECT_BLOCKED'
  | 'NETWORK_ERROR'
  | 'NETWORK_TIMEOUT'
  | 'CORS_BLOCKED'
  | 'CODEC_UNSUPPORTED'
  | 'FORMAT_UNSUPPORTED'
  | 'AUTH_REQUIRED'
  | 'ACCESS_DENIED'
  | 'GEO_BLOCKED'
  | 'DRM_PROTECTED'
  | 'SOURCE_UNAVAILABLE'
  | 'PLAYBACK_ABORTED'
  | 'AUTOPLAY_BLOCKED'
  | 'DECODER_INIT_FAILED'
  | 'AUDIO_FOCUS_DENIED'
  | 'UNKNOWN';

export interface PlayerError {
  readonly code: PlayerErrorCode;
  readonly message: string;
  readonly recoverable: boolean;
  readonly channelId?: string | null;
  readonly httpStatus?: number | null;
  readonly suggestion?: string | null;
  readonly rawReason?: string | null;
}

/**
 * Política de origem aprovada associada a um channelId do catálogo integrado.
 */
export interface ApprovedChannelOrigin {
  readonly channelId: string;
  /** Lista de origens HTTPS aprovadas (ex.: ["https://stream3.camara.gov.br"]). */
  readonly allowedOrigins: readonly string[];
  /** Prefixos de caminho opcionais permitidos na origem. */
  readonly allowedPathPrefixes?: readonly string[];
}

/** Referência enxuta ao stream para reprodução unificada em Web (HLS.js / MP4) ou Android (Media3). */
export interface MediaStreamRef {
  readonly channelId: string;
  readonly itemId?: string;
  readonly title: string;
  readonly streamUrl: string;
  readonly isLive: boolean;
  readonly mediaKind?: 'live' | 'movie' | 'series' | 'anime';
  readonly sourceType?: StreamSourceType;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm';
  readonly startPositionMs?: number;
  readonly posterUrl?: string | null;
  readonly subtitleUrls?: readonly SubtitleTrackRef[];
  readonly addonId?: string | null;
}

export interface PlayerStateSnapshot {
  readonly state: PlaybackState;
  readonly channelId: string | null;
  readonly positionMs: number;
  readonly durationMs: number | null;
  readonly isMuted: boolean;
  readonly volume: number;
}

export interface PlayerClosedEvent {
  readonly reason: PlayerCloseReason;
  readonly channelId: string | null;
}

export interface PlayerPort {
  play(stream: MediaStreamRef): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  seek?(positionMs: number): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  setVolume(volume: number): Promise<void>;
  getState(): Promise<PlayerStateSnapshot>;
  onStateChange(listener: (snapshot: PlayerStateSnapshot) => void): () => void;
  onError(listener: (error: PlayerError) => void): () => void;
  onClosed(listener: (event: PlayerClosedEvent) => void): () => void;
}
