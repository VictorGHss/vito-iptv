import React, { useEffect, useRef, useState } from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';
import type {
  PlayerError,
  PlayerStateSnapshot,
  SubtitleTrackRef,
} from '../../../../packages/platform-ports/src/index.js';
import { usePlayerScrollFocus } from '../hooks/usePlayerScrollFocus.js';
import { isImageBlocked, recordImageFailure } from '../utils/imageFallbackCache.js';
import {
  formatDurationMs,
  PLAYER_ERROR_GUIDANCE,
} from '../utils/streaming.js';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ExternalLinkIcon,
  PauseIcon,
  PlayIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './SectionIcons.js';

interface WebVideoStageProps {
  readonly activeChannel: CatalogChannel | null;
  readonly playerState: PlayerStateSnapshot;
  readonly lastError: PlayerError | null;
  readonly isNativeMedia3: boolean;
  readonly canZap: boolean;
  readonly seriesTitle?: string | null;
  readonly episodeLabel?: string | null;
  readonly subtitleTracks?: readonly SubtitleTrackRef[];
  readonly onBackToCatalog?: () => void;
  readonly onAttachVideo: (el: HTMLVideoElement | null) => void;
  readonly onToggleMute: () => void;
  readonly onTogglePlayPause?: () => void;
  readonly onSeek?: (positionMs: number) => void;
  readonly onRetry: () => void;
  readonly onPrevChannel: () => void;
  readonly onNextChannel: () => void;
  readonly onStop: () => void;
}

const TECH_LABELS: Record<CatalogChannel['technicalStatus'], string> = {
  online: 'Online',
  offline: 'Offline',
  cors_blocked: 'CORS Web',
  codec_unsupported: 'Codec',
  unknown: 'Sob demanda',
};

const AUTH_LABELS: Record<CatalogChannel['authStatus'], string> = {
  none: 'Livre',
  login_required: 'Login',
  subscription_required: 'Assinatura',
  drm_protected: 'DRM',
};

const AUTHZ_LABELS: Record<CatalogChannel['authorizationStatus'], string> = {
  authorized_public: 'Pública/Aberta',
  user_provided: 'Declarada pelo usuário',
  official_portal_only: 'Portal oficial',
  restricted: 'Restrita',
};

const PLAYBACK_STATE_LABEL: Record<PlayerStateSnapshot['state'], string> = {
  idle: 'Pronto',
  preparing: 'Preparando...',
  buffering: 'Carregando...',
  playing: 'Ao vivo',
  paused: 'Pausado',
  ended: 'Encerrado',
  error: 'Indisponível',
};

function isMp4Url(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const p = new URL(url).pathname.toLowerCase();
    return p.endsWith('.mp4') || p.endsWith('.m4v') || p.endsWith('.webm');
  } catch {
    return false;
  }
}

export const WebVideoStage: React.FC<WebVideoStageProps> = ({
  activeChannel,
  playerState,
  lastError,
  isNativeMedia3,
  canZap,
  seriesTitle = null,
  episodeLabel = null,
  subtitleTracks,
  onBackToCatalog,
  onAttachVideo,
  onToggleMute,
  onTogglePlayPause,
  onSeek,
  onRetry,
  onPrevChannel,
  onNextChannel,
  onStop,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [, setLogoFailureTick] = useState(0);
  const showChannelLogo =
    Boolean(activeChannel?.logoUrl) && !isImageBlocked(activeChannel?.logoUrl);

  const isOpen = Boolean(activeChannel || lastError);
  const isDirectPlayable =
    Boolean(activeChannel) &&
    (activeChannel?.accessStatus === 'approved_direct' ||
      activeChannel?.accessStatus === 'user_playlist' ||
      activeChannel?.sourceType === 'addon_stream') &&
    Boolean(activeChannel?.streamUrl);

  const showVideoFrame = isDirectPlayable && !isNativeMedia3;
  const isVod = Boolean(activeChannel && !activeChannel.isLive && isDirectPlayable);
  const hasDuration = typeof playerState.durationMs === 'number' && playerState.durationMs > 0;

  const { containerRef, scrollMarginTopPx } = usePlayerScrollFocus({
    isOpen,
    activeKey: activeChannel?.channelId ?? null,
  });

  // Mantém o elemento <video> sempre montado e anexado (pronto para v.play() síncrono no gesto do usuário no iOS/iPhone)
  useEffect(() => {
    const el = videoRef.current;
    if (!isNativeMedia3 && el) {
      el.setAttribute('webkit-playsinline', 'true');
      onAttachVideo(el);
    } else {
      onAttachVideo(null);
    }
    return () => onAttachVideo(null);
  }, [isNativeMedia3, onAttachVideo]);

  const errorGuidance = lastError ? PLAYER_ERROR_GUIDANCE[lastError.code] : null;
  const isAutoplayBlocked = lastError?.code === 'AUTOPLAY_BLOCKED';
  const isLiveNow = Boolean(activeChannel?.isLive && isDirectPlayable && playerState.state === 'playing');
  const statusLabel = isDirectPlayable
    ? isVod && playerState.state === 'playing'
      ? 'Reproduzindo'
      : PLAYBACK_STATE_LABEL[playerState.state]
    : activeChannel?.accessStatus === 'approved_embed'
      ? 'Player oficial'
      : activeChannel?.accessStatus === 'subscription_required'
        ? 'Assinatura'
        : activeChannel?.accessStatus === 'official_link'
          ? 'Site oficial'
          : 'Indisponível';

  const progressPct =
    hasDuration && playerState.durationMs
      ? Math.min(100, Math.max(0, (playerState.positionMs / playerState.durationMs) * 100))
      : 0;

  const handleCloseOrBack = () => {
    onStop();
    if (onBackToCatalog) onBackToCatalog();
  };

  return (
    <div className={isOpen ? 'mb-6' : ''}>
      <section
        ref={containerRef}
        tabIndex={-1}
        aria-label="Player de vídeo"
        aria-hidden={!isOpen}
        style={isOpen ? { scrollMarginTop: `${scrollMarginTopPx}px` } : undefined}
        className={
          isOpen
            ? 'vito-animate-in rounded-2xl border border-[rgba(148,184,232,0.16)] bg-[#0b1629] p-3.5 shadow-[0_14px_40px_rgba(2,8,18,0.58)] outline-none sm:p-5'
            : 'pointer-events-none h-0 overflow-hidden opacity-0'
        }
      >
        {isOpen && (
          <div className="mb-3.5 flex flex-col gap-2.5 border-b border-[rgba(148,184,232,0.12)] pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {showChannelLogo && activeChannel?.logoUrl && (
                <div className="vito-logo-plate hidden h-11 w-16 shrink-0 !p-1.5 sm:flex">
                  <img
                    src={activeChannel.logoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => {
                      recordImageFailure(activeChannel.logoUrl);
                      setLogoFailureTick((tick) => tick + 1);
                    }}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#122340] px-2.5 py-0.5 text-xs font-semibold text-[#e6f3ff]">
                    {isLiveNow && <span className="vito-live-dot" aria-hidden="true" />}
                    <span>{statusLabel}</span>
                  </span>
                  {seriesTitle || episodeLabel ? (
                    <span className="truncate text-xs font-medium text-[#38bdf8]">
                      {[seriesTitle, episodeLabel].filter(Boolean).join(' • ')}
                    </span>
                  ) : activeChannel ? (
                    <span className="truncate text-xs text-[#9cb4d4]">
                      {activeChannel.category}
                      {activeChannel.country ? ` • ${activeChannel.country}` : ''}
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-1 truncate font-heading text-lg font-bold tracking-tight text-white sm:text-xl">
                  {activeChannel?.title ?? 'Nenhum canal ativo'}
                </h2>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:gap-2">
              {canZap && !isVod && (
                <div className="flex items-center overflow-hidden rounded-xl border border-[rgba(148,184,232,0.16)] bg-[#081324]">
                  <button
                    type="button"
                    onClick={onPrevChannel}
                    aria-label="Canal anterior"
                    title="Canal anterior (PageUp / CH-)"
                    className="vito-focus-ring flex min-h-[38px] items-center gap-1 px-2.5 text-xs font-semibold text-[#dce9f8] transition-colors hover:bg-[#122340] hover:text-white"
                  >
                    <ChevronLeftIcon className="h-3.5 w-3.5" />
                    <span>CH-</span>
                  </button>
                  <span className="h-5 w-px bg-[rgba(148,184,232,0.16)]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={onNextChannel}
                    aria-label="Próximo canal"
                    title="Próximo canal (PageDown / CH+)"
                    className="vito-focus-ring flex min-h-[38px] items-center gap-1 px-2.5 text-xs font-semibold text-[#dce9f8] transition-colors hover:bg-[#122340] hover:text-white"
                  >
                    <span>CH+</span>
                    <ChevronRightIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {isDirectPlayable && (
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={playerState.isMuted ? 'Ativar som' : 'Silenciar'}
                  title={playerState.isMuted ? 'Ativar som' : 'Silenciar'}
                  className="vito-focus-ring vito-btn-secondary min-h-[38px] min-w-[38px] px-2.5 text-xs"
                >
                  {playerState.isMuted ? (
                    <VolumeOffIcon className="h-4 w-4 text-[#38bdf8]" />
                  ) : (
                    <VolumeOnIcon className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {playerState.isMuted ? 'Som' : 'Mudo'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCloseOrBack}
                className="vito-focus-ring vito-btn-secondary min-h-[38px] px-3 text-xs"
              >
                <CloseIcon className="h-3.5 w-3.5" />
                <span>Fechar</span>
              </button>
            </div>
          </div>
        )}

        {isOpen && lastError && errorGuidance && (
          <div
            role="alert"
            className={`mb-3.5 rounded-xl border p-3.5 sm:p-4 ${
              isAutoplayBlocked
                ? 'border-[rgba(56,189,248,0.35)] bg-[#0f2442] text-[#e6f3ff]'
                : 'border-[rgba(255,46,84,0.32)] bg-[#1f1320] text-[#ffe8ed]'
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isAutoplayBlocked
                      ? 'bg-[#0e7cff]/20 text-[#3ce2ff]'
                      : 'bg-[#ff2e54]/15 text-[#ff738d]'
                  }`}
                >
                  {isAutoplayBlocked ? (
                    <PlayIcon className="h-4 w-4" />
                  ) : (
                    <AlertIcon className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-heading text-sm font-bold text-white sm:text-base">
                    {errorGuidance.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#d7e2f0] sm:text-sm">
                    {lastError.code === 'ACCESS_DENIED'
                      ? errorGuidance.summary
                      : lastError.message || errorGuidance.summary}
                  </p>
                  <p className="mt-1 text-xs text-[#9cb4d4]">
                    {lastError.suggestion || errorGuidance.suggestion}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                {isAutoplayBlocked && isDirectPlayable ? (
                  <button
                    type="button"
                    onClick={onTogglePlayPause ?? onRetry}
                    className="vito-focus-ring vito-btn-primary min-h-[40px] px-4 text-xs sm:text-sm"
                  >
                    <PlayIcon className="h-3.5 w-3.5" />
                    <span>Reproduzir agora</span>
                  </button>
                ) : (
                  lastError.recoverable &&
                  isDirectPlayable && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="vito-focus-ring vito-btn-primary min-h-[40px] px-4 text-xs"
                    >
                      <span>Tentar novamente</span>
                    </button>
                  )
                )}

                {activeChannel?.officialWebsite && (
                  <a
                    href={activeChannel.officialWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vito-focus-ring vito-btn-secondary min-h-[40px] px-3.5 text-xs"
                  >
                    <span>Site oficial</span>
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Slot estável do <video> — NUNCA desmontar entre inativo, embed, link ou troca de canal */}
        <div
          aria-hidden={!showVideoFrame}
          className={
            showVideoFrame
              ? 'relative overflow-hidden rounded-xl border border-[rgba(148,184,232,0.12)] bg-black'
              : 'pointer-events-none h-0 w-0 overflow-hidden opacity-0'
          }
        >
          {!isNativeMedia3 && (
            <video
              ref={videoRef}
              controls
              playsInline
              preload="auto"
              className={showVideoFrame ? 'block aspect-video w-full bg-black' : 'h-0 w-0'}
            >
              {showVideoFrame &&
                subtitleTracks?.map((track) => (
                  <track
                    key={track.id}
                    kind="subtitles"
                    src={track.url}
                    srcLang={track.lang}
                    label={track.label}
                  />
                ))}
            </video>
          )}
        </div>

        {isOpen && isDirectPlayable && isNativeMedia3 && (
          <div className="rounded-xl border border-[rgba(148,184,232,0.14)] bg-[#081324] px-4 py-8 text-center text-sm text-[#c7d7eb]">
            Reprodução delegada ao player nativo AndroidX Media3 em tela cheia.
          </div>
        )}

        {/* Controles VOD com barra de progresso em crimson */}
        {isOpen && isVod && onSeek && (
          <div className="mt-3 rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              {onTogglePlayPause && (
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="vito-focus-ring vito-btn-secondary min-h-[36px] px-3 text-xs"
                >
                  {playerState.state === 'playing' ? (
                    <>
                      <PauseIcon className="h-3.5 w-3.5" />
                      <span>Pausar</span>
                    </>
                  ) : (
                    <>
                      <PlayIcon className="h-3.5 w-3.5" />
                      <span>Reproduzir</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => onSeek(Math.max(0, playerState.positionMs - 10_000))}
                className="vito-focus-ring min-h-[36px] rounded-lg border border-[rgba(148,184,232,0.16)] px-2.5 font-mono text-xs text-[#c7d7eb] hover:bg-[#122340] hover:text-white"
              >
                -10s
              </button>

              <div className="flex min-w-[140px] flex-1 items-center gap-2.5">
                <span className="font-mono text-xs text-[#dce9f8]">
                  {formatDurationMs(playerState.positionMs)}
                </span>
                <div className="relative flex flex-1 items-center">
                  <div className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-[rgba(148,184,232,0.2)]">
                    <div
                      className="h-full rounded-full bg-[#ff2e54]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="Posição do vídeo"
                    min={0}
                    max={hasDuration ? playerState.durationMs! : Math.max(playerState.positionMs, 1000)}
                    value={Math.min(
                      playerState.positionMs,
                      hasDuration ? playerState.durationMs! : Math.max(playerState.positionMs, 1000),
                    )}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    disabled={!hasDuration}
                    className="vito-seek-slider relative z-10 w-full opacity-90"
                  />
                </div>
                <span className="font-mono text-xs text-[#7c95b8]">
                  {hasDuration ? formatDurationMs(playerState.durationMs) : '--:--'}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  onSeek(
                    hasDuration
                      ? Math.min(playerState.durationMs!, playerState.positionMs + 10_000)
                      : playerState.positionMs + 10_000,
                  )
                }
                className="vito-focus-ring min-h-[36px] rounded-lg border border-[rgba(148,184,232,0.16)] px-2.5 font-mono text-xs text-[#c7d7eb] hover:bg-[#122340] hover:text-white"
              >
                +10s
              </button>
            </div>
          </div>
        )}

        {isOpen && activeChannel?.accessStatus === 'approved_embed' && activeChannel.embedUrl && (
          <div className="relative overflow-hidden rounded-xl border border-[rgba(148,184,232,0.12)] bg-black">
            <iframe
              title={`Player oficial — ${activeChannel.title}`}
              src={activeChannel.embedUrl}
              className="aspect-video w-full border-0 bg-black"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )}

        {isOpen &&
          activeChannel &&
          !isDirectPlayable &&
          activeChannel.accessStatus !== 'approved_embed' && (
            <div className="rounded-xl border border-[rgba(148,184,232,0.14)] bg-[#081324] p-5 text-sm text-[#d7e2f0]">
              <p className="font-heading text-base font-semibold text-white">
                {activeChannel.accessStatus === 'subscription_required'
                  ? 'Disponível no serviço oficial da emissora'
                  : activeChannel.accessStatus === 'unavailable'
                    ? 'Transmissão indisponível no momento'
                    : 'Assista diretamente no portal oficial'}
              </p>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#9cb4d4]">
                {activeChannel.authorizationEvidence}
              </p>
              {activeChannel.officialWebsite && activeChannel.accessStatus !== 'unavailable' && (
                <div className="mt-4">
                  <a
                    href={activeChannel.officialWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vito-focus-ring vito-btn-primary min-h-[42px] px-4 text-xs sm:text-sm"
                  >
                    <span>
                      {activeChannel.accessStatus === 'subscription_required'
                        ? 'Abrir serviço oficial'
                        : 'Abrir site oficial'}
                    </span>
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

        {/* Detalhes técnicos recolhidos por padrão */}
        {isOpen && (activeChannel || lastError) && (
          <details className="vito-details mt-3 rounded-xl border border-[rgba(148,184,232,0.1)] bg-[#081324]/70">
            <summary className="vito-focus-ring flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium text-[#9cb4d4] hover:text-white">
              <span>Detalhes técnicos</span>
              <ChevronDownIcon className="h-3.5 w-3.5" />
            </summary>
            <div className="space-y-1.5 border-t border-[rgba(148,184,232,0.1)] px-3.5 py-3 font-mono text-[11px] leading-relaxed text-[#b9cde6]">
              {activeChannel && (
                <>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      <strong className="text-[#38bdf8]">Sinal:</strong>{' '}
                      {TECH_LABELS[activeChannel.technicalStatus]}
                    </span>
                    <span>
                      <strong className="text-[#38bdf8]">Auth:</strong>{' '}
                      {AUTH_LABELS[activeChannel.authStatus]}
                    </span>
                    <span>
                      <strong className="text-[#38bdf8]">Aut.:</strong>{' '}
                      {AUTHZ_LABELS[activeChannel.authorizationStatus]}
                    </span>
                    <span>
                      <strong className="text-[#38bdf8]">Formato:</strong>{' '}
                      {activeChannel.sourceType === 'addon_stream'
                        ? isMp4Url(activeChannel.streamUrl)
                          ? 'Vídeo direto HTTPS'
                          : 'HLS HTTPS'
                        : activeChannel.accessStatus === 'approved_embed'
                          ? 'Embed oficial'
                          : 'HLS direto'}
                    </span>
                    {activeChannel.epg?.available && (
                      <span>
                        <strong className="text-[#38bdf8]">EPG:</strong>{' '}
                        {activeChannel.epg.primarySite} ({activeChannel.epg.guidesCount})
                      </span>
                    )}
                    {activeChannel.healthStatus && (
                      <span>
                        <strong className="text-[#38bdf8]">Saúde:</strong>{' '}
                        {activeChannel.healthStatus}
                      </span>
                    )}
                  </div>
                  <div>
                    <strong className="text-[#38bdf8]">Origem:</strong> {activeChannel.sourceOrigin} —{' '}
                    {activeChannel.authorizationEvidence}
                  </div>
                  {activeChannel.licenseOrTerms && (
                    <div>
                      <strong className="text-[#38bdf8]">Licença:</strong>{' '}
                      {activeChannel.licenseOrTerms}
                    </div>
                  )}
                </>
              )}
              {lastError && (
                <div className="border-t border-[rgba(148,184,232,0.1)] pt-1.5 text-[#ffb2c1]">
                  <div>
                    <strong>Código:</strong> {lastError.code}
                    {typeof lastError.httpStatus === 'number'
                      ? ` (HTTP ${lastError.httpStatus})`
                      : ''}
                  </div>
                  {lastError.rawReason && (
                    <div>
                      <strong>Motivo bruto:</strong> {lastError.rawReason}
                    </div>
                  )}
                  <div>
                    <strong>Mensagem:</strong> {lastError.message}
                  </div>
                </div>
              )}
            </div>
          </details>
        )}
      </section>
    </div>
  );
};
