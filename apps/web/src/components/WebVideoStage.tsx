import React, { useEffect, useRef } from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';
import type {
  PlayerError,
  PlayerErrorCode,
  PlayerStateSnapshot,
} from '../../../../packages/platform-ports/src/index.js';

interface WebVideoStageProps {
  readonly activeChannel: CatalogChannel | null;
  readonly playerState: PlayerStateSnapshot;
  readonly lastError: PlayerError | null;
  readonly isNativeMedia3: boolean;
  readonly canZap: boolean;
  readonly onAttachVideo: (el: HTMLVideoElement | null) => void;
  readonly onToggleMute: () => void;
  readonly onRetry: () => void;
  readonly onPrevChannel: () => void;
  readonly onNextChannel: () => void;
  readonly onStop: () => void;
}

const STATUS_BADGE: Record<CatalogChannel['accessStatus'], { label: string; accent: boolean }> = {
  approved_direct: { label: 'CATÁLOGO • HLS DIRETO', accent: true },
  approved_embed: { label: 'CATÁLOGO • EMBED OFICIAL', accent: true },
  user_playlist: { label: 'LISTA PARTICULAR • HTTPS', accent: true },
  official_link: { label: 'PORTAL OFICIAL', accent: false },
  subscription_required: { label: 'ASSINATURA OFICIAL', accent: false },
  pending_review: { label: 'EM REVISÃO', accent: false },
  unavailable: { label: 'INDISPONÍVEL', accent: false },
};

const ERROR_TITLES: Record<PlayerErrorCode, string> = {
  INVALID_URL: 'Endereço Inválido',
  CLEARTEXT_BLOCKED: 'HTTP Bloqueado (Exige HTTPS)',
  PRIVATE_NETWORK_BLOCKED: 'Host Local/Privado Bloqueado',
  UNAUTHORIZED_ORIGIN: 'Origem Não Autorizada',
  REDIRECT_BLOCKED: 'Redirecionamento Bloqueado',
  NETWORK_ERROR: 'Falha de Rede',
  NETWORK_TIMEOUT: 'Tempo Limite Esgotado',
  CORS_BLOCKED: 'Bloqueio de CORS no Navegador',
  CODEC_UNSUPPORTED: 'Codec Não Suportado',
  AUTH_REQUIRED: 'Autenticação / Assinatura Exigida',
  DRM_PROTECTED: 'Conteúdo Protegido por DRM',
  SOURCE_UNAVAILABLE: 'Transmissão Indisponível',
  DECODER_INIT_FAILED: 'Falha no Decodificador',
  AUDIO_FOCUS_DENIED: 'Foco de Áudio Indisponível',
  UNKNOWN: 'Erro de Reprodução',
};

const TECH_LABELS: Record<CatalogChannel['technicalStatus'], string> = {
  online: 'Sinal: Online',
  offline: 'Sinal: Offline',
  cors_blocked: 'Sinal: CORS Web',
  codec_unsupported: 'Sinal: Codec',
  unknown: 'Sinal: Sob demanda',
};

const AUTH_LABELS: Record<CatalogChannel['authStatus'], string> = {
  none: 'Auth: Livre',
  login_required: 'Auth: Login',
  subscription_required: 'Auth: Assinatura',
  drm_protected: 'Auth: DRM',
};

const AUTHZ_LABELS: Record<CatalogChannel['authorizationStatus'], string> = {
  authorized_public: 'Aut.: Pública/Aberta',
  user_provided: 'Aut.: Declarada pelo Usuário',
  official_portal_only: 'Aut.: Portal Oficial',
  restricted: 'Aut.: Restrita',
};

export const WebVideoStage: React.FC<WebVideoStageProps> = ({
  activeChannel,
  playerState,
  lastError,
  isNativeMedia3,
  canZap,
  onAttachVideo,
  onToggleMute,
  onRetry,
  onPrevChannel,
  onNextChannel,
  onStop,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isDirectPlayable =
    Boolean(activeChannel) &&
    (activeChannel?.accessStatus === 'approved_direct' ||
      activeChannel?.accessStatus === 'user_playlist') &&
    Boolean(activeChannel?.streamUrl);

  const shouldMountVideo = isDirectPlayable && !isNativeMedia3;

  useEffect(() => {
    if (shouldMountVideo) {
      onAttachVideo(videoRef.current);
    } else {
      onAttachVideo(null);
    }
    return () => onAttachVideo(null);
  // Channel changes are handled by PlayerPort.play(). Detaching here on every
  // channel switch races that call and destroys the newly started HLS session.
  // This effect only follows the actual mount state of the <video> element.
  }, [shouldMountVideo, onAttachVideo]);

  if (!activeChannel && !lastError) {
    return null;
  }

  const badge = activeChannel ? STATUS_BADGE[activeChannel.accessStatus] : null;

  return (
    <section className="vito-animate-in vito-surface-block mb-6 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between border-b border-vito-cyan/20 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {badge && (
              <span className={`vito-kicker ${badge.accent ? 'vito-kicker--accent' : ''}`}>
                {badge.label}
              </span>
            )}
            {isDirectPlayable && (
              <span className="font-mono text-xs uppercase text-vito-cyan">
                {playerState.state}
              </span>
            )}
            {activeChannel?.epg?.available && (
              <span className="font-mono text-xs text-slate-300">
                EPG: {activeChannel.epg.primarySite} ({activeChannel.epg.guidesCount})
              </span>
            )}
          </div>
          <h2 className="mt-2 font-heading text-xl font-bold text-white">
            {activeChannel?.title ?? 'Nenhum canal ativo'}
          </h2>
          {activeChannel && (
            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
              <span>
                {activeChannel.category} // {activeChannel.modality.toUpperCase()} //{' '}
                {activeChannel.region}
              </span>
              <span className="border border-vito-cyan/30 px-1.5 py-0.5 text-vito-cyan">
                {TECH_LABELS[activeChannel.technicalStatus]}
              </span>
              <span className="border border-vito-cyan/30 px-1.5 py-0.5 text-slate-200">
                {AUTH_LABELS[activeChannel.authStatus]}
              </span>
              <span className="border border-vito-cyan/30 px-1.5 py-0.5 text-slate-200">
                {AUTHZ_LABELS[activeChannel.authorizationStatus]}
              </span>
            </div>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {canZap && (
            <>
              <button
                type="button"
                onClick={onPrevChannel}
                title="Canal anterior (PageUp / CH-)"
                className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
              >
                <span>◀ CH-</span>
              </button>
              <button
                type="button"
                onClick={onNextChannel}
                title="Próximo canal (PageDown / CH+)"
                className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
              >
                <span>CH+ ▶</span>
              </button>
            </>
          )}
          {isDirectPlayable && (
            <button
              type="button"
              onClick={onToggleMute}
              className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
            >
              <span>{playerState.isMuted ? 'Ativar Som' : 'Silenciar'}</span>
            </button>
          )}
          {activeChannel?.officialWebsite && (
            <a
              href={activeChannel.officialWebsite}
              target="_blank"
              rel="noopener noreferrer"
              className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
            >
              <span>
                {activeChannel.accessStatus === 'subscription_required'
                  ? 'Serviço Oficial'
                  : 'Site Oficial'}
              </span>
            </a>
          )}
          <button
            type="button"
            onClick={onStop}
            className="vito-focus-ring vito-btn-primary px-3 py-1.5 text-xs"
          >
            <span>Fechar</span>
          </button>
        </div>
      </div>

      {lastError && (
        <div className="mb-3 border-l-4 border-vito-accent bg-red-950/90 p-3 text-red-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-heading text-sm font-bold uppercase tracking-wide text-white">
                {ERROR_TITLES[lastError.code]} [{lastError.code}]
              </p>
              <p className="mt-1 font-mono text-xs text-red-100">{lastError.message}</p>
              {lastError.suggestion && (
                <p className="mt-1 font-mono text-[11px] text-vito-cyan">{lastError.suggestion}</p>
              )}
            </div>
            {lastError.recoverable && isDirectPlayable && (
              <button
                type="button"
                onClick={onRetry}
                className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
              >
                <span>Tentar Novamente</span>
              </button>
            )}
          </div>
        </div>
      )}

      {isDirectPlayable &&
        (isNativeMedia3 ? (
          <div className="border border-vito-cyan/30 bg-vito-canvas px-4 py-6 text-center font-mono text-xs text-slate-200">
            Reprodução delegada ao player nativo AndroidX Media3 (SurfaceView fullscreen).
          </div>
        ) : (
          <div className="relative overflow-hidden border border-vito-cyan/30 bg-black">
            <video
              ref={videoRef}
              controls
              playsInline
              autoPlay
              className="aspect-video w-full bg-black"
            />
          </div>
        ))}

      {activeChannel?.accessStatus === 'approved_embed' && activeChannel.embedUrl && (
        <div className="relative overflow-hidden border border-vito-cyan/30 bg-black">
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

      {activeChannel && !isDirectPlayable && activeChannel.accessStatus !== 'approved_embed' && (
        <div className="border border-vito-cyan/25 bg-vito-canvas p-4 text-sm text-slate-200">
          <p className="font-mono text-xs uppercase text-vito-cyan">
            {activeChannel.accessStatus === 'subscription_required'
              ? 'Canal por Assinatura — Acesso pelo Serviço Oficial ou Playlist Particular'
              : 'Disponibilidade e Acesso'}
          </p>
          <p className="mt-2 leading-relaxed">{activeChannel.authorizationEvidence}</p>
          {activeChannel.officialWebsite && activeChannel.accessStatus !== 'unavailable' && (
            <div className="mt-4">
              <a
                href={activeChannel.officialWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="vito-focus-ring vito-btn-primary px-4 py-2 text-xs"
              >
                <span>
                  {activeChannel.accessStatus === 'subscription_required'
                    ? 'Assistir no Serviço Oficial'
                    : 'Assistir no Portal Oficial'}
                </span>
              </a>
            </div>
          )}
        </div>
      )}

      {activeChannel && (isDirectPlayable || activeChannel.accessStatus === 'approved_embed') && (
        <div className="mt-3 border-t border-vito-cyan/15 pt-2 font-mono text-xs text-slate-300">
          <strong className="text-vito-cyan">Origem:</strong> {activeChannel.sourceOrigin} —{' '}
          {activeChannel.authorizationEvidence}
        </div>
      )}
    </section>
  );
};
