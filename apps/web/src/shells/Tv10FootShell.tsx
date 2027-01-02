import React, { useEffect, useRef, useState } from 'react';
import {
  getCurrentFocusKey,
  init,
  setFocus,
} from '@noriginmedia/norigin-spatial-navigation-core';
import { FocusContext, useFocusable } from '@noriginmedia/norigin-spatial-navigation-react';
import type {
  CatalogItem,
  ContinueWatchingItem,
} from '../../../../packages/core/src/index.js';
import {
  buildTitleInitials,
  getItemBadge,
  SECTION_LABELS,
  type AccessFilter,
  type AppSection,
} from '../utils/streaming.js';

interface Tv10FootShellProps {
  readonly workspaceTab: AppSection;
  readonly privatePlaylistsCount: number;
  readonly favoritesCount: number;
  readonly historyCount: number;
  readonly activeAddonsCount: number;
  readonly playableCount: number;
  readonly totalCatalogCount: number;
  readonly items: readonly CatalogItem[];
  readonly homeFeatured: CatalogItem | null;
  readonly continueWatching: readonly ContinueWatchingItem[];
  readonly homeLiveRail: readonly CatalogItem[];
  readonly homeMoviesRail: readonly CatalogItem[];
  readonly homeSeriesRail: readonly CatalogItem[];
  readonly homeAnimeRail: readonly CatalogItem[];
  readonly accessFilter: AccessFilter;
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly restoreFocusSignal: number;
  readonly playlistPanel: React.ReactNode;
  readonly addonPanel: React.ReactNode;
  readonly historyPanel: React.ReactNode;
  readonly settingsPanel: React.ReactNode;
  readonly videoStage: React.ReactNode;
  readonly onSelectWorkspaceTab: (tab: AppSection) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onResumeHistory: (entry: ContinueWatchingItem) => void;
  readonly onExitTvMode: () => void;
}

let noriginInitialized = false;

function ensureNoriginInitialized(): void {
  if (noriginInitialized) return;
  // Run synchronously in this shell's render, before React mounts child
  // useFocusable effects. A parent useEffect runs too late for those effects.
  init({
    debug: false,
    visualDebug: false,
    throttle: 80,
    throttleKeypresses: true,
    shouldFocusDOMNode: true,
  });
  noriginInitialized = true;
}

const TV_NAV_SECTIONS: readonly AppSection[] = [
  'home',
  'live',
  'movies',
  'series',
  'anime',
  'favorites',
  'history',
  'addons',
  'playlists',
  'settings',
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

interface TvCardProps {
  readonly item: CatalogItem;
  readonly focusKey: string;
  readonly isActive: boolean;
  readonly onSelect: (item: CatalogItem) => void;
}

const TvMediaCard: React.FC<TvCardProps> = ({ item, focusKey, isActive, onSelect }) => {
  const { ref, focused } = useFocusable({
    focusKey,
    onEnterPress: () => onSelect(item),
  });
  const badge = getItemBadge(item);

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onFocus={() => {
        if (getCurrentFocusKey() !== focusKey) setFocus(focusKey);
      }}
      onClick={() => onSelect(item)}
      className={`vito-card flex min-h-[150px] flex-col justify-between p-5 text-left ${
        focused ? 'vito-card--tv-focused' : isActive ? 'vito-card--active' : ''
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className={`vito-kicker ${focused || badge.accent ? 'vito-kicker--accent' : ''}`}>
            {isActive && item.isPlayableInApp ? 'NO AR' : badge.label}
          </span>
          <span className="font-mono text-xs text-vito-cyan">
            {buildTitleInitials(item.title)}
          </span>
        </div>
        <div className="mt-3 line-clamp-2 font-heading text-xl font-bold leading-snug text-white">
          {item.title}
        </div>
      </div>
      <div className="mt-4 font-mono text-xs text-vito-cyan">
        {item.channel
          ? `${item.channel.modality.toUpperCase()} // ${item.channel.region}${
              item.channel.epg?.available ? ` • EPG (${item.channel.epg.guidesCount})` : ''
            }`
          : item.subtitle ?? item.providerName}
      </div>
    </button>
  );
};

interface TvHistoryCardProps {
  readonly entry: ContinueWatchingItem;
  readonly onSelect: (entry: ContinueWatchingItem) => void;
}

const TvHistoryCard: React.FC<TvHistoryCardProps> = ({ entry, onSelect }) => {
  const focusKey = `tv-hist-${entry.id}`;
  const { ref, focused } = useFocusable({
    focusKey,
    onEnterPress: () => onSelect(entry),
  });
  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onFocus={() => {
        if (getCurrentFocusKey() !== focusKey) setFocus(focusKey);
      }}
      onClick={() => onSelect(entry)}
      className={`vito-card flex flex-col p-5 text-left ${focused ? 'vito-card--tv-focused' : ''}`}
    >
      <span className="vito-kicker vito-kicker--accent">
        {entry.isLive ? 'AO VIVO' : `RETOMAR • ${entry.progressPercent}%`}
      </span>
      <div className="mt-2 font-heading text-lg font-bold text-white">
        {entry.seriesTitle ?? entry.title}
      </div>
      <div className="mt-1 font-mono text-xs text-slate-300">
        {entry.episodeLabel ?? (entry.isLive ? 'Canal recente' : 'Continuar assistindo')}
      </div>
      <div className="mt-3 h-1.5 w-full bg-vito-canvas">
        <div
          className="h-full bg-vito-accent"
          style={{ width: `${entry.isLive ? 100 : entry.progressPercent}%` }}
        />
      </div>
    </button>
  );
};

interface TvNavButtonProps {
  readonly label: string;
  readonly focusKey: string;
  readonly active: boolean;
  readonly autoWidth?: boolean;
  readonly onSelect: () => void;
}

const TvNavButton: React.FC<TvNavButtonProps> = ({
  label,
  focusKey,
  active,
  autoWidth = false,
  onSelect,
}) => {
  const { ref, focused } = useFocusable({
    focusKey,
    onEnterPress: onSelect,
  });

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onFocus={() => {
        if (getCurrentFocusKey() !== focusKey) setFocus(focusKey);
      }}
      onClick={onSelect}
      className={`vito-nav-item ${autoWidth ? '!w-auto shrink-0 px-6' : 'mb-1.5 px-4'} py-2.5 text-sm ${
        focused
          ? 'vito-nav-item--focused'
          : active
            ? 'vito-nav-item--active'
            : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
      }`}
    >
      <span>{label}</span>
    </button>
  );
};

export const Tv10FootShell: React.FC<Tv10FootShellProps> = ({
  workspaceTab,
  privatePlaylistsCount,
  favoritesCount,
  historyCount,
  activeAddonsCount,
  playableCount,
  totalCatalogCount,
  items,
  homeFeatured,
  continueWatching,
  homeLiveRail,
  homeMoviesRail,
  homeSeriesRail,
  homeAnimeRail,
  accessFilter,
  activeItemId,
  activeChannelId,
  restoreFocusSignal,
  playlistPanel,
  addonPanel,
  historyPanel,
  settingsPanel,
  videoStage,
  onSelectWorkspaceTab,
  onSelectAccessFilter,
  onPlayItem,
  onResumeHistory,
  onExitTvMode,
}) => {
  ensureNoriginInitialized();

  const lastFocusedKeyRef = useRef<string | null>(null);
  const [tvLimit, setTvLimit] = useState(48);

  useEffect(() => {
    setTvLimit(48);
  }, [workspaceTab, accessFilter]);

  useEffect(() => {
    const preventArrowScroll = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', preventArrowScroll);
    return () => window.removeEventListener('keydown', preventArrowScroll);
  }, []);

  const { ref: rootRef, focusKey: rootFocusKey, focusSelf } = useFocusable({
    focusKey: 'TV_ROOT',
    trackChildren: true,
    saveLastFocusedChild: true,
  });

  useEffect(() => {
    focusSelf();
  }, [focusSelf]);

  // Restaura o foco no card anterior quando o player ou modal fecha
  useEffect(() => {
    if (restoreFocusSignal <= 0) return;
    const key = lastFocusedKeyRef.current;
    if (!key) return;
    const timer = window.setTimeout(() => {
      try {
        setFocus(key);
      } catch {
        // Elemento pode ter sido desmontado
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [restoreFocusSignal]);

  const rememberFocusAndRun = (fn: () => void) => {
    try {
      const current = getCurrentFocusKey();
      if (current && current !== 'TV_ROOT') {
        lastFocusedKeyRef.current = current;
      }
    } catch {
      // Ignora se Norigin ainda não tiver foco ativo
    }
    fn();
  };

  const getNavLabel = (section: AppSection): string => {
    if (section === 'favorites') return `Favoritos (${favoritesCount})`;
    if (section === 'history') return `Histórico (${historyCount})`;
    if (section === 'addons') return `Addons (${activeAddonsCount})`;
    if (section === 'playlists') return `Listas (${privatePlaylistsCount})`;
    if (section === 'settings') return 'Config';
    return SECTION_LABELS[section];
  };

  const isCatalogView = CATALOG_SECTIONS.has(workspaceTab);
  const visibleItems = items.slice(0, tvLimit);
  const headerTitle = SECTION_LABELS[workspaceTab];

  return (
    <FocusContext.Provider value={rootFocusKey}>
      <div
        ref={rootRef}
        className="vito-tv-overscan relative z-10 flex min-h-screen text-vito-ice"
      >
        <aside className="vito-surface-block mr-8 w-64 shrink-0 self-start p-5">
          <div className="mb-5 border-b border-vito-cyan/20 pb-4">
            <div className="vito-brand text-2xl">
              <span className="vito-brand__badge">VITO</span>
              <span className="vito-brand__suffix">IPTV</span>
            </div>
            <div className="mt-3">
              <span className="vito-kicker vito-kicker--accent">10-FOOT • TV BOX</span>
            </div>
          </div>

          <nav aria-label="Navegação TV">
            {TV_NAV_SECTIONS.map((section) => (
              <TvNavButton
                key={section}
                label={getNavLabel(section)}
                focusKey={`tv-tab-${section}`}
                active={workspaceTab === section}
                onSelect={() => onSelectWorkspaceTab(section)}
              />
            ))}

            {(workspaceTab === 'live' ||
              workspaceTab === 'movies' ||
              workspaceTab === 'series' ||
              workspaceTab === 'anime') && (
              <div className="my-3 border-t border-vito-cyan/20 pt-3">
                <TvNavButton
                  label={
                    accessFilter === 'playable' ? 'Filtro: Só Reproduzíveis' : 'Filtro: Todos'
                  }
                  focusKey="tv-filter-toggle"
                  active={accessFilter === 'playable'}
                  onSelect={() =>
                    onSelectAccessFilter(accessFilter === 'playable' ? 'all' : 'playable')
                  }
                />
              </div>
            )}

            <div className="mt-4 border-t border-vito-cyan/20 pt-4">
              <TvNavButton
                label="Sair TV"
                focusKey="tv-exit-mode"
                active={false}
                onSelect={onExitTvMode}
              />
            </div>
          </nav>
        </aside>

        <main className="relative min-w-0 flex-1">
          <div className="vito-watermark" aria-hidden="true">
            {headerTitle}
          </div>

          <header className="vito-section-header relative z-10 mb-6 flex items-end justify-between gap-4">
            <div>
              <span className="vito-kicker mb-2">D-PAD • CH+ / CH- TROCA RÁPIDA</span>
              <h1 className="vito-display-title text-4xl text-vito-ice">{headerTitle}</h1>
              <p className="mt-2 font-mono text-sm text-slate-300">
                Setas e OK para navegar. CH-/CH+ ou PageUp/PageDown trocam o canal ativo.
              </p>
            </div>
            <div className="text-right font-mono text-xs text-slate-300">
              <div>
                Reproduzíveis: <strong className="text-vito-cyan">{playableCount.toLocaleString('pt-BR')}</strong>
              </div>
              <div>
                Total Catalogado: <strong className="text-white">{totalCatalogCount.toLocaleString('pt-BR')}</strong>
              </div>
            </div>
          </header>

          <div className="relative z-10">{videoStage}</div>

          {workspaceTab === 'home' && (
            <div className="relative z-10 space-y-8">
              {homeFeatured && (
                <section className="vito-hero border border-vito-cyan/35 p-6">
                  <span className="vito-kicker vito-kicker--accent">DESTAQUE • 10-FOOT</span>
                  <h2 className="vito-display-title mt-3 text-5xl text-white">
                    {homeFeatured.title}
                  </h2>
                  <p className="mt-2 font-mono text-sm text-slate-200">
                    {homeFeatured.category} • Reproduzível diretamente no app via HTTPS
                  </p>
                  <div className="mt-5 flex flex-wrap gap-4">
                    <TvNavButton
                      label="▶ Assistir Agora"
                      focusKey="tv-hero-play"
                      active
                      autoWidth
                      onSelect={() => rememberFocusAndRun(() => onPlayItem(homeFeatured))}
                    />
                    <TvNavButton
                      label="Explorar Addons"
                      focusKey="tv-hero-addons"
                      active={false}
                      autoWidth
                      onSelect={() => onSelectWorkspaceTab('addons')}
                    />
                  </div>
                </section>
              )}

              {continueWatching.length > 0 && (
                <section>
                  <h2 className="mb-3 font-display text-3xl uppercase text-white">
                    Continuar Assistindo
                  </h2>
                  <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
                    {continueWatching.slice(0, 6).map((entry) => (
                      <TvHistoryCard
                        key={entry.id}
                        entry={entry}
                        onSelect={(e) => rememberFocusAndRun(() => onResumeHistory(e))}
                      />
                    ))}
                  </div>
                </section>
              )}

              {[
                { title: 'TV ao Vivo Brasil', key: 'live', items: homeLiveRail.slice(0, 6) },
                { title: 'Filmes', key: 'movies', items: homeMoviesRail.slice(0, 6) },
                { title: 'Séries', key: 'series', items: homeSeriesRail.slice(0, 6) },
                { title: 'Anime', key: 'anime', items: homeAnimeRail.slice(0, 6) },
              ].map((rail) =>
                rail.items.length > 0 ? (
                  <section key={rail.key}>
                    <h2 className="mb-3 font-display text-3xl uppercase text-white">{rail.title}</h2>
                    <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
                      {rail.items.map((item) => (
                        <TvMediaCard
                          key={item.id}
                          focusKey={`tv-home-${rail.key}-${item.id}`}
                          item={item}
                          isActive={
                            item.id === activeItemId ||
                            (activeChannelId !== null && item.channel?.channelId === activeChannelId)
                          }
                          onSelect={(it) => rememberFocusAndRun(() => onPlayItem(it))}
                        />
                      ))}
                    </div>
                  </section>
                ) : null,
              )}
            </div>
          )}

          {workspaceTab === 'addons' && <div className="relative z-10">{addonPanel}</div>}
          {workspaceTab === 'history' && <div className="relative z-10">{historyPanel}</div>}
          {workspaceTab === 'settings' && <div className="relative z-10">{settingsPanel}</div>}

          {isCatalogView && (
            <div className="relative z-10">
              {workspaceTab === 'playlists' && playlistPanel}

              <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
                {visibleItems.map((item) => (
                  <TvMediaCard
                    key={item.id}
                    focusKey={`tv-ch-${item.id}`}
                    item={item}
                    isActive={
                      item.id === activeItemId ||
                      (activeChannelId !== null && item.channel?.channelId === activeChannelId)
                    }
                    onSelect={(it) => rememberFocusAndRun(() => onPlayItem(it))}
                  />
                ))}
              </div>

              {items.length > tvLimit && (
                <div className="mt-6">
                  <TvNavButton
                    label={`Carregar mais (${visibleItems.length} de ${items.length})`}
                    focusKey="tv-load-more"
                    active={false}
                    onSelect={() => setTvLimit((c) => c + 48)}
                  />
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </FocusContext.Provider>
  );
};
