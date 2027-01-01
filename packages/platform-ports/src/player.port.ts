/**
 * Contrato hexagonal de reprodução de mídia autorizada (R01.2 / R02).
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

export type PlayerErrorCode =
  | 'INVALID_URL'
  | 'CLEARTEXT_BLOCKED'
  | 'UNAUTHORIZED_ORIGIN'
  | 'REDIRECT_BLOCKED'
  | 'SOURCE_UNAVAILABLE'
  | 'DECODER_INIT_FAILED'
  | 'AUDIO_FOCUS_DENIED'
  | 'NETWORK_TIMEOUT'
  | 'UNKNOWN';

export interface PlayerError {
  readonly code: PlayerErrorCode;
  readonly message: string;
  readonly recoverable: boolean;
  readonly channelId?: string | null;
}

/**
 * Política de origem aprovada associada a um channelId do catálogo oficial.
 * Aplicada no lado nativo para a URL inicial, redirecionamentos e URLs subordinadas do manifesto.
 */
export interface ApprovedChannelOrigin {
  readonly channelId: string;
  /** Lista de origens HTTPS aprovadas (ex.: ["https://cdn.emissora.gov.br"]). */
  readonly allowedOrigins: readonly string[];
  /** Prefixos de caminho opcionais permitidos na origem. */
  readonly allowedPathPrefixes?: readonly string[];
}

/** Referência enxuta ao stream autorizado vindo do contrato de catálogo do Codex. */
export interface MediaStreamRef {
  readonly channelId: string;
  readonly title: string;
  readonly streamUrl: string;
  readonly isLive: boolean;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t';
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
  setMuted(muted: boolean): Promise<void>;
  setVolume(volume: number): Promise<void>;
  getState(): Promise<PlayerStateSnapshot>;
  onStateChange(listener: (snapshot: PlayerStateSnapshot) => void): () => void;
  onError(listener: (error: PlayerError) => void): () => void;
  onClosed(listener: (event: PlayerClosedEvent) => void): () => void;
}
