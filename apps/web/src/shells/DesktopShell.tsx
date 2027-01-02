import React from 'react';
import type {
  CatalogItem,
  CatalogRegionScope,
} from '../../../../packages/core/src/index.js';
import {
  SECTION_LABELS,
  type AccessFilter,
  type AppSection,
} from '../utils/streaming.js';
import { CloseIcon, SearchIcon, SectionIcon, TvIcon } from '../components/SectionIcons.js';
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
  readonly regionScope?: CatalogRegionScope;
  readonly onChangeRegionScope?: (scope: CatalogRegionScope) => void;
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

const PRIMARY_NAV: readonly AppSection[] = ['home', 'live', 'movies', 'series', 'anime'];
const LIBRARY_NAV: readonly AppSection[] = [
  'favorites',
  'history',
  'addons',
  'playlists',
  'settings',
];

const FILTER_TABS: readonly { id: AccessFilter; label: string }[] = [
  { id: 'playable', label: 'No app' },
  { id: 'all', label: 'Todos' },
  { id: 'official_link', label: 'Site oficial' },
  { id: 'subscription_required', label: 'Assinatura' },
  { id: 'pending_or_unavailable', label: 'Em revisão' },
];

const REGION_OPTIONS: readonly { id: CatalogRegionScope; label: string }[] = [
  { id: 'br_pt', label: 'Brasil' },
  { id: 'international', label: 'Internacional' },
  { id: 'all', label: 'Todos' },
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
  regionScope,
  onChangeRegionScope,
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
    if (section === 'favorites') return favoritesCount > 0 ? favoritesCount : null;
    if (section === 'history') return historyCount > 0 ? historyCount : null;
    if (section === 'addons') return activeAddonsCount > 0 ? activeAddonsCount : null;
    if (section === 'playlists') return privatePlaylistsCount > 0 ? privatePlaylistsCount : null;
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

  const getEmptyState = (): {
    title: string;
    message: string;
    ctaLabel?: string;
    onAction?: () => void;
  } => {
    if (workspaceTab === 'favorites') {
      return {
        title: 'Nenhum favorito salvo ainda',
        message: 'Clique na estrela de um canal, filme ou série para montá-los aqui.',
        ctaLabel: 'Explorar TV ao vivo',
        onAction: () => onSelectWorkspaceTab('live'),
      };
    }
    if (workspaceTab === 'playlists') {
      return {
        title: 'Nenhuma playlist particular importada',
        message: 'Use o painel acima para enviar um arquivo .m3u/.m3u8, colar texto ou carregar o exemplo HTTPS.',
      };
    }
    if (workspaceTab === 'movies' || workspaceTab === 'series' || workspaceTab === 'anime') {
      return {
        title: `Nenhum item em ${SECTION_LABELS[workspaceTab]}`,
        message: 'Mude o filtro para “Todos” ou instale addons compatíveis na seção Addons.',
        ctaLabel: accessFilter !== 'all' ? 'Mostrar todos' : 'Gerenciar addons',
        onAction: () =>
          accessFilter !== 'all' ? onSelectAccessFilter('all') : onSelectWorkspaceTab('addons'),
      };
    }
    return {
      title: 'Nenhum item encontrado',
      message: 'Nenhum resultado corresponde à sua busca ou filtros atuais.',
      ctaLabel: 'Limpar filtros',
      onAction: () => {
        onSearchChange('');
        onSelectCategory('Todos');
        onSelectCountry('Todos');
        onSelectLanguage('Todos');
        onSelectAccessFilter('all');
      },
    };
  };

  const emptyState = getEmptyState();

  const renderNavButton = (section: AppSection) => {
    const active = workspaceTab === section;
    const count = getBadgeCount(section);
    return (
      <button
        key={section}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => onSelectWorkspaceTab(section)}
        className={`vito-focus-ring vito-nav-item justify-between gap-2 px-3 py-2.5 text-sm ${
          active
            ? 'vito-nav-item--active'
            : 'text-[#9cb4d4] hover:bg-[#0e1d36] hover:text-white'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <SectionIcon
            section={section}
            className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#38bdf8]' : ''}`}
          />
          <span className="truncate">{SECTION_LABELS[section]}</span>
        </span>
        {count !== null && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              active ? 'bg-[#0e7cff]/25 text-[#cfe8ff]' : 'bg-[#0e1d36] text-[#8ea7c7]'
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="relative z-10 flex min-h-screen text-[#f1f6fd]">
      {/* Sidebar slim e limpa (sem caixa diagnóstica administrativa) */}
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-[rgba(148,184,232,0.12)] bg-[#07101f] px-3 py-5">
        <div className="mb-6 px-2">
          <button
            type="button"
            onClick={() => onSelectWorkspaceTab('home')}
            className="vito-focus-ring vito-brand rounded-lg text-xl"
          >
            <span className="vito-brand__badge">V</span>
            <span className="vito-brand__suffix">Vito IPTV</span>
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto" aria-label="Navegação principal">
          <div className="space-y-1">{PRIMARY_NAV.map(renderNavButton)}</div>
          <div className="my-3 border-t border-[rgba(148,184,232,0.1)]" aria-hidden="true" />
          <div className="space-y-1">{LIBRARY_NAV.map(renderNavButton)}</div>
        </nav>

        <div className="mt-4 border-t border-[rgba(148,184,232,0.1)] pt-3">
          <button
            type="button"
            onClick={onSwitchToTv}
            className="vito-focus-ring vito-btn-secondary w-full justify-start px-3 py-2.5 text-sm"
          >
            <TvIcon className="h-[18px] w-[18px] text-[#38bdf8]" />
            <span>Modo TV</span>
          </button>
        </div>
      </aside>

      {/* Área principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar compacta (sólida, zero backdrop-filter) */}
        <header
          data-vito-sticky-header="true"
          className="sticky top-0 z-30 border-b border-[rgba(148,184,232,0.12)] bg-[#050c18] px-6 py-3 lg:px-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex min-w-0 flex-1 items-center max-w-md">
              <SearchIcon className="pointer-events-none absolute left-3 h-4 w-4 text-[#7c95b8]" />
              <input
                type="search"
                aria-label="Buscar canais, filmes, séries ou anime"
                value={searchQuery}
                onChange={(e) => handleGlobalSearch(e.target.value)}
                placeholder="Buscar canais, filmes, séries..."
                className="vito-focus-ring w-full rounded-xl border border-[rgba(148,184,232,0.16)] bg-[#0b1629] py-2 pl-9 pr-9 text-sm text-white placeholder-[#7c95b8]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => onSearchChange('')}
                  className="vito-focus-ring absolute right-2 rounded-lg p-1 text-[#8ea7c7] hover:text-white"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {regionScope && onChangeRegionScope && (
                <div
                  role="group"
                  aria-label="Escopo regional do catálogo"
                  className="flex items-center rounded-xl border border-[rgba(148,184,232,0.14)] bg-[#0b1629] p-0.5"
                >
                  {REGION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={regionScope === opt.id}
                      onClick={() => onChangeRegionScope(opt.id)}
                      className={`vito-focus-ring rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors ${
                        regionScope === opt.id
                          ? 'bg-[#0e7cff] text-white'
                          : 'text-[#9cb4d4] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {isCatalogView && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Filtrar por país"
                    value={selectedCountry}
                    onChange={(e) => onSelectCountry(e.target.value)}
                    className="vito-focus-ring rounded-xl border border-[rgba(148,184,232,0.16)] bg-[#0b1629] px-2.5 py-2 text-xs text-[#e6f3ff]"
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
                    className="vito-focus-ring rounded-xl border border-[rgba(148,184,232,0.16)] bg-[#0b1629] px-2.5 py-2 text-xs text-[#e6f3ff]"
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
          </div>
        </header>

        <main className="relative min-w-0 flex-1 px-6 py-6 lg:px-8">
          <div className="relative z-10">{videoStage}</div>

          {workspaceTab === 'home' && <div className="relative z-10">{homeView}</div>}
          {workspaceTab === 'addons' && <div className="relative z-10">{addonPanel}</div>}
          {workspaceTab === 'history' && <div className="relative z-10">{historyPanel}</div>}
          {workspaceTab === 'settings' && <div className="relative z-10">{settingsPanel}</div>}

          {isCatalogView && (
            <div className="relative z-10 min-w-0">
              <div className="vito-section-header mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h1 className="vito-display-title text-2xl text-white sm:text-3xl">
                    {sectionHeading}
                  </h1>
                  <p className="mt-1 text-xs text-[#8ea7c7]">
                    {items.length.toLocaleString('pt-BR')} itens disponíveis nesta visualização
                  </p>
                </div>

                {showAccessFilters && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FILTER_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => onSelectAccessFilter(tab.id)}
                        className={`vito-focus-ring rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          accessFilter === tab.id
                            ? 'bg-[#0e7cff] text-white'
                            : 'border border-[rgba(148,184,232,0.16)] bg-[#0b1629] text-[#b9cde6] hover:bg-[#122340] hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {workspaceTab === 'live' && categories.length > 1 && (
                <div className="vito-no-scrollbar mb-5 flex gap-1.5 overflow-x-auto pb-1">
                  {categories.slice(0, 24).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onSelectCategory(cat)}
                      className={`vito-focus-ring shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        selectedCategory === cat
                          ? 'bg-[#122340] text-[#38bdf8] ring-1 ring-[#38bdf8]/45'
                          : 'bg-[#081324] text-[#8ea7c7] hover:bg-[#0e1d36] hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {workspaceTab === 'playlists' && playlistPanel}

              <VirtualizedCatalogGrid
                items={items}
                activeItemId={activeItemId}
                activeChannelId={activeChannelId}
                favorites={favorites}
                emptyTitle={emptyState.title}
                emptyMessage={emptyState.message}
                emptyCtaLabel={emptyState.ctaLabel}
                onEmptyAction={emptyState.onAction}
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
