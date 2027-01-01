import React from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';

interface DesktopShellProps {
  readonly channels: readonly CatalogChannel[];
  readonly categories: readonly string[];
  readonly selectedCategory: string;
  readonly searchQuery: string;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly videoStage: React.ReactNode;
  readonly onSelectCategory: (cat: string) => void;
  readonly onSearchChange: (q: string) => void;
  readonly onPlayChannel: (ch: CatalogChannel) => void;
  readonly onToggleFavorite: (channelId: string) => void;
  readonly onOpenLab: () => void;
  readonly onSwitchToTv: () => void;
}

/** Shell Desktop: sidebar fixa, busca rápida, grade responsiva e palco HLS.js integrado. */
export const DesktopShell: React.FC<DesktopShellProps> = ({
  channels,
  categories,
  selectedCategory,
  searchQuery,
  activeChannelId,
  favorites,
  videoStage,
  onSelectCategory,
  onSearchChange,
  onPlayChannel,
  onToggleFavorite,
  onOpenLab,
  onSwitchToTv,
}) => {
  return (
    <div className="flex min-h-screen bg-vito-canvas text-slate-50">
      <aside className="w-64 shrink-0 border-r border-slate-800 bg-vito-surface p-5">
        <div className="mb-6">
          <div className="text-2xl font-extrabold tracking-tight text-sky-400">VITO IPTV</div>
          <p className="text-xs text-slate-400">Web • Desktop • Streaming HTTPS</p>
        </div>

        <nav className="space-y-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`vito-focus-ring block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold ${
                selectedCategory === cat
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </nav>

        <div className="mt-6 space-y-2 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onSwitchToTv}
            className="vito-focus-ring block w-full rounded-lg border border-slate-700 bg-vito-elevated px-3 py-2 text-left text-xs font-semibold text-sky-300 hover:border-sky-400"
          >
            Alternar para Modo TV (10-Foot)
          </button>
          <button
            type="button"
            onClick={onOpenLab}
            className="vito-focus-ring block w-full rounded-lg border border-slate-700 bg-transparent px-3 py-2 text-left text-xs font-semibold text-slate-300 hover:border-sky-400 hover:text-white"
          >
            Laboratório Técnico de Segurança
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6">
        <header className="mb-5 flex items-center justify-between">
          <h1 className="text-2xl font-bold text-white">{selectedCategory}</h1>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar canal..."
            className="vito-focus-ring w-72 rounded-lg border border-slate-700 bg-vito-surface px-3 py-2 text-sm text-white placeholder-slate-400"
          />
        </header>

        {videoStage}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {channels.map((ch) => {
            const isFav = favorites.has(ch.channelId);
            const isActive = ch.channelId === activeChannelId;
            return (
              <div
                key={ch.channelId}
                className={`rounded-xl border p-4 ${
                  isActive
                    ? 'border-sky-400 bg-sky-950'
                    : 'border-slate-800 bg-vito-surface hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-semibold text-sky-300">
                    {ch.quality}
                  </span>
                  <button
                    type="button"
                    aria-label={isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                    onClick={() => onToggleFavorite(ch.channelId)}
                    className="text-xs font-semibold text-amber-400 hover:underline"
                  >
                    {isFav ? '★ Favorito' : '☆ Favoritar'}
                  </button>
                </div>
                <h3 className="mt-2 text-base font-bold text-white">{ch.title}</h3>
                <p className="text-xs text-slate-400">
                  {ch.category} • {ch.region}
                </p>
                <button
                  type="button"
                  onClick={() => onPlayChannel(ch)}
                  className="vito-focus-ring mt-4 w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500"
                >
                  {isActive ? 'Reproduzindo' : 'Assistir'}
                </button>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
