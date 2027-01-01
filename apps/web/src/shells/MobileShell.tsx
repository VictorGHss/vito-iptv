import React, { useState } from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';

interface MobileShellProps {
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

/** Shell Mobile (Android APK e iOS PWA): alvos >= 44px, barra inferior e safe-areas iOS. */
export const MobileShell: React.FC<MobileShellProps> = ({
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
  const [tab, setTab] = useState<'all' | 'fav' | 'search'>('all');

  const visibleChannels = tab === 'fav' ? channels.filter((c) => favorites.has(c.channelId)) : channels;

  return (
    <div className="min-h-screen bg-vito-canvas pb-20 text-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-vito-surface px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-lg font-extrabold text-sky-400">VITO IPTV</span>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onSwitchToTv}
              className="rounded border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-sky-300"
            >
              Modo TV
            </button>
            <button
              type="button"
              onClick={onOpenLab}
              className="rounded border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-300"
            >
              Lab
            </button>
          </div>
        </div>

        {tab === 'search' && (
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar canal..."
            className="mt-3 w-full rounded-lg border border-slate-700 bg-vito-canvas px-3 py-2.5 text-sm text-white"
          />
        )}

        {tab === 'all' && (
          <div className="mt-3 flex space-x-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                  selectedCategory === cat ? 'bg-sky-600 text-white' : 'bg-vito-elevated text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="p-4">
        {videoStage}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {visibleChannels.map((ch) => {
            const isFav = favorites.has(ch.channelId);
            const isActive = ch.channelId === activeChannelId;
            return (
              <div
                key={ch.channelId}
                className={`rounded-xl border p-4 ${
                  isActive ? 'border-sky-400 bg-sky-950' : 'border-slate-800 bg-vito-surface'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-400">{ch.quality}</span>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(ch.channelId)}
                    className="min-h-[44px] px-2 text-xs font-semibold text-amber-400"
                  >
                    {isFav ? '★ Favorito' : '☆ Favoritar'}
                  </button>
                </div>
                <h3 className="text-base font-bold text-white">{ch.title}</h3>
                <p className="text-xs text-slate-400">{ch.category}</p>
                <button
                  type="button"
                  onClick={() => onPlayChannel(ch)}
                  className="mt-3 min-h-[44px] w-full rounded-lg bg-sky-600 text-sm font-semibold text-white"
                >
                  Assistir
                </button>
              </div>
            );
          })}
        </div>
      </main>

      <nav className="vito-safe-bottom fixed bottom-0 left-0 right-0 z-20 flex border-t border-slate-800 bg-vito-surface">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`min-h-[52px] flex-1 text-xs font-bold ${tab === 'all' ? 'text-sky-400' : 'text-slate-400'}`}
        >
          Canais
        </button>
        <button
          type="button"
          onClick={() => setTab('fav')}
          className={`min-h-[52px] flex-1 text-xs font-bold ${tab === 'fav' ? 'text-sky-400' : 'text-slate-400'}`}
        >
          Favoritos
        </button>
        <button
          type="button"
          onClick={() => setTab('search')}
          className={`min-h-[52px] flex-1 text-xs font-bold ${tab === 'search' ? 'text-sky-400' : 'text-slate-400'}`}
        >
          Buscar
        </button>
      </nav>
    </div>
  );
};
