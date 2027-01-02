import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type {
  CatalogItem,
  CatalogRegionScope,
} from '../../../../packages/core/src/index.js';
import {
  getRegionScopeLabel,
  SECTION_LABELS,
  type AccessFilter,
  type AppSection,
} from '../utils/streaming.js';
import {
  ChevronUpIcon,
  CloseIcon,
  GlobeIcon,
  MenuIcon,
  SearchIcon,
  SectionIcon,
  TvIcon,
} from '../components/SectionIcons.js';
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

const CATALOG_SECTIONS: ReadonlySet<AppSection> = new Set([
  'live',
  'movies',
  'series',
  'anime',
  'search',
  'favorites',
  'playlists',
]);

const ACCESS_FILTERS: readonly { id: AccessFilter; label: string }[] = [
  { id: 'playable', label: 'No app' },
  { id: 'all', label: 'Todos' },
  { id: 'official_link', label: 'Site oficial' },
  { id: 'subscription_required', label: 'Assinatura' },
  { id: 'pending_or_unavailable', label: 'Em revisão' },
];

export const MobileShell: React.FC<MobileShellProps> = ({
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
  const [showSearch, setShowSearch] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const suppressAutoHideUntilRef = useRef(0);

  useEffect(() => {
    let anchor = Math.max(0, window.scrollY);
    const onScroll = () => {
      const next = Math.max(0, window.scrollY);
      setShowBackToTop(next > 320);
      if (next < 32) {
        setHeaderHidden(false);
      }
      if (Math.abs(next - anchor) < 12) return;
      if (Date.now() < suppressAutoHideUntilRef.current) {
        anchor = next;
        setHeaderHidden(false);
        return;
      }
      setHeaderHidden(next > 100 && next > anchor);
      anchor = next;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (!activeChannelId && !activeItemId) return;
    suppressAutoHideUntilRef.current = Date.now() + 700;
    setHeaderHidden(false);
  }, [activeChannelId, activeItemId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const openSearch = () => {
    flushSync(() => {
      setMenuOpen(false);
      if (!CATALOG_SECTIONS.has(workspaceTab)) {
        onSelectWorkspaceTab('search');
      }
      setHeaderHidden(false);
      setShowSearch(true);
    });
    searchInput.current?.focus({ preventScroll: true });
  };

  const navigateFromMenu = (section: AppSection) => {
    setMenuOpen(false);
    setHeaderHidden(false);
    onSelectWorkspaceTab(section);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const cycleRegion = () => {
    if (!regionScope || !onChangeRegionScope) return;
    const order: CatalogRegionScope[] = ['br_pt', 'international', 'all'];
    const next = order[(order.indexOf(regionScope) + 1) % order.length];
    onChangeRegionScope(next);
  };

  const isCatalogView = CATALOG_SECTIONS.has(workspaceTab);
  const showAccessFilters =
    workspaceTab === 'live' ||
    workspaceTab === 'movies' ||
    workspaceTab === 'series' ||
    workspaceTab === 'anime' ||
    workspaceTab === 'search';

  const getEmptyState = (): {
    title: string;
    message: string;
    ctaLabel?: string;
    onAction?: () => void;
  } => {
    if (workspaceTab === 'favorites') {
      return {
        title: 'Seus favoritos estão vazios',
        message: 'Toque na estrela de qualquer canal, filme ou série para acessar rápido por aqui.',
        ctaLabel: 'Explorar TV ao vivo',
        onAction: () => onSelectWorkspaceTab('live'),
      };
    }
    if (workspaceTab === 'playlists') {
      return {
        title: 'Nenhuma lista importada',
        message: 'Importe seu arquivo .m3u/.m3u8, cole um texto ou carregue o exemplo HTTPS acima.',
      };
    }
    if (workspaceTab === 'movies' || workspaceTab === 'series' || workspaceTab === 'anime') {
      return {
        title: `Nenhum título em ${SECTION_LABELS[workspaceTab]}`,
        message: 'Experimente mudar o filtro para “Todos” ou conectar addons na área de Addons.',
        ctaLabel: accessFilter !== 'all' ? 'Mostrar todos' : 'Abrir Addons',
        onAction: () =>
          accessFilter !== 'all' ? onSelectAccessFilter('all') : onSelectWorkspaceTab('addons'),
      };
    }
    if (workspaceTab === 'search' || searchQuery.trim()) {
      return {
        title: 'Nenhum resultado para a busca',
        message: 'Tente termos mais curtos ou limpe os filtros de país, idioma e acesso.',
        ctaLabel: 'Limpar filtros',
        onAction: () => {
          onSearchChange('');
          onSelectCategory('Todos');
          onSelectCountry('Todos');
          onSelectLanguage('Todos');
          onSelectAccessFilter('all');
        },
      };
    }
    return {
      title: 'Nada encontrado',
      message: 'Nenhum canal corresponde aos filtros selecionados.',
      ctaLabel: 'Limpar filtros',
      onAction: () => {
        onSelectCategory('Todos');
        onSelectCountry('Todos');
        onSelectLanguage('Todos');
        onSelectAccessFilter('playable');
      },
    };
  };

  const emptyState = getEmptyState();

  const drawerItems: readonly { id: AppSection; label: string; badge?: number }[] = [
    { id: 'favorites', label: 'Favoritos', badge: favoritesCount || undefined },
    { id: 'history', label: 'Histórico', badge: historyCount || undefined },
    { id: 'addons', label: 'Addons', badge: activeAddonsCount || undefined },
    { id: 'playlists', label: 'Minhas Listas', badge: privatePlaylistsCount || undefined },
    { id: 'anime', label: 'Anime' },
    { id: 'settings', label: 'Configurações' },
  ];

  const hasSecondaryActive =
    workspaceTab === 'favorites' ||
    workspaceTab === 'history' ||
    workspaceTab === 'addons' ||
    workspaceTab === 'playlists' ||
    workspaceTab === 'anime' ||
    workspaceTab === 'settings';

  return (
    <div className="vito-mobile relative z-10 min-w-0 text-[#f1f6fd]">
      {/* Header compacto e único (sem barra duplicada de pills inclinados) */}
      <header
        data-vito-sticky-header="true"
        className="vito-mobile-header z-30 border-b border-[rgba(148,184,232,0.14)] bg-[#050c18]"
        data-hidden={headerHidden && !showSearch && !menuOpen}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onSelectWorkspaceTab('home');
            }}
            className="vito-focus-ring vito-brand shrink-0 rounded-lg text-lg"
          >
            <span className="vito-brand__badge">V</span>
            <span className="vito-brand__suffix">Vito IPTV</span>
          </button>

          <div className="flex items-center gap-1.5">
            {regionScope && onChangeRegionScope && (
              <button
                type="button"
                onClick={cycleRegion}
                aria-label={`Região: ${getRegionScopeLabel(regionScope)}. Toque para alternar`}
                className="vito-focus-ring inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[rgba(148,184,232,0.16)] bg-[#0b1629] px-2.5 text-xs font-medium text-[#cfe3fc] hover:bg-[#122340]"
              >
                <GlobeIcon className="h-3.5 w-3.5 text-[#38bdf8]" />
                <span>{getRegionScopeLabel(regionScope)}</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Buscar"
              onClick={() => {
                if (showSearch) {
                  setShowSearch(false);
                  onSearchChange('');
                } else {
                  openSearch();
                }
              }}
              className={`vito-focus-ring flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border transition-colors ${
                showSearch
                  ? 'border-[#38bdf8]/50 bg-[#0e7cff] text-white'
                  : 'border-[rgba(148,184,232,0.16)] bg-[#0b1629] text-[#dce9f8] hover:bg-[#122340]'
              }`}
            >
              {showSearch ? <CloseIcon className="h-4 w-4" /> : <SearchIcon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              aria-label="Mais seções"
              aria-expanded={menuOpen}
              onClick={() => {
                setHeaderHidden(false);
                setMenuOpen((v) => !v);
              }}
              className={`vito-focus-ring flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border transition-colors ${
                menuOpen || hasSecondaryActive
                  ? 'border-[#38bdf8]/45 bg-[#122340] text-[#38bdf8]'
                  : 'border-[rgba(148,184,232,0.16)] bg-[#0b1629] text-[#dce9f8] hover:bg-[#122340]'
              }`}
            >
              {menuOpen ? <CloseIcon className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Busca expansível */}
        {showSearch && (
          <div className="mt-2.5 space-y-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7c95b8]" />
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
                placeholder="Buscar canal, filme, série ou país..."
                className="vito-focus-ring w-full rounded-xl border border-[rgba(148,184,232,0.22)] bg-[#0b1629] py-2 pl-9 pr-3 text-base text-white placeholder-[#7c95b8]"
              />
            </div>

            {isCatalogView && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filtrar por país"
                  value={selectedCountry}
                  onChange={(e) => onSelectCountry(e.target.value)}
                  className="vito-focus-ring min-w-0 rounded-xl border border-[rgba(148,184,232,0.18)] bg-[#0b1629] px-2.5 py-2 text-xs text-[#e6f3ff]"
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
                  className="vito-focus-ring min-w-0 rounded-xl border border-[rgba(148,184,232,0.18)] bg-[#0b1629] px-2.5 py-2 text-xs text-[#e6f3ff]"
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

        {/* Filtros contextuais discretos (apenas em abas de catálogo) */}
        {showAccessFilters && (
          <div className="vito-no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
            {ACCESS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectAccessFilter(f.id)}
                className={`vito-focus-ring shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  accessFilter === f.id
                    ? 'bg-[#0e7cff] text-white'
                    : 'border border-[rgba(148,184,232,0.16)] bg-[#0b1629] text-[#b9cde6] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {workspaceTab === 'live' && categories.length > 1 && (
          <div className="vito-no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`vito-focus-ring shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#122340] text-[#38bdf8] ring-1 ring-[#38bdf8]/45'
                    : 'bg-[#081324] text-[#8ea7c7] hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Conteúdo principal */}
      <main className="min-w-0 p-3.5 sm:p-4">
        {videoStage}

        {workspaceTab === 'home' && homeView}
        {workspaceTab === 'addons' && addonPanel}
        {workspaceTab === 'history' && historyPanel}
        {workspaceTab === 'settings' && settingsPanel}

        {isCatalogView && (
          <div className="min-w-0">
            <div className="mb-3.5 flex items-baseline justify-between gap-2 border-b border-[rgba(148,184,232,0.12)] pb-2">
              <h1 className="font-heading text-xl font-bold tracking-tight text-white">
                {workspaceTab === 'live' && selectedCategory !== 'Todos'
                  ? selectedCategory
                  : SECTION_LABELS[workspaceTab]}
              </h1>
              <span className="shrink-0 text-xs font-medium text-[#8ea7c7]">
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

      {/* Botão flutuante discreto "Voltar ao topo" */}
      {showBackToTop && !menuOpen && (
        <button
          type="button"
          aria-label="Topo"
          onClick={() => {
            setHeaderHidden(false);
            try {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } catch {
              window.scrollTo(0, 0);
            }
          }}
          className="vito-focus-ring fixed right-3.5 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[rgba(56,189,248,0.35)] bg-[#0b1629] text-[#38bdf8] shadow-[0_8px_22px_rgba(2,8,18,0.6)] transition-transform hover:bg-[#122340] active:scale-95"
          style={{
            bottom: 'calc(var(--mobile-nav-height) + var(--safe-bottom) + 14px)',
          }}
        >
          <ChevronUpIcon className="h-5 w-5" />
        </button>
      )}

      {/* Drawer / Bottom Sheet "Mais" (sem backdrop-filter) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-end bg-black/70"
          role="dialog"
          aria-modal="true"
          aria-label="Mais seções"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="vito-animate-in rounded-t-2xl border-t border-[rgba(148,184,232,0.18)] bg-[#0b1629] px-4 pt-3 shadow-[0_-12px_36px_rgba(2,8,18,0.7)]"
            style={{ paddingBottom: 'calc(1rem + var(--safe-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[rgba(148,184,232,0.28)]" aria-hidden="true" />
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-base font-semibold text-white">Mais seções</h2>
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setMenuOpen(false)}
                className="vito-focus-ring flex h-9 w-9 items-center justify-center rounded-xl text-[#9cb4d4] hover:bg-[#122340] hover:text-white"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {drawerItems.map((entry) => {
                const active = workspaceTab === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigateFromMenu(entry.id)}
                    className={`vito-focus-ring flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      active
                        ? 'border-[#38bdf8]/45 bg-[#0e7cff]/20 text-white'
                        : 'border-[rgba(148,184,232,0.12)] bg-[#081324] text-[#dce9f8] hover:bg-[#122340]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <SectionIcon section={entry.id} className="h-4 w-4 shrink-0 text-[#38bdf8]" />
                      <span className="truncate">{entry.label}</span>
                    </span>
                    {typeof entry.badge === 'number' && (
                      <span className="rounded-full bg-[#122340] px-2 py-0.5 text-[11px] font-semibold text-[#9cb4d4]">
                        {entry.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onSwitchToTv();
              }}
              className="vito-focus-ring mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[rgba(148,184,232,0.16)] bg-[#122340] text-sm font-semibold text-white hover:bg-[#1a3158]"
            >
              <TvIcon className="h-4 w-4 text-[#38bdf8]" />
              <span>Alternar para Modo TV (10-Foot)</span>
            </button>
          </div>
        </div>
      )}

      {/* Barra de navegação inferior fixa com 5 ícones + rótulos */}
      <nav
        className="vito-mobile-nav fixed bottom-0 left-0 right-0 z-30 flex border-t border-[rgba(148,184,232,0.14)] bg-[#07101f]"
        aria-label="Navegação inferior"
      >
        {(
          [
            { id: 'home', label: 'Início', icon: 'home' },
            { id: 'live', label: 'TV', icon: 'live' },
            { id: 'movies', label: 'Filmes', icon: 'movies' },
            { id: 'series', label: 'Séries', icon: 'series' },
          ] as const
        ).map((tab) => {
          const active = workspaceTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setMenuOpen(false);
                onSelectWorkspaceTab(tab.id);
              }}
              className={`vito-focus-ring relative flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                active ? 'text-[#38bdf8]' : 'text-[#8ea7c7] hover:text-white'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-[2px] w-8 rounded-full bg-[#38bdf8]"
                />
              )}
              <SectionIcon section={tab.icon} className="h-[19px] w-[19px]" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={openSearch}
          className={`vito-focus-ring relative flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
            showSearch || workspaceTab === 'search'
              ? 'text-[#38bdf8]'
              : 'text-[#8ea7c7] hover:text-white'
          }`}
        >
          {(showSearch || workspaceTab === 'search') && (
            <span
              aria-hidden="true"
              className="absolute top-0 h-[2px] w-8 rounded-full bg-[#38bdf8]"
            />
          )}
          <SearchIcon className="h-[19px] w-[19px]" />
          <span className="truncate">Buscar</span>
        </button>
      </nav>
    </div>
  );
};
