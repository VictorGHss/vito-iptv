import React, { useState } from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';
import type { AccessFilter } from '../App.js';

interface MobileShellProps {
  readonly channels: readonly CatalogChannel[];
  readonly categories: readonly string[];
  readonly selectedCategory: string;
  readonly accessFilter: AccessFilter;
  readonly searchQuery: string;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly videoStage: React.ReactNode;
  readonly onSelectCategory: (cat: string) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onSearchChange: (q: string) => void;
  readonly onPlayChannel: (ch: CatalogChannel) => void;
  readonly onToggleFavorite: (channelId: string) => void;
  readonly onOpenLab: () => void;
  readonly onSwitchToTv: () => void;
}

const ACCESS_LABELS: Record<CatalogChannel['accessStatus'], { tag: string; cta: string; accent: boolean }> = {
  approved_direct: { tag: 'APROVADO • HLS', cta: 'Assistir Agora', accent: true },
  approved_embed: { tag: 'EMBED OFICIAL', cta: 'Player Oficial', accent: true },
  official_link: { tag: 'SITE OFICIAL', cta: 'Ver Site Oficial', accent: false },
  subscription_required: { tag: 'ASSINATURA', cta: 'Serviço Oficial', accent: false },
  pending_review: { tag: 'EM REVISÃO', cta: 'Ver Portal', accent: false },
  unavailable: { tag: 'INDISPONÍVEL', cta: 'Ver Status', accent: false },
};

export const MobileShell: React.FC<MobileShellProps> = ({
  channels,
  categories,
  selectedCategory,
  accessFilter,
  searchQuery,
  activeChannelId,
  favorites,
  videoStage,
  onSelectCategory,
  onSelectAccessFilter,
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
            placeholder="Buscar canal, rede ou região..."
            className="mt-3 w-full border border-vito-cyan/40 bg-vito-surface px-3 py-2.5 font-mono text-xs text-white placeholder-slate-400"
          />
        )}

        {tab === 'all' && (
          <>
            <div className="mt-3 flex space-x-2 overflow-x-auto pb-1">
              {([
                ['all', 'Todos'],
                ['playable', 'Aprovados'],
                ['official_link', 'Site Oficial'],
                ['subscription_required', 'Assinatura'],
                ['pending_or_unavailable', 'Revisão/Indisp.'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectAccessFilter(id)}
                  className={`shrink-0 px-3 py-1 font-mono text-[11px] font-bold uppercase ${
                    accessFilter === id
                      ? 'bg-vito-cyan text-vito-canvas'
                      : 'border border-vito-cyan/30 bg-vito-surface text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex space-x-2 overflow-x-auto pb-1">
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
          </>
        )}
      </header>

      <main className="p-4">
        {videoStage}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {visibleChannels.map((ch, idx) => {
            const isFav = favorites.has(ch.channelId);
            const isActive = ch.channelId === activeChannelId;
            const meta = ACCESS_LABELS[ch.accessStatus];
            const playable =
              ch.accessStatus === 'approved_direct' || ch.accessStatus === 'approved_embed';

            return (
              <div
                key={ch.channelId}
                style={{ animationDelay: `${Math.min(idx * 30, 210)}ms` }}
                className={`vito-animate-in vito-card p-4 ${isActive ? 'vito-card--active' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`vito-kicker ${meta.accent || isActive ? 'vito-kicker--accent' : ''}`}>
                    {isActive && playable ? 'NO AR' : meta.tag}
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
                  {ch.modality.toUpperCase()} // {ch.region}{' '}
                  {ch.epg?.available ? `• EPG (${ch.epg.guidesCount})` : ''}
                </p>
                <button
                  type="button"
                  onClick={() => onPlayChannel(ch)}
                  className={`mt-3 min-h-[44px] w-full text-xs ${
                    playable ? 'vito-btn-primary' : 'vito-btn-secondary'
                  }`}
                >
                  <span>{isActive && playable ? 'Reproduzindo' : meta.cta}</span>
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
