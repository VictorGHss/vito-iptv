import React, { useState } from 'react';
import type {
  ContinueWatching,
  ContinueWatchingItem,
  WatchHistory,
  WatchHistoryEntry,
} from '../../../../packages/core/src/index.js';
import {
  formatDurationMs,
  formatRelativeTime,
  getKindLabel,
  type AppSection,
} from '../utils/streaming.js';
import { CloseIcon, PlayIcon, SectionIcon } from './SectionIcons.js';

interface WatchHistoryPanelProps {
  readonly watchHistory: WatchHistory;
  readonly continueWatching: ContinueWatching;
  readonly onResume: (entry: WatchHistoryEntry | ContinueWatchingItem) => void;
  readonly onRemoveEntry: (id: string) => void;
  readonly onClearAll: () => void;
  readonly onNavigateSection?: (section: AppSection) => void;
}

export const WatchHistoryPanel: React.FC<WatchHistoryPanelProps> = ({
  watchHistory,
  continueWatching,
  onResume,
  onRemoveEntry,
  onClearAll,
  onNavigateSection,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="space-y-5">
      <section className="vito-surface-block p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(148,184,232,0.12)] pb-4">
          <div>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-white">
              Continuar assistindo
            </h2>
            <p className="mt-0.5 text-xs text-[#8ea7c7]">
              Salvo localmente neste dispositivo ({continueWatching.length} em andamento)
            </p>
          </div>
          {watchHistory.length > 0 && (
            <div className="flex items-center gap-2">
              {confirmClear ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="vito-focus-ring rounded-xl bg-[#ff2e54] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    Confirmar limpeza
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="vito-focus-ring vito-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Cancelar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="vito-focus-ring vito-btn-secondary px-3.5 py-2 text-xs"
                >
                  Limpar histórico
                </button>
              )}
            </div>
          )}
        </div>

        {continueWatching.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#122340] text-[#38bdf8]">
              <SectionIcon section="history" className="h-5 w-5" />
            </div>
            <p className="mt-3 font-heading text-base font-semibold text-white">
              Nada em andamento ainda
            </p>
            <p className="mt-1 max-w-sm text-sm text-[#9cb4d4]">
              Assista a um canal, filme ou episódio para retomar rapidamente por aqui.
            </p>
            {onNavigateSection && (
              <button
                type="button"
                onClick={() => onNavigateSection('live')}
                className="vito-focus-ring vito-btn-primary mt-4 min-h-[40px] px-4 text-xs"
              >
                <span>Explorar TV ao vivo</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {continueWatching.map((entry) => (
              <article key={entry.id} className="vito-card flex flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#122340] px-2.5 py-0.5 text-[11px] font-semibold text-[#cfe3fc]">
                    {entry.isLive && <span className="vito-live-dot" aria-hidden="true" />}
                    <span>
                      {entry.isLive
                        ? 'Ao vivo'
                        : `${getKindLabel(entry.kind)} • ${entry.progressPercent}%`}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${entry.title} de Continuar assistindo`}
                    onClick={() => onRemoveEntry(entry.id)}
                    className="vito-focus-ring rounded-lg p-1 text-[#7c95b8] hover:bg-[#122340] hover:text-white"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
                <h3 className="mt-2.5 font-heading text-base font-semibold text-white">
                  {entry.seriesTitle ? entry.seriesTitle : entry.title}
                </h3>
                <p className="mt-0.5 text-xs text-[#9cb4d4]">
                  {entry.episodeLabel ? `${entry.episodeLabel} • ${entry.title}` : null}
                  {!entry.episodeLabel && entry.isLive ? 'Canal ao vivo recente' : null}
                  {!entry.episodeLabel && !entry.isLive ? (
                    <span className="font-mono">
                      {formatDurationMs(entry.positionMs)}
                      {entry.durationMs ? ` / ${formatDurationMs(entry.durationMs)}` : ''}
                    </span>
                  ) : null}
                </p>
                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[rgba(148,184,232,0.18)]">
                  <div
                    className="h-full rounded-full bg-[#ff2e54]"
                    style={{ width: `${entry.isLive ? 100 : entry.progressPercent}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onResume(entry)}
                  className="vito-focus-ring vito-btn-primary mt-3 min-h-[38px] w-full text-xs"
                >
                  <PlayIcon className="h-3 w-3" />
                  <span>{entry.isLive ? 'Sintonizar' : 'Retomar'}</span>
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="vito-surface-block p-5 sm:p-6">
        <h3 className="font-heading text-lg font-semibold text-white">
          Histórico recente ({watchHistory.length})
        </h3>

        {watchHistory.length === 0 ? (
          <p className="mt-2 text-sm text-[#8ea7c7]">
            Seu histórico de reprodução local está vazio.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[rgba(148,184,232,0.1)]">
            {watchHistory.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#122340] px-2 py-0.5 text-[11px] font-medium text-[#cbe6ff]">
                      {getKindLabel(entry.kind)}
                    </span>
                    {entry.completed && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                        Concluído
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-[#7c95b8]">
                      {formatRelativeTime(entry.lastWatchedAt)}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-heading text-sm font-semibold text-white">
                    {entry.seriesTitle ? `${entry.seriesTitle} — ${entry.title}` : entry.title}
                  </p>
                  <p className="text-xs text-[#8ea7c7]">
                    {entry.episodeLabel ? `${entry.episodeLabel} • ` : ''}
                    {entry.isLive ? (
                      'Transmissão ao vivo'
                    ) : (
                      <span className="font-mono">
                        {formatDurationMs(entry.positionMs)}
                        {entry.durationMs ? ` / ${formatDurationMs(entry.durationMs)}` : ''}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onResume(entry)}
                    className="vito-focus-ring vito-btn-secondary min-h-[36px] px-3.5 text-xs"
                  >
                    <span>
                      {entry.isLive ? 'Assistir' : entry.completed ? 'Rever' : 'Retomar'}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover ${entry.title} do histórico`}
                    onClick={() => onRemoveEntry(entry.id)}
                    className="vito-focus-ring rounded-lg p-2 text-[#7c95b8] hover:bg-[#122340] hover:text-white"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
