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
} from '../utils/streaming.js';

interface WatchHistoryPanelProps {
  readonly watchHistory: WatchHistory;
  readonly continueWatching: ContinueWatching;
  readonly onResume: (entry: WatchHistoryEntry | ContinueWatchingItem) => void;
  readonly onRemoveEntry: (id: string) => void;
  readonly onClearAll: () => void;
}

export const WatchHistoryPanel: React.FC<WatchHistoryPanelProps> = ({
  watchHistory,
  continueWatching,
  onResume,
  onRemoveEntry,
  onClearAll,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="space-y-6">
      <section className="vito-surface-block p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vito-cyan/20 pb-3">
          <div>
            <span className="vito-kicker vito-kicker--accent">LOCAL • NESTE DISPOSITIVO</span>
            <h2 className="mt-2 font-heading text-2xl font-bold uppercase text-white">
              Continuar Assistindo ({continueWatching.length})
            </h2>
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
                    className="vito-focus-ring border border-vito-accent bg-vito-accent px-3 py-1.5 font-mono text-xs font-bold uppercase text-white"
                  >
                    Confirmar Limpeza
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <span>Cancelar</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                >
                  <span>Limpar Histórico</span>
                </button>
              )}
            </div>
          )}
        </div>

        {continueWatching.length === 0 ? (
          <p className="mt-4 font-mono text-xs text-slate-300">
            Nenhum item em andamento ainda. Reproduza um canal, filme, série ou anime para retomar
            rapidamente por aqui.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {continueWatching.map((entry) => (
              <article key={entry.id} className="vito-card flex flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="vito-kicker !text-[10px]">
                    {entry.isLive ? 'AO VIVO' : `${getKindLabel(entry.kind)} • ${entry.progressPercent}%`}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${entry.title} de Continuar Assistindo`}
                    onClick={() => onRemoveEntry(entry.id)}
                    className="px-1 font-mono text-xs text-slate-400 hover:text-vito-accent"
                  >
                    ✕
                  </button>
                </div>
                <h3 className="mt-2 font-heading text-base font-bold text-white">
                  {entry.seriesTitle ? entry.seriesTitle : entry.title}
                </h3>
                <p className="mt-1 font-mono text-[11px] text-slate-300">
                  {entry.episodeLabel ? `${entry.episodeLabel} • ${entry.title}` : null}
                  {!entry.episodeLabel && entry.isLive ? 'Canal ao vivo recente' : null}
                  {!entry.episodeLabel && !entry.isLive
                    ? `${formatDurationMs(entry.positionMs)}${
                        entry.durationMs ? ` / ${formatDurationMs(entry.durationMs)}` : ''
                      }`
                    : null}
                </p>
                <div className="mt-3 h-1.5 w-full overflow-hidden bg-vito-canvas">
                  <div
                    className="h-full bg-vito-accent"
                    style={{ width: `${entry.isLive ? 100 : entry.progressPercent}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onResume(entry)}
                  className="vito-focus-ring vito-btn-primary mt-3 min-h-[38px] w-full text-xs"
                >
                  <span>{entry.isLive ? 'Sintonizar' : 'Retomar'}</span>
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="vito-surface-block p-5">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
          Histórico Recente ({watchHistory.length})
        </h3>

        {watchHistory.length === 0 ? (
          <p className="mt-3 font-mono text-xs text-slate-400">
            Seu histórico de reprodução local está vazio.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-vito-cyan/15">
            {watchHistory.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-vito-cyan/30 px-1.5 py-0.5 font-mono text-[10px] uppercase text-vito-cyan">
                      {getKindLabel(entry.kind)}
                    </span>
                    {entry.completed && (
                      <span className="border border-emerald-400/50 px-1.5 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                        Concluído
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-400">
                      {formatRelativeTime(entry.lastWatchedAt)}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-heading text-sm font-bold text-white">
                    {entry.seriesTitle ? `${entry.seriesTitle} — ${entry.title}` : entry.title}
                  </p>
                  <p className="font-mono text-[11px] text-slate-300">
                    {entry.episodeLabel ? `${entry.episodeLabel} • ` : ''}
                    {entry.isLive
                      ? 'Transmissão ao vivo'
                      : `${formatDurationMs(entry.positionMs)}${
                          entry.durationMs ? ` / ${formatDurationMs(entry.durationMs)}` : ''
                        }`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onResume(entry)}
                    className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <span>{entry.isLive ? 'Assistir' : entry.completed ? 'Rever' : 'Retomar'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover ${entry.title} do histórico`}
                    onClick={() => onRemoveEntry(entry.id)}
                    className="vito-focus-ring px-2 py-1.5 font-mono text-xs text-slate-400 hover:text-vito-accent"
                  >
                    ✕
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
