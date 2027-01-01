import React, { useEffect, useRef, useState } from 'react';
import { isPlayableInApp, type CatalogChannel } from '../../../../packages/core/src/index.js';
import { flushSync } from 'react-dom';
import type { AccessFilter, WorkspaceTab } from '../App.js';

interface MobileShellProps {
  readonly workspaceTab: WorkspaceTab;
  readonly privatePlaylistsCount: number;
  readonly channels: readonly CatalogChannel[];
  readonly categories: readonly string[];
  readonly countries: readonly string[];
  readonly languages: readonly string[];
  readonly selectedCategory: string;
  readonly selectedCountry: string;
  readonly selectedLanguage: string;
  readonly accessFilter: AccessFilter;
  readonly searchQuery: string;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly playlistPanel: React.ReactNode;
  readonly videoStage: React.ReactNode;
  readonly onSelectWorkspaceTab: (tab: WorkspaceTab) => void;
  readonly onSelectCategory: (cat: string) => void;
  readonly onSelectCountry: (country: string) => void;
  readonly onSelectLanguage: (lang: string) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onSearchChange: (q: string) => void;
  readonly onPlayChannel: (ch: CatalogChannel) => void;
  readonly onToggleFavorite: (channelId: string) => void;
  readonly onSwitchToTv: () => void;
}

const ACCESS_LABELS: Record<CatalogChannel['accessStatus'], { tag: string; cta: string; accent: boolean }> = {
  approved_direct: { tag: 'APROVADO • HLS', cta: 'Assistir Agora', accent: true },
  approved_embed: { tag: 'EMBED OFICIAL', cta: 'Player Oficial', accent: true },
  user_playlist: { tag: 'LISTA PARTICULAR', cta: 'Reproduzir', accent: true },
  official_link: { tag: 'SITE OFICIAL', cta: 'Ver Site Oficial', accent: false },
  subscription_required: { tag: 'ASSINATURA', cta: 'Serviço Oficial', accent: false },
  pending_review: { tag: 'EM REVISÃO', cta: 'Ver Portal', accent: false },
  unavailable: { tag: 'INDISPONÍVEL', cta: 'Ver Status', accent: false },
};

export const MobileShell: React.FC<MobileShellProps> = ({
  workspaceTab,
  privatePlaylistsCount,
  channels,
  categories,
  countries,
  languages,
  selectedCategory,
  selectedCountry,
  selectedLanguage,
  accessFilter,
  searchQuery,
  activeChannelId,
  favorites,
  playlistPanel,
  videoStage,
  onSelectWorkspaceTab,
  onSelectCategory,
  onSelectCountry,
  onSelectLanguage,
  onSelectAccessFilter,
  onSearchChange,
  onPlayChannel,
  onToggleFavorite,
  onSwitchToTv,
}) => {
  const [showSearch, setShowSearch] = useState<boolean>(false);

  const [headerHidden, setHeaderHidden] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let anchor = Math.max(0, window.scrollY);
    const onScroll = () => {
      const next = Math.max(0, window.scrollY);
      if (next < 32) setHeaderHidden(false);
      if (Math.abs(next - anchor) < 12) return;
      setHeaderHidden(next > 100 && next > anchor);
      anchor = next;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const openSearch = () => {
    flushSync(() => {
      onSelectWorkspaceTab('catalog');
      setHeaderHidden(false);
      setShowSearch(true);
    });
    searchInput.current?.focus({ preventScroll: true });
  };

  return (
    <div className="vito-mobile relative z-10 text-vito-ice">
      <header className="vito-mobile-header z-20 border-b-2 border-vito-electric/50 bg-vito-canvas/95" data-hidden={headerHidden && !showSearch}>
        <div className="flex items-center justify-between">
          <div className="vito-brand text-xl">
            <span className="vito-brand__badge">VITO</span>
            <span className="vito-brand__suffix">IPTV</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (showSearch) { setShowSearch(false); onSearchChange(''); }
                else openSearch();
              }}
              className="vito-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <span>{showSearch ? 'Fechar Busca' : 'Buscar'}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToTv}
              className="vito-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <span>TV</span>
            </button>
          </div>
        </div>

        {showSearch && (
          <div className="mt-3 space-y-2">
            <input
              type="search"
              ref={searchInput}
              aria-label="Buscar canal"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar canal, rede ou região..."
              className="w-full border border-vito-cyan/40 bg-vito-surface px-3 py-2 font-mono text-base text-white placeholder-slate-400"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filtrar por país"
                value={selectedCountry}
                onChange={(e) => onSelectCountry(e.target.value)}
                className="border border-vito-cyan/40 bg-vito-surface px-2 py-1.5 font-mono text-xs text-white"
              >
                {countries.map((c) => (
                  <option key={c} value={c}>
                    País: {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar por idioma"
                value={selectedLanguage}
                onChange={(e) => onSelectLanguage(e.target.value)}
                className="border border-vito-cyan/40 bg-vito-surface px-2 py-1.5 font-mono text-xs text-white"
              >
                {languages.map((l) => (
                  <option key={l} value={l}>
                    Idioma: {l.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {workspaceTab === 'catalog' && (
          <div className="mt-3 flex space-x-2 overflow-x-auto pb-1">
            {([
              ['all', 'Todos'],
              ['playable', 'Reproduzíveis'],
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
        )}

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
      </header>

      <main className="p-4">
        {workspaceTab === 'playlists' && playlistPanel}
        {videoStage}

        {channels.length === 0 ? (
          <div className="vito-surface-block p-4 font-mono text-xs text-slate-300">
            {workspaceTab === 'playlists'
              ? 'Importe sua playlist .m3u/.m3u8 no painel acima para assistir.'
              : 'Nenhum canal encontrado com os filtros atuais.'}
          </div>
        ) : (
          <div className="vito-mobile-grid grid gap-2">
            {channels.map((ch, idx) => {
              const isFav = favorites.has(ch.channelId);
              const isActive = ch.channelId === activeChannelId;
              const meta = ACCESS_LABELS[ch.accessStatus];
              const playable = isPlayableInApp(ch);

              return (
                <div
                  key={ch.channelId}
                  style={{ animationDelay: `${Math.min(idx * 25, 180)}ms` }}
                  className={`vito-animate-in vito-card min-w-0 p-2 ${isActive ? 'vito-card--active' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`vito-kicker ${meta.accent || isActive ? 'vito-kicker--accent' : ''}`}>
                      {isActive && playable ? 'NO AR' : meta.tag}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(ch.channelId)}
                      aria-label={isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                      aria-pressed={isFav}
                      className="min-h-[44px] min-w-[44px] px-1 font-mono text-xs font-bold text-vito-cyan"
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                  </div>
                  <h3 className="mt-1 font-heading break-words text-sm font-bold text-white">{ch.title}</h3>
                  <details className="mt-1 break-words font-mono text-xs text-slate-300">
                    <summary className="cursor-pointer">Detalhes</summary>
                    {ch.modality.toUpperCase()} // {ch.region}{' '}
                    {ch.epg?.available ? `• EPG (${ch.epg.guidesCount})` : ''}
                  </details>
                  <button
                    type="button"
                    onClick={() => onPlayChannel(ch)}
                    className={`mt-1 min-h-[44px] w-full text-xs ${
                      playable ? 'vito-btn-primary' : 'vito-btn-secondary'
                    }`}
                  >
                    <span>{isActive && playable ? 'Reproduzindo' : meta.cta}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <nav className="vito-mobile-nav fixed bottom-0 left-0 right-0 z-20 flex border-t-2 border-vito-electric/50 bg-vito-canvas/95">
        <button
          type="button"
          onClick={() => onSelectWorkspaceTab('catalog')}
          className={`min-h-[52px] flex-1 font-mono text-xs font-bold uppercase ${
            workspaceTab === 'catalog' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-400'
          }`}
        >
          Catálogo
        </button>
        <button
          type="button"
          onClick={() => onSelectWorkspaceTab('playlists')}
          className={`min-h-[52px] flex-1 font-mono text-xs font-bold uppercase ${
            workspaceTab === 'playlists' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-400'
          }`}
        >
          Listas ({privatePlaylistsCount})
        </button>
        <button
          type="button"
          onClick={() => onSelectWorkspaceTab('favorites')}
          className={`min-h-[52px] flex-1 font-mono text-xs font-bold uppercase ${
            workspaceTab === 'favorites' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-400'
          }`}
        >
          Favoritos
        </button>
        <button type="button" className="min-h-[52px] flex-1 text-xs text-vito-cyan" onClick={openSearch}>Buscar</button>
        <button type="button" className="min-h-[52px] flex-1 text-xs text-vito-cyan" onClick={() => { setHeaderHidden(false); window.scrollTo(0, 0); }}>Topo</button>
      </nav>
    </div>
  );
};
