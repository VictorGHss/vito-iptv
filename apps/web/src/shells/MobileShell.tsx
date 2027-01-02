import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CatalogItem } from '../../../../packages/core/src/index.js';
import {
  SECTION_LABELS,
  type AccessFilter,
  type AppSection,
} from '../utils/streaming.js';
import { VirtualizedCatalogGrid } from '../components/VirtualizedCatalogGrid.js';

interface MobileShellProps {
  readonly workspaceTab: AppSection;
  readonly privatePlaylistsCount: number;
  readonly favoritesCount: number;
  readonly historyCount: number;
  readonly activeAddonsCount: number;
  readonly items: readonly CatalogItem[];
  readonly categories: readonly string[];
  readonly countries: readonly string[];
  readonly languages: readonly string[];
  readonly selectedCategory: string;
  readonly selectedCountry: string;
  readonly selectedLanguage: string;
  readonly accessFilter: AccessFilter;
  readonly searchQuery: string;
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly homeView: React.ReactNode;
  readonly playlistPanel: React.ReactNode;
  readonly addonPanel: React.ReactNode;
  readonly historyPanel: React.ReactNode;
  readonly settingsPanel: React.ReactNode;
  readonly videoStage: React.ReactNode;
  readonly onSelectWorkspaceTab: (tab: AppSection) => void;
  readonly onSelectCategory: (cat: string) => void;
  readonly onSelectCountry: (country: string) => void;
  readonly onSelectLanguage: (lang: string) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onSearchChange: (q: string) => void;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onOpenDetails: (item: CatalogItem) => void;
  readonly onToggleFavorite: (favKey: string) => void;
  readonly onSwitchToTv: () => void;
}

const HEADER_PILLS: readonly { id: AppSection; label: string }[] = [
  { id: 'movies', label: 'Filmes' },
  { id: 'series', label: 'Séries' },
  { id: 'anime', label: 'Anime' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'history', label: 'Histórico' },
  { id: 'playlists', label: 'Listas' },
  { id: 'settings', label: 'Config' },
];

const CATALOG_SECTIONS: ReadonlySet<AppSection> = new Set([
  'live',
  'movies',
  'series',
  'anime',
  'search',
  'favorites',
  'playlists',
]);

export const MobileShell: React.FC<MobileShellProps> = ({
  workspaceTab,
  privatePlaylistsCount,
  activeAddonsCount,
  items,
  categories,
  countries,
  languages,
  selectedCategory,
  selectedCountry,
  selectedLanguage,
  accessFilter,
  searchQuery,
  activeItemId,
  activeChannelId,
  favorites,
  homeView,
  playlistPanel,
  addonPanel,
  historyPanel,
  settingsPanel,
  videoStage,
  onSelectWorkspaceTab,
  onSelectCategory,
  onSelectCountry,
  onSelectLanguage,
  onSelectAccessFilter,
  onSearchChange,
  onPlayItem,
  onOpenDetails,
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

  useLayoutEffect(() => {
    if (!activeChannelId || window.scrollY <= 0) return;
    // The stage opens above the catalog in the document's scroll container.
    setHeaderHidden(false);
    window.scrollTo(0, 0);
  }, [activeChannelId, activeItemId]);

  const openSearch = () => {
    flushSync(() => {
      if (!CATALOG_SECTIONS.has(workspaceTab)) {
        onSelectWorkspaceTab('search');
      }
      setHeaderHidden(false);
      setShowSearch(true);
    });
    searchInput.current?.focus({ preventScroll: true });
  };

  const isCatalogView = CATALOG_SECTIONS.has(workspaceTab);
  const showAccessFilters =
    workspaceTab === 'live' ||
    workspaceTab === 'movies' ||
    workspaceTab === 'series' ||
    workspaceTab === 'anime' ||
    workspaceTab === 'search';

  return (
    <div className="vito-mobile relative z-10 min-w-0 text-vito-ice">
      <header
        className="vito-mobile-header z-20 border-b-2 border-vito-electric/50 bg-vito-canvas"
        data-hidden={headerHidden && !showSearch}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectWorkspaceTab('home')}
            className="vito-brand text-xl"
          >
            <span className="vito-brand__badge">VITO</span>
            <span className="vito-brand__suffix">IPTV</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (showSearch) {
                  setShowSearch(false);
                  onSearchChange('');
                } else {
                  openSearch();
                }
              }}
              className="vito-btn-secondary px-2.5 py-1.5 text-[11px]"
            >
              <span>{showSearch ? 'Fechar' : 'Buscar'}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToTv}
              className="vito-btn-secondary px-2.5 py-1.5 text-[11px]"
            >
              <span>TV</span>
            </button>
          </div>
        </div>

        {/* Horizontal scrollable section pills */}
        <div
          className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1"
          aria-label="Mais seções"
        >
          {HEADER_PILLS.map((pill) => {
            const active = workspaceTab === pill.id;
            const suffix = pill.id === 'playlists' && privatePlaylistsCount > 0 ? ` (${privatePlaylistsCount})` : '';
            return (
              <button
                key={pill.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectWorkspaceTab(pill.id)}
                className={`shrink-0 px-3 py-1 font-heading text-[11px] font-bold uppercase ${
                  active
                    ? 'bg-vito-white text-vito-canvas'
                    : 'border border-vito-cyan/30 bg-vito-surface text-slate-200'
                }`}
                style={{ transform: 'skewX(-8deg)' }}
              >
                <span style={{ display: 'inline-block', transform: 'skewX(8deg)' }}>
                  {pill.label}
                  {suffix}
                </span>
              </button>
            );
          })}
        </div>

        {showSearch && (
          <div className="mt-2.5 space-y-2">
            <input
              type="search"
              ref={searchInput}
              aria-label="Buscar canal"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (!CATALOG_SECTIONS.has(workspaceTab)) {
                  onSelectWorkspaceTab('search');
                }
              }}
              placeholder="Buscar canal, filme, série ou região..."
              className="w-full border border-vito-cyan/40 bg-vito-surface px-3 py-2 font-mono text-base text-white placeholder-slate-400"
            />
            {isCatalogView && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filtrar por país"
                  value={selectedCountry}
                  onChange={(e) => onSelectCountry(e.target.value)}
                  className="min-w-0 border border-vito-cyan/40 bg-vito-surface px-2 py-1.5 font-mono text-xs text-white"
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
                  className="min-w-0 border border-vito-cyan/40 bg-vito-surface px-2 py-1.5 font-mono text-xs text-white"
                >
                  {languages.map((l) => (
                    <option key={l} value={l}>
                      Idioma: {l.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {showAccessFilters && (
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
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
                className={`shrink-0 px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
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

        {workspaceTab === 'live' && categories.length > 1 && (
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`shrink-0 px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                  selectedCategory === cat
                    ? 'border border-vito-accent bg-vito-deep text-white'
                    : 'border border-vito-cyan/25 bg-vito-surface text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="min-w-0 p-3 sm:p-4">
        {videoStage}

        {workspaceTab === 'home' && homeView}
        {workspaceTab === 'addons' && addonPanel}
        {workspaceTab === 'history' && historyPanel}
        {workspaceTab === 'settings' && settingsPanel}

        {isCatalogView && (
          <div className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-vito-cyan/20 pb-1.5">
              <h1 className="font-display text-2xl uppercase text-white">
                {workspaceTab === 'live' && selectedCategory !== 'Todos'
                  ? selectedCategory
                  : SECTION_LABELS[workspaceTab]}
              </h1>
              <span className="shrink-0 font-mono text-[11px] text-vito-cyan">
                {items.length.toLocaleString('pt-BR')} itens
              </span>
            </div>

            {workspaceTab === 'playlists' && playlistPanel}

            <VirtualizedCatalogGrid
              items={items}
              activeItemId={activeItemId}
              activeChannelId={activeChannelId}
              favorites={favorites}
              mobile
              emptyMessage={
                workspaceTab === 'playlists'
                  ? 'Importe sua playlist .m3u/.m3u8 no painel acima para assistir.'
                  : workspaceTab === 'movies' || workspaceTab === 'series' || workspaceTab === 'anime'
                    ? 'Nenhum item encontrado. Ative o catálogo QA ou instale um addon em Addons.'
                    : 'Nenhum canal encontrado com os filtros atuais.'
              }
              onPlay={onPlayItem}
              onOpenDetails={onOpenDetails}
              onToggleFavorite={onToggleFavorite}
            />
          </div>
        )}
      </main>

      {/* Fixed Bottom Nav (R07 safe-area + exact accessible button names) */}
      <nav
        className="vito-mobile-nav fixed bottom-0 left-0 right-0 z-20 flex border-t-2 border-vito-electric/50 bg-vito-canvas"
        aria-label="Navegação inferior"
      >
        <button
          type="button"
          onClick={() => onSelectWorkspaceTab('home')}
          className={`min-h-[52px] min-w-0 flex-1 font-mono text-[11px] font-bold uppercase ${
            workspaceTab === 'home' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-300'
          }`}
        >
          Início
        </button>
        <button
          type="button"
          onClick={() => onSelectWorkspaceTab('live')}
          className={`min-h-[52px] min-w-0 flex-1 font-mono text-[11px] font-bold uppercase ${
            workspaceTab === 'live' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-300'
          }`}
        >
          TV
        </button>
        <button
          type="button"
          className="min-h-[52px] min-w-0 flex-1 font-mono text-[11px] font-bold uppercase text-vito-cyan"
          onClick={openSearch}
        >
          Buscar
        </button>
        <button
          type="button"
          onClick={() => onSelectWorkspaceTab('addons')}
          className={`min-h-[52px] min-w-0 flex-1 font-mono text-[11px] font-bold uppercase ${
            workspaceTab === 'addons' ? 'border-t-2 border-vito-accent text-vito-cyan' : 'text-slate-300'
          }`}
        >
          Addons{activeAddonsCount > 0 ? ` (${activeAddonsCount})` : ''}
        </button>
        <button
          type="button"
          className="min-h-[52px] min-w-0 flex-1 font-mono text-[11px] font-bold uppercase text-vito-cyan"
          onClick={() => {
            setHeaderHidden(false);
            window.scrollTo(0, 0);
          }}
        >
          Topo
        </button>
      </nav>
    </div>
  );
};
