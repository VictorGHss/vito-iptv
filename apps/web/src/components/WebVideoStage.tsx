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

/**
 * Palco de reprodução Web/PWA (Desktop e Mobile). No APK Android, a reprodução abre
 * automaticamente na Activity fullscreen nativa do Media3.
 */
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

  if (!activeChannel) {
    return (
      <div className="mb-5 rounded-xl border border-slate-800 bg-vito-surface p-6 text-center text-slate-400">
        Selecione um canal no catálogo para iniciar a transmissão ao vivo.
      </div>
    );
  }

  return (
    <div className="mb-5 overflow-hidden rounded-xl border border-slate-700 bg-black">
      {!isNativeMedia3 ? (
        <video
          ref={videoRef}
          controls
          playsInline
          autoPlay
          className="h-64 w-full bg-black object-contain md:h-96"
        />
      ) : (
        <div className="flex h-40 items-center justify-center bg-vito-surface p-4 text-center text-sm text-sky-300">
          Reprodução em execução no player nativo fullscreen (AndroidX Media3).
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between border-t border-slate-800 bg-vito-surface px-4 py-3">
        <div>
          <div className="flex items-center space-x-2">
            <span className="inline-block rounded bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
              {activeChannel.isLive ? 'AO VIVO' : 'TESTE HLS'}
            </span>
            <h2 className="text-base font-bold text-white">{activeChannel.title}</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Estado: {playerState.state} • {activeChannel.category} • {activeChannel.quality}
          </p>
          {lastError && (
            <p className="mt-1 text-xs font-semibold text-red-400">
              [{lastError.code}] {lastError.message}
            </p>
          )}
        </div>

        <div className="mt-2 flex items-center space-x-2 md:mt-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="vito-focus-ring rounded-lg border border-slate-600 bg-vito-elevated px-3 py-1.5 text-xs font-semibold text-white hover:border-sky-400"
          >
            {playerState.isMuted ? 'Ativar Som' : 'Mudo'}
          </button>
          <button
            type="button"
            onClick={onStop}
            className="vito-focus-ring rounded-lg border border-red-700 bg-red-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
          >
            Encerrar
          </button>
        </div>
      </div>
    </div>
  );
};
