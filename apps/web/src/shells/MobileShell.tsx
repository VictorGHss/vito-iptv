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

/** Shell Mobile (Android APK e iOS PWA) com estética Persona, alvos >= 44px e safe-areas iOS. */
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
  const visibleChannels =
    tab === 'fav' ? channels.filter((c) => favorites.has(c.channelId)) : channels;

  return (
    <div className="relative z-10 min-h-screen pb-24 text-vito-ice">
      <header className="sticky top-0 z-20 border-b-2 border-vito-electric/50 bg-vito-canvas/95 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="vito-brand text-xl">
            <span className="vito-brand__badge">VITO</span>
            <span className="vito-brand__suffix">IPTV</span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onSwitchToTv}
              className="vito-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <span>TV</span>
            </button>
            <button
              type="button"
              onClick={onOpenLab}
              className="vito-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <span>Lab</span>
            </button>
          </div>
        </div>

        {tab === 'search' && (
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar canal..."
            className="mt-3 w-full border border-vito-cyan/40 bg-vito-surface px-3 py-2.5 font-mono text-xs text-white placeholder-slate-400"
          />
        )}

        {tab === 'all' && (
          <div className="mt-3 flex space-x-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`shrink-0 px-3.5 py-1.5 font-heading text-xs font-bold uppercase ${
                  selectedCategory === cat
                    ? 'bg-vito-white text-vito-canvas'
                    : 'border border-vito-cyan/30 bg-vito-surface text-slate-200'
                }`}
                style={{ transform: 'skewX(-8deg)' }}
              >
                <span style={{ display: 'inline-block', transform: 'skewX(8deg)' }}>{cat}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="p-4">
        {videoStage}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {visibleChannels.map((ch, idx) => {
            const isFav = favorites.has(ch.channelId);
            const isActive = ch.channelId === activeChannelId;
            return (
              <div
                key={ch.channelId}
                style={{ animationDelay: `${Math.min(idx * 40, 280)}ms` }}
                className={`vito-animate-in vito-card p-4 ${isActive ? 'vito-card--active' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`vito-kicker ${isActive ? 'vito-kicker--accent' : ''}`}>
                    {isActive ? 'NO AR' : ch.quality}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(ch.channelId)}
                    className="min-h-[44px] px-2 font-mono text-xs font-bold text-vito-cyan"
                  >
                    {isFav ? '★ FAV' : '☆ FAV'}
                  </button>
                </div>
                <h3 className="mt-1 font-heading text-base font-bold text-white">{ch.title}</h3>
                <p className="font-mono text-xs text-slate-300">
                  {ch.category} // {ch.region}
                </p>
                <button
                  type="button"
                  onClick={() => onPlayChannel(ch)}
                  className="vito-btn-primary mt-3 min-h-[44px] w-full text-xs"
                >
                  <span>{isActive ? 'Reproduzindo' : 'Assistir Agora'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </main>

      <nav className="vito-safe-bottom fixed bottom-0 left-0 right-0 z-20 flex border-t-2 border-vito-electric/50 bg-vito-canvas/95">
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`min-h-[52px] flex-1 font-mono text-xs font-bold uppercase ${
            tab === 'all' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-400'
          }`}
        >
          Canais
        </button>
        <button
          type="button"
          onClick={() => setTab('fav')}
          className={`min-h-[52px] flex-1 font-mono text-xs font-bold uppercase ${
            tab === 'fav' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-400'
          }`}
        >
          Favoritos
        </button>
        <button
          type="button"
          onClick={() => setTab('search')}
          className={`min-h-[52px] flex-1 font-mono text-xs font-bold uppercase ${
            tab === 'search' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-400'
          }`}
        >
          Buscar
        </button>
      </nav>
    </div>
  );
};
