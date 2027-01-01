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

  useEffect(() => {
    onAttachVideo(videoRef.current);
    return () => onAttachVideo(null);
  }, [onAttachVideo]);

  if (!activeChannel && !lastError) {
    return null;
  }

  return (
    <section className="vito-animate-in vito-surface-block mb-6 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between border-b border-vito-cyan/20 pb-3">
        <div>
          <div className="flex items-center space-x-2">
            <span className="vito-kicker vito-kicker--accent">AO VIVO</span>
            <span className="font-mono text-xs uppercase text-vito-cyan">
              {playerState.state}
            </span>
          </div>
          <h2 className="mt-2 font-heading text-xl font-bold text-white">
            {activeChannel?.title ?? 'Nenhum canal ativo'}
          </h2>
          {activeChannel && (
            <p className="font-mono text-xs text-slate-300">
              {activeChannel.category} // {activeChannel.quality} // {activeChannel.region}
            </p>
          )}
        </div>

        <div className="mt-2 flex items-center space-x-3">
          <button
            type="button"
            onClick={onToggleMute}
            className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
          >
            <span>{playerState.isMuted ? 'Ativar Som' : 'Silenciar'}</span>
          </button>
          <button
            type="button"
            onClick={onStop}
            className="vito-focus-ring vito-btn-primary px-3 py-1.5 text-xs"
          >
            <span>Parar</span>
          </button>
        </div>
      </div>

      {lastError && (
        <div className="mb-3 border-l-4 border-vito-accent bg-red-950/90 px-3 py-2 font-mono text-xs text-red-100">
          Erro [{lastError.code}]: {lastError.message}
        </div>
      )}

      {isNativeMedia3 ? (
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
      )}
    </section>
  );
};
