import React from 'react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';
import type { AccessFilter } from '../App.js';

interface DesktopShellProps {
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

const FILTER_TABS: readonly { id: AccessFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'playable', label: 'Reprodução Aprovada' },
  { id: 'official_link', label: 'Site Oficial' },
  { id: 'subscription_required', label: 'Assinatura (Oficial)' },
  { id: 'pending_or_unavailable', label: 'Revisão / Indisp.' },
];

export const DesktopShell: React.FC<DesktopShellProps> = ({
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
  return (
    <div className="relative z-10 flex min-h-screen text-vito-ice">
      <aside className="w-64 shrink-0 border-r-2 border-vito-electric/40 bg-vito-surface/95 p-5">
        <div className="mb-7">
          <div className="vito-brand text-2xl">
            <span className="vito-brand__badge">VITO</span>
            <span className="vito-brand__suffix">IPTV</span>
          </div>
          <div className="mt-3">
            <span className="vito-kicker">HTTPS • CATÁLOGO R03</span>
          </div>
        </div>

        <nav className="space-y-2" aria-label="Categorias">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`vito-focus-ring vito-nav-item px-3.5 py-2 text-xs ${
                  active
                    ? 'vito-nav-item--active'
                    : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
                }`}
              >
                <span>{cat}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-7 space-y-3 border-t border-vito-cyan/20 pt-5">
          <button
            type="button"
            onClick={onSwitchToTv}
            className="vito-focus-ring vito-btn-secondary w-full px-3 py-2.5 text-xs"
          >
            <span>Modo TV (10-Foot)</span>
          </button>
          <button
            type="button"
            onClick={onOpenLab}
            className="vito-focus-ring vito-btn-secondary w-full px-3 py-2.5 text-xs"
          >
            <span>Laboratório Técnico</span>
          </button>
        </div>
      </aside>

      <main className="relative flex-1 overflow-hidden p-6 lg:p-8">
        <div className="vito-watermark" aria-hidden="true">
          {selectedCategory}
        </div>

        <header className="vito-section-header relative z-10 mb-5 flex flex-wrap items-end justify-between">
          <div>
            <span className="vito-kicker mb-2">{channels.length} CANAIS EXIBIDOS</span>
            <h1 className="vito-display-title text-4xl text-vito-ice">{selectedCategory}</h1>
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar canal, rede ou região..."
            className="vito-focus-ring mt-3 w-72 border border-vito-cyan/40 bg-vito-surface px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-400"
          />
        </header>

        <div className="relative z-10 mb-6 flex flex-wrap items-center">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectAccessFilter(tab.id)}
              className={`vito-focus-ring mb-2 mr-2 px-3 py-1.5 font-mono text-xs font-bold uppercase ${
                accessFilter === tab.id
                  ? 'bg-vito-cyan text-vito-canvas'
                  : 'border border-vito-cyan/30 bg-vito-surface text-slate-200 hover:border-vito-cyan'
              }`}
              style={{ transform: 'skewX(-8deg)' }}
            >
              <span style={{ display: 'inline-block', transform: 'skewX(8deg)' }}>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="relative z-10">{videoStage}</div>

        <div className="relative z-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {channels.map((ch, idx) => {
            const isFav = favorites.has(ch.channelId);
            const isActive = ch.channelId === activeChannelId;
            const meta = ACCESS_LABELS[ch.accessStatus];
            const playable =
              ch.accessStatus === 'approved_direct' || ch.accessStatus === 'approved_embed';

            return (
              <div
                key={ch.channelId}
                style={{ animationDelay: `${Math.min(idx * 30, 240)}ms` }}
                className={`vito-animate-in vito-card p-4 ${isActive ? 'vito-card--active' : ''}`}
              >
                <div className="flex items-start justify-between">
                  <span className={`vito-kicker ${meta.accent || isActive ? 'vito-kicker--accent' : ''}`}>
                    {isActive && playable ? 'NO AR' : meta.tag}
                  </span>
                  <button
                    type="button"
                    aria-label={isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                    onClick={() => onToggleFavorite(ch.channelId)}
                    className="font-mono text-xs font-bold uppercase text-vito-cyan hover:text-white"
                  >
                    {isFav ? '★' : '☆'}
                  </button>
                </div>

                <h3 className="mt-3 font-heading text-lg font-bold leading-snug text-white">
                  {ch.title}
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-300">
                  {ch.modality.toUpperCase()} // {ch.region}
                </p>
                <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-400">
                  <span>{ch.network ?? ch.languages.join('/').toUpperCase()}</span>
                  {ch.epg?.available ? (
                    <span className="text-vito-cyan">EPG ({ch.epg.guidesCount})</span>
                  ) : (
                    <span>Sem EPG</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onPlayChannel(ch)}
                  className={`vito-focus-ring mt-4 w-full px-3 py-2 text-xs ${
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
    </div>
  );
};
