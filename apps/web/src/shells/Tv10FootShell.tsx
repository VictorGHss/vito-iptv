import React, { useEffect, useRef, useState } from 'react';
import {
  getCurrentFocusKey,
  init,
  setFocus,
} from '@noriginmedia/norigin-spatial-navigation-core';
import { FocusContext, useFocusable } from '@noriginmedia/norigin-spatial-navigation-react';
import type {
  CatalogItem,
  CatalogRegionScope,
  ContinueWatchingItem,
} from '../../../../packages/core/src/index.js';
import { isImageBlocked, recordImageFailure } from '../utils/imageFallbackCache.js';
import {
  buildTitleInitials,
  getItemBadge,
  getRegionScopeLabel,
  SECTION_LABELS,
  type AccessFilter,
  type AppSection,
} from '../utils/streaming.js';
import { GlobeIcon, PlayIcon, SectionIcon, TvIcon } from '../components/SectionIcons.js';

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
  readonly regionScope?: CatalogRegionScope;
  readonly onChangeRegionScope?: (scope: CatalogRegionScope) => void;
  readonly onSelectWorkspaceTab: (tab: AppSection) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onResumeHistory: (entry: ContinueWatchingItem) => void;
  readonly onExitTvMode: () => void;
}

let noriginInitialized = false;

function ensureNoriginInitialized(): void {
  if (noriginInitialized) return;
  // Executa de forma síncrona antes da montagem dos efeitos useFocusable filhos.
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
  const [, setImageFailureTick] = useState(0);
  const badge = getItemBadge(item);
  const isVod = item.kind === 'movie' || item.kind === 'series' || item.kind === 'anime';
  const posterUrl = item.posterUrl ?? null;
  const hasPoster = Boolean(posterUrl) && !isImageBlocked(posterUrl);
  const logoUrl = item.logoUrl ?? (!isVod ? item.imageUrl ?? null : null);
  const hasLogo = Boolean(logoUrl) && !hasPoster && !isImageBlocked(logoUrl);
  const isLiveNow =
    (isActive && item.isPlayableInApp && item.kind === 'live') ||
    (badge.tone === 'live' && item.kind === 'live');

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onFocus={() => {
        if (getCurrentFocusKey() !== focusKey) setFocus(focusKey);
      }}
      onClick={() => onSelect(item)}
      className={`vito-card flex flex-col overflow-hidden text-left outline-none ${
        focused ? 'vito-card--tv-focused' : isActive ? 'vito-card--active' : ''
      }`}
    >
      <div
        className={`relative w-full overflow-hidden bg-[#081324] ${
          isVod ? 'aspect-[2/3]' : 'aspect-[16/9]'
        }`}
      >
        {hasPoster ? (
          <>
            <img
              src={posterUrl!}
              alt={item.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => {
                recordImageFailure(posterUrl);
                setImageFailureTick((tick) => tick + 1);
              }}
              className="h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#050c18]/95 to-transparent"
            />
          </>
        ) : hasLogo ? (
          <div className="flex h-full w-full items-center justify-center p-5">
            <div
              className={`vito-logo-plate ${isVod ? 'h-[36%] w-[78%]' : 'h-[72%] w-[76%]'}`}
            >
              <img
                src={logoUrl!}
                alt={item.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => {
                  recordImageFailure(logoUrl);
                  setImageFailureTick((tick) => tick + 1);
                }}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#0d1f3c]">
            <span className="vito-card-initials !text-2xl">{buildTitleInitials(item.title)}</span>
          </div>
        )}

        <div className="absolute left-3 top-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              isLiveNow
                ? 'bg-[#050c18]/90 text-white ring-1 ring-[#ff2e54]/50'
                : 'bg-[#050c18]/85 text-[#cfe3fc] ring-1 ring-[rgba(148,184,232,0.22)]'
            }`}
          >
            {isLiveNow && <span className="vito-live-dot" aria-hidden="true" />}
            <span>{isActive && item.isPlayableInApp ? 'No ar' : badge.label}</span>
          </span>
        </div>
      </div>

      <div className="p-4">
        <div className="line-clamp-2 font-heading text-lg font-semibold leading-snug text-white">
          {item.title}
        </div>
        <div className="mt-1 truncate text-sm text-[#8ea7c7]">
          {item.channel
            ? `${item.channel.category} • ${item.channel.country}`
            : item.subtitle ?? item.providerName}
        </div>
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
      className={`vito-card flex flex-col p-5 text-left outline-none ${
        focused ? 'vito-card--tv-focused' : ''
      }`}
    >
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#122340] px-2.5 py-0.5 text-xs font-semibold text-[#cfe3fc]">
        {entry.isLive && <span className="vito-live-dot" aria-hidden="true" />}
        <span>{entry.isLive ? 'Ao vivo' : `Retomar • ${entry.progressPercent}%`}</span>
      </span>
      <div className="mt-3 font-heading text-lg font-semibold text-white">
        {entry.seriesTitle ?? entry.title}
      </div>
      <div className="mt-1 text-sm text-[#8ea7c7]">
        {entry.episodeLabel ?? (entry.isLive ? 'Canal recente' : 'Continuar assistindo')}
      </div>
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[rgba(148,184,232,0.18)]">
        <div
          className="h-full rounded-full bg-[#ff2e54]"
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
  readonly icon?: React.ReactNode;
  readonly autoWidth?: boolean;
  readonly onSelect: () => void;
}

const TvNavButton: React.FC<TvNavButtonProps> = ({
  label,
  focusKey,
  active,
  icon,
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
      className={`vito-nav-item gap-3 outline-none ${
        autoWidth ? '!w-auto shrink-0 px-6' : 'mb-1 px-4'
      } py-3 text-base ${
        focused
          ? 'vito-nav-item--focused'
          : active
            ? 'vito-nav-item--active'
            : 'text-[#9cb4d4] hover:bg-[#122340] hover:text-white'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
};

export const Tv10FootShell: React.FC<Tv10FootShellProps> = ({
  workspaceTab,
  privatePlaylistsCount,
  favoritesCount,
  historyCount,
  activeAddonsCount,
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
  regionScope,
  onChangeRegionScope,
  onSelectWorkspaceTab,
  onSelectAccessFilter,
  onPlayItem,
  onResumeHistory,
  onExitTvMode,
}) => {
  ensureNoriginInitialized();

  const lastFocusedKeyRef = useRef<string | null>(null);
  const prevActiveChannelRef = useRef<string | null>(null);
  const [tvLimit, setTvLimit] = useState(48);
  const [, setHeroImgFailureTick] = useState(0);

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

  // Ao abrir o player em TV, move foco D-pad para dentro dos controles (Reproduzir / Fechar)
  useEffect(() => {
    const prev = prevActiveChannelRef.current;
    prevActiveChannelRef.current = activeChannelId;
    if (!prev && activeChannelId) {
      const timer = window.setTimeout(() => {
        const player = document.querySelector('section[aria-label="Player de vídeo"]');
        if (!(player instanceof HTMLElement)) return;
        const buttons = Array.from(player.querySelectorAll('button'));
        const preferred =
          buttons.find((b) => /reproduzir|fechar/i.test(b.textContent ?? '')) ?? buttons[0];
        if (preferred instanceof HTMLElement) {
          preferred.focus({ preventScroll: false });
        }
      }, 90);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [activeChannelId]);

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
    }, 60);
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
    if (section === 'favorites' && favoritesCount > 0) return `Favoritos (${favoritesCount})`;
    if (section === 'history' && historyCount > 0) return `Histórico (${historyCount})`;
    if (section === 'addons' && activeAddonsCount > 0) return `Addons (${activeAddonsCount})`;
    if (section === 'playlists' && privatePlaylistsCount > 0) {
      return `Listas (${privatePlaylistsCount})`;
    }
    if (section === 'settings') return 'Configurações';
    return SECTION_LABELS[section];
  };

  const isCatalogView = CATALOG_SECTIONS.has(workspaceTab);
  const visibleItems = items.slice(0, tvLimit);
  const headerTitle = SECTION_LABELS[workspaceTab];

  return (
    <FocusContext.Provider value={rootFocusKey}>
      <div
        ref={rootRef}
        className="vito-tv-overscan relative z-10 flex min-h-screen text-[#f1f6fd]"
      >
        <aside className="vito-surface-block mr-8 w-64 shrink-0 self-start p-5">
          <div className="mb-6 px-2">
            <div className="vito-brand text-2xl">
              <span className="vito-brand__badge">V</span>
              <span className="vito-brand__suffix">Vito IPTV</span>
            </div>
            <p className="mt-2 text-xs text-[#8ea7c7]">Modo TV • Controle D-pad</p>
          </div>

          <nav aria-label="Navegação TV">
            {TV_NAV_SECTIONS.map((section) => (
              <TvNavButton
                key={section}
                label={getNavLabel(section)}
                icon={<SectionIcon section={section} className="h-5 w-5 shrink-0" />}
                focusKey={`tv-tab-${section}`}
                active={workspaceTab === section}
                onSelect={() => onSelectWorkspaceTab(section)}
              />
            ))}

            {regionScope && onChangeRegionScope && (
              <div className="my-3 border-t border-[rgba(148,184,232,0.12)] pt-3">
                <TvNavButton
                  label={`Região: ${getRegionScopeLabel(regionScope)}`}
                  icon={<GlobeIcon className="h-5 w-5 shrink-0 text-[#38bdf8]" />}
                  focusKey="tv-region-toggle"
                  active={false}
                  onSelect={() => {
                    const order: CatalogRegionScope[] = ['br_pt', 'international', 'all'];
                    onChangeRegionScope(order[(order.indexOf(regionScope) + 1) % order.length]);
                  }}
                />
              </div>
            )}

            {(workspaceTab === 'live' ||
              workspaceTab === 'movies' ||
              workspaceTab === 'series' ||
              workspaceTab === 'anime') && (
              <div className="my-3 border-t border-[rgba(148,184,232,0.12)] pt-3">
                <TvNavButton
                  label={accessFilter === 'playable' ? 'Filtro: No app' : 'Filtro: Todos'}
                  focusKey="tv-filter-toggle"
                  active={accessFilter === 'playable'}
                  onSelect={() =>
                    onSelectAccessFilter(accessFilter === 'playable' ? 'all' : 'playable')
                  }
                />
              </div>
            )}

            <div className="mt-4 border-t border-[rgba(148,184,232,0.12)] pt-4">
              <TvNavButton
                label="Sair do modo TV"
                icon={<TvIcon className="h-5 w-5 shrink-0" />}
                focusKey="tv-exit-mode"
                active={false}
                onSelect={onExitTvMode}
              />
            </div>
          </nav>
        </aside>

        <main className="relative min-w-0 flex-1">
          <header className="vito-section-header relative z-10 mb-6 flex items-end justify-between gap-4">
            <div>
              <h1 className="vito-display-title text-4xl text-white">{headerTitle}</h1>
              <p className="mt-1.5 text-sm text-[#8ea7c7]">
                Use as setas e OK para navegar. CH- e CH+ trocam o canal ao vivo.
              </p>
            </div>
          </header>

          <div className="relative z-10">{videoStage}</div>

          {workspaceTab === 'home' && (
            <div className="relative z-10 space-y-9">
              {homeFeatured && (
                <section className="vito-hero flex items-center justify-between gap-8 p-8">
                  <div className="min-w-0 max-w-2xl">
                    <span className="inline-flex items-center gap-2 rounded-full bg-[#122340] px-3 py-1 text-xs font-semibold text-[#e6f3ff]">
                      {homeFeatured.kind === 'live' && (
                        <span className="vito-live-dot" aria-hidden="true" />
                      )}
                      <span>Destaque ao vivo</span>
                    </span>
                    <h2 className="vito-display-title mt-4 text-5xl text-white">
                      {homeFeatured.title}
                    </h2>
                    <p className="mt-3 text-base text-[#b9cde6]">
                      {homeFeatured.category} • Reprodução direta em HTTPS no aplicativo
                    </p>
                    <div className="mt-6 flex flex-wrap gap-4">
                      <TvNavButton
                        label="Assistir agora"
                        icon={<PlayIcon className="h-4 w-4" />}
                        focusKey="tv-hero-play"
                        active
                        autoWidth
                        onSelect={() => rememberFocusAndRun(() => onPlayItem(homeFeatured))}
                      />
                      <TvNavButton
                        label="Explorar addons"
                        focusKey="tv-hero-addons"
                        active={false}
                        autoWidth
                        onSelect={() => onSelectWorkspaceTab('addons')}
                      />
                    </div>
                  </div>
                  {homeFeatured.logoUrl && !isImageBlocked(homeFeatured.logoUrl) && (
                    <div className="vito-logo-plate hidden h-32 w-56 shrink-0 !rounded-2xl !p-4 lg:flex">
                      <img
                        src={homeFeatured.logoUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => {
                          recordImageFailure(homeFeatured.logoUrl);
                          setHeroImgFailureTick((tick) => tick + 1);
                        }}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  )}
                </section>
              )}

              {continueWatching.length > 0 && (
                <section>
                  <h2 className="mb-4 font-heading text-2xl font-semibold text-white">
                    Continuar assistindo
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
                { title: 'TV ao vivo Brasil', key: 'live', items: homeLiveRail.slice(0, 6), poster: false },
                { title: 'Filmes', key: 'movies', items: homeMoviesRail.slice(0, 6), poster: true },
                { title: 'Séries', key: 'series', items: homeSeriesRail.slice(0, 6), poster: true },
                { title: 'Anime', key: 'anime', items: homeAnimeRail.slice(0, 6), poster: true },
              ].map((rail) =>
                rail.items.length > 0 ? (
                  <section key={rail.key}>
                    <h2 className="mb-4 font-heading text-2xl font-semibold text-white">
                      {rail.title}
                    </h2>
                    <div
                      className={
                        rail.poster
                          ? 'grid grid-cols-3 gap-5 xl:grid-cols-6'
                          : 'grid grid-cols-2 gap-5 lg:grid-cols-3'
                      }
                    >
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

              {visibleItems.length === 0 ? (
                <div className="vito-surface-block p-10 text-center">
                  <p className="font-heading text-2xl font-semibold text-white">
                    Nenhum item encontrado nesta seção
                  </p>
                  <p className="mt-2 text-base text-[#9cb4d4]">
                    Ajuste o filtro ou explore outra categoria pelo menu lateral.
                  </p>
                </div>
              ) : (
                <div
                  className={
                    visibleItems.every((it) => it.kind !== 'live')
                      ? 'grid grid-cols-3 gap-5 xl:grid-cols-5'
                      : 'grid grid-cols-2 gap-5 lg:grid-cols-3'
                  }
                >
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
              )}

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
