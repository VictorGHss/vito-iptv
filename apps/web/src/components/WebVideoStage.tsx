import React, { useEffect, useRef } from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';
import type { PlayerError, PlayerStateSnapshot } from '../../../../packages/platform-ports/src/index.js';

interface WebVideoStageProps {
  readonly activeChannel: CatalogChannel | null;
  readonly playerState: PlayerStateSnapshot;
  readonly lastError: PlayerError | null;
  readonly isNativeMedia3: boolean;
  readonly onAttachVideo: (el: HTMLVideoElement | null) => void;
  readonly onToggleMute: () => void;
  readonly onStop: () => void;
}

const STATUS_BADGE: Record<CatalogChannel['accessStatus'], { label: string; accent: boolean }> = {
  approved_direct: { label: 'APROVADO • HLS DIRETO', accent: true },
  approved_embed: { label: 'APROVADO • EMBED OFICIAL', accent: true },
  official_link: { label: 'LINK OFICIAL', accent: false },
  subscription_required: { label: 'ASSINATURA OFICIAL', accent: false },
  pending_review: { label: 'EM REVISÃO', accent: false },
  unavailable: { label: 'INDISPONÍVEL', accent: false },
};

export const WebVideoStage: React.FC<WebVideoStageProps> = ({
  activeChannel,
  playerState,
  lastError,
  isNativeMedia3,
  onAttachVideo,
  onToggleMute,
  onStop,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const shouldMountVideo =
    Boolean(activeChannel) &&
    activeChannel?.accessStatus === 'approved_direct' &&
    !isNativeMedia3;

  useEffect(() => {
    if (shouldMountVideo) {
      onAttachVideo(videoRef.current);
    } else {
      onAttachVideo(null);
    }
    return () => onAttachVideo(null);
  }, [shouldMountVideo, activeChannel?.channelId, onAttachVideo]);

  if (!activeChannel && !lastError) {
    return null;
  }

  const badge = activeChannel ? STATUS_BADGE[activeChannel.accessStatus] : null;

  return (
    <section className="vito-animate-in vito-surface-block mb-6 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between border-b border-vito-cyan/20 pb-3">
        <div>
          <div className="flex flex-wrap items-center space-x-2">
            {badge && (
              <span className={`vito-kicker ${badge.accent ? 'vito-kicker--accent' : ''}`}>
                {badge.label}
              </span>
            )}
            {activeChannel?.accessStatus === 'approved_direct' && (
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
            <p className="font-mono text-xs text-slate-300">
              {activeChannel.category} // {activeChannel.modality.toUpperCase()} // {activeChannel.region}
            </p>
          )}
        </div>

        <div className="mt-2 flex items-center space-x-3">
          {activeChannel?.accessStatus === 'approved_direct' && (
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
                  ? 'Abrir Serviço Oficial'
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
        <div className="mb-3 border-l-4 border-vito-accent bg-red-950/90 px-3 py-2 font-mono text-xs text-red-100">
          Erro [{lastError.code}]: {lastError.message}
        </div>
      )}

      {activeChannel?.accessStatus === 'approved_direct' &&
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

      {activeChannel &&
        activeChannel.accessStatus !== 'approved_direct' &&
        activeChannel.accessStatus !== 'approved_embed' && (
          <div className="border border-vito-cyan/25 bg-vito-canvas p-4 text-sm text-slate-200">
            <p className="font-mono text-xs uppercase text-vito-cyan">
              {activeChannel.accessStatus === 'subscription_required'
                ? 'Canal por Assinatura — Acesso pelo Serviço Oficial'
                : 'Evidência e Política de Acesso'}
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
                      ? 'Assistir no Serviço Oficial (Requer Assinatura)'
                      : 'Assistir no Portal Oficial'}
                  </span>
                </a>
              </div>
            )}
          </div>
        )}

      {activeChannel &&
        (activeChannel.accessStatus === 'approved_direct' ||
          activeChannel.accessStatus === 'approved_embed') && (
          <div className="mt-3 border-t border-vito-cyan/15 pt-2 font-mono text-xs text-slate-300">
            <strong className="text-vito-cyan">Origem:</strong> {activeChannel.sourceOrigin} —{' '}
            {activeChannel.authorizationEvidence}
            {activeChannel.licenseOrTerms ? ` (${activeChannel.licenseOrTerms})` : ''}
          </div>
        )}
    </section>
  );
};
