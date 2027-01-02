import React from 'react';
import type { CatalogItem } from '../../../../packages/core/src/index.js';
import {
  SECTION_LABELS,
  type AccessFilter,
  type AppSection,
} from '../utils/streaming.js';
import { SectionIcon } from '../components/SectionIcons.js';
import { VirtualizedCatalogGrid } from '../components/VirtualizedCatalogGrid.js';

interface DesktopShellProps {
  readonly workspaceTab: AppSection;
  readonly privatePlaylistsCount: number;
  readonly favoritesCount: number;
  readonly historyCount: number;
  readonly activeAddonsCount: number;
  readonly playableCount: number;
  readonly totalCatalogCount: number;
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

const NAV_ITEMS: readonly AppSection[] = [
  'home',
  'live',
  'movies',
  'series',
  'anime',
  'search',
  'favorites',
  'history',
  'addons',
  'playlists',
  'settings',
];

const FILTER_TABS: readonly { id: AccessFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'playable', label: 'Reproduzíveis no App' },
  { id: 'official_link', label: 'Site Oficial' },
  { id: 'subscription_required', label: 'Assinatura (Oficial)' },
  { id: 'pending_or_unavailable', label: 'Revisão / Indisp.' },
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

export const DesktopShell: React.FC<DesktopShellProps> = ({
  workspaceTab,
  privatePlaylistsCount,
  favoritesCount,
  historyCount,
  activeAddonsCount,
  playableCount,
  totalCatalogCount,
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
  const isCatalogView = CATALOG_SECTIONS.has(workspaceTab);
  const showAccessFilters =
    workspaceTab === 'live' ||
    workspaceTab === 'movies' ||
    workspaceTab === 'series' ||
    workspaceTab === 'anime' ||
    workspaceTab === 'search';

  const getBadgeCount = (section: AppSection): number | null => {
    if (section === 'favorites') return favoritesCount;
    if (section === 'history') return historyCount;
    if (section === 'addons') return activeAddonsCount;
    if (section === 'playlists') return privatePlaylistsCount;
    return null;
  };

  const sectionHeading =
    workspaceTab === 'live' && selectedCategory !== 'Todos'
      ? selectedCategory
      : SECTION_LABELS[workspaceTab];

  const handleGlobalSearch = (val: string) => {
    onSearchChange(val);
    if (
      val.trim().length > 0 &&
      (workspaceTab === 'home' ||
        workspaceTab === 'history' ||
        workspaceTab === 'addons' ||
        workspaceTab === 'settings')
    ) {
      onSelectWorkspaceTab('search');
    }
  };

  return (
    <div className="relative z-10 flex min-h-screen text-vito-ice">
      {/* Sticky Left Persona Navigation Rail */}
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col overflow-y-auto border-r-2 border-vito-electric/40 bg-vito-surface p-4">
        <div className="mb-5 border-b border-vito-cyan/20 pb-4">
          <button
            type="button"
            onClick={() => onSelectWorkspaceTab('home')}
            className="vito-focus-ring vito-brand text-2xl"
          >
            <span className="vito-brand__badge">VITO</span>
            <span className="vito-brand__suffix">IPTV</span>
          </button>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="vito-kicker !text-[10px]">STREAMING • R08</span>
          </div>
        </div>

        <nav className="space-y-1" aria-label="Navegação principal">
          {NAV_ITEMS.map((section) => {
            const active = workspaceTab === section;
            const count = getBadgeCount(section);
            return (
              <button
                key={section}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectWorkspaceTab(section)}
                className={`vito-focus-ring vito-nav-item px-3 py-2 text-xs ${
                  active
                    ? 'vito-nav-item--active'
                    : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
                }`}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-2.5">
                    <SectionIcon section={section} className="h-4 w-4 shrink-0" />
                    <span>{SECTION_LABELS[section]}</span>
                  </span>
                  {count !== null && (
                    <span
                      className={`px-1.5 py-0.5 font-mono text-[10px] ${
                        active ? 'bg-vito-canvas text-vito-cyan' : 'bg-vito-canvas/70 text-slate-300'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Categorias contextuais na aba TV ao Vivo */}
        {workspaceTab === 'live' && categories.length > 1 && (
          <div className="mt-5 border-t border-vito-cyan/20 pt-4">
            <p className="mb-2 px-1 font-mono text-[10px] font-bold uppercase tracking-wider text-vito-cyan">
              Categorias ao Vivo
            </p>
            <div className="space-y-1">
              {categories.slice(0, 18).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onSelectCategory(cat)}
                    className={`vito-focus-ring block w-full truncate px-2.5 py-1.5 text-left font-mono text-[11px] ${
                      active
                        ? 'border-l-2 border-vito-accent bg-vito-deep text-white'
                        : 'text-slate-300 hover:bg-vito-canvas hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-auto space-y-2 border-t border-vito-cyan/20 pt-4">
          <div className="border border-vito-cyan/20 bg-vito-canvas px-2.5 py-2 font-mono text-[10px] text-slate-300">
            <div className="flex justify-between">
              <span>Reproduzíveis:</span>
              <strong className="text-vito-cyan">{playableCount.toLocaleString('pt-BR')}</strong>
            </div>
            <div className="mt-0.5 flex justify-between">
              <span>Catalogado:</span>
              <strong className="text-white">{totalCatalogCount.toLocaleString('pt-BR')}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={onSwitchToTv}
            className="vito-focus-ring vito-btn-secondary w-full px-3 py-2 text-xs"
          >
            <span>Modo TV (10-Foot)</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area (document scroll for smooth window virtualization) */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Unified Search Bar (solid background, zero backdrop-filter) */}
        <header className="sticky top-0 z-30 border-b border-vito-cyan/25 bg-vito-canvas px-6 py-3 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <input
                type="search"
                aria-label="Buscar canais, filmes, séries ou anime"
                value={searchQuery}
                onChange={(e) => handleGlobalSearch(e.target.value)}
                placeholder="Buscar canal ao vivo, filme, série, anime ou região..."
                className="vito-focus-ring w-full max-w-lg border border-vito-cyan/40 bg-vito-surface px-3.5 py-2 font-mono text-xs text-white placeholder-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="vito-focus-ring border border-vito-cyan/30 px-2.5 py-2 font-mono text-xs text-slate-300 hover:text-white"
                >
                  Limpar
                </button>
              )}
            </div>

            {isCatalogView && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar por país"
                  value={selectedCountry}
                  onChange={(e) => onSelectCountry(e.target.value)}
                  className="vito-focus-ring border border-vito-cyan/40 bg-vito-surface px-2.5 py-2 font-mono text-xs text-white"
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
                  className="vito-focus-ring border border-vito-cyan/40 bg-vito-surface px-2.5 py-2 font-mono text-xs text-white"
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
        </header>

        <main className="relative min-w-0 flex-1 p-6 lg:p-8">
          <div className="vito-watermark" aria-hidden="true">
            {sectionHeading}
          </div>

          <div className="relative z-10">{videoStage}</div>

          {workspaceTab === 'home' && <div className="relative z-10">{homeView}</div>}

          {workspaceTab === 'addons' && <div className="relative z-10">{addonPanel}</div>}

          {workspaceTab === 'history' && <div className="relative z-10">{historyPanel}</div>}

          {workspaceTab === 'settings' && <div className="relative z-10">{settingsPanel}</div>}

          {isCatalogView && (
            <div className="relative z-10 min-w-0">
              <div className="vito-section-header mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <span className="vito-kicker mb-2">
                    {items.length.toLocaleString('pt-BR')} ITENS EXIBIDOS
                  </span>
                  <h1 className="vito-display-title text-4xl text-vito-ice">{sectionHeading}</h1>
                </div>

                {showAccessFilters && (
                  <div className="flex flex-wrap items-center">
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
                        <span style={{ display: 'inline-block', transform: 'skewX(8deg)' }}>
                          {tab.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {workspaceTab === 'playlists' && playlistPanel}

              <VirtualizedCatalogGrid
                items={items}
                activeItemId={activeItemId}
                activeChannelId={activeChannelId}
                favorites={favorites}
                emptyMessage={
                  workspaceTab === 'playlists'
                    ? 'Nenhuma playlist particular importada ainda. Use o painel acima para importar um arquivo .m3u/.m3u8, colar texto ou carregar o exemplo HTTPS.'
                    : workspaceTab === 'movies' || workspaceTab === 'series' || workspaceTab === 'anime'
                      ? 'Nenhum item encontrado com os filtros atuais. Ative o catálogo QA ou instale um addon compatível na aba Addons.'
                      : 'Nenhum item corresponde aos filtros selecionados.'
                }
                onPlay={onPlayItem}
                onOpenDetails={onOpenDetails}
                onToggleFavorite={onToggleFavorite}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
