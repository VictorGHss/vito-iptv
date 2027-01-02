import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import metaRaw from '../../../data/catalog.metadata.json';
import playbackRaw from '../../../data/playback.approved.json';
import restrictedRaw from '../../../data/catalog.restricted.json';
import epgRaw from '../../../data/epg.br.json';
import {
  authorizedVodToCatalogItem,
  buildApprovedOrigins,
  buildAuthorizedVodApprovedOrigins,
  channelToCatalogItem,
  clearWatchHistory,
  composeCatalog,
  deriveContinueWatching,
  extractCategories,
  extractCountries,
  extractLanguages,
  filterItemsByRegionScope,
  findAuthorizedVodItemById,
  getAuthorizedVodCatalogItems,
  isPlayableInApp,
  loadFavorites,
  loadPrivatePlaylists,
  loadRegionPreference,
  loadWatchHistory,
  makeChannelEntityId,
  mediaItemToCatalogItem,
  recordWatchProgress,
  removeWatchHistoryEntry,
  saveFavorites,
  savePrivatePlaylists,
  saveRegionPreference,
  saveWatchHistory,
  searchInternetArchiveVod,
  sortItemsBrazilAndHealthFirst,
  type CatalogChannel,
  type CatalogItem,
  type CatalogRegionScope,
  type ContinueWatchingItem,
  type EpgDocument,
  type MediaItem,
  type MediaKind,
  type MetadataDocument,
  type PlaybackApprovedDocument,
  type PlaybackSource,
  type PrivatePlaylistRecord,
  type RegionPreference,
  type RestrictedDocument,
  type SeriesEpisode,
  type WatchHistoryEntry,
} from '../../../packages/core/src/index.js';
import type {
  DeviceCapabilities,
  InputMode,
  InstalledAddonRecord,
  PlayerError,
  PlayerStateSnapshot,
  StreamSourceType,
  SubtitleTrackRef,
} from '../../../packages/platform-ports/src/index.js';
import { getAddonAdapterBundle } from './adapters/addonAdapter.js';
import { createDeviceAdapter, VitoMedia3 } from './adapters/deviceAdapter.js';
import { createUnifiedPlayerAdapter } from './adapters/playerAdapter.js';
import { PersonaBackdrop } from './components/PersonaBackdrop.js';
import { StreamingHomeView } from './components/StreamingHomeView.js';
import { WaveTransitionOverlay } from './components/WaveTransitionOverlay.js';
import { WebVideoStage } from './components/WebVideoStage.js';
import { DesktopShell } from './shells/DesktopShell.js';
import { MobileShell } from './shells/MobileShell.js';
import { Tv10FootShell } from './shells/Tv10FootShell.js';
import {
  normalizeSearch,
  type AccessFilter,
  type AppSection,
  type WorkspaceTab,
} from './utils/streaming.js';

export type { AccessFilter, AppSection, WorkspaceTab };

const LazyAddonManagerPanel = lazy(() =>
  import('./components/AddonManagerPanel.js').then((m) => ({ default: m.AddonManagerPanel })),
);
const LazyPlaylistManagerPanel = lazy(() =>
  import('./components/PlaylistManagerPanel.js').then((m) => ({ default: m.PlaylistManagerPanel })),
);
const LazyWatchHistoryPanel = lazy(() =>
  import('./components/WatchHistoryPanel.js').then((m) => ({ default: m.WatchHistoryPanel })),
);
const LazySettingsPanel = lazy(() =>
  import('./components/SettingsPanel.js').then((m) => ({ default: m.SettingsPanel })),
);
const LazyMediaDetailModal = lazy(() =>
  import('./components/MediaDetailModal.js').then((m) => ({ default: m.MediaDetailModal })),
);
const LazySecurityLabPanel = lazy(() =>
  import('../../lab/src/SecurityLabPanel.js').then((m) => ({ default: m.SecurityLabPanel })),
);

const LOW_RAM_OVERRIDE_KEY = 'vito_iptv_low_ram_override';

const composedCatalog: readonly CatalogChannel[] = composeCatalog(
  metaRaw as MetadataDocument,
  playbackRaw as PlaybackApprovedDocument,
  restrictedRaw as RestrictedDocument,
  epgRaw as EpgDocument,
);

function isStandaloneLabRequested(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('lab') === '1';
}

function loadLowRamOverride(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(LOW_RAM_OVERRIDE_KEY) === '1';
  } catch {
    return false;
  }
}

interface ActivePlaybackMeta {
  readonly id: string;
  readonly channelId: string;
  readonly title: string;
  readonly kind: MediaKind;
  readonly sourceType: StreamSourceType;
  readonly streamUrl?: string | null;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm' | null;
  readonly posterUrl?: string | null;
  readonly logoUrl?: string | null;
  readonly seriesTitle?: string | null;
  readonly episodeLabel?: string | null;
  readonly episodeId?: string | null;
  readonly addonId?: string | null;
  readonly isLive: boolean;
}

const LazyFallback: React.FC<{ label?: string }> = ({ label = 'Carregando painel...' }) => (
  <div className="vito-surface-block p-6 font-mono text-xs uppercase tracking-wider text-vito-cyan">
    {label}
  </div>
);

function catalogItemToSyntheticMediaItem(item: CatalogItem): MediaItem {
  if (item.media) return item.media;
  const ch = item.channel;
  return {
    id: item.id,
    rawId: ch?.channelId ?? item.id,
    kind: item.kind,
    title: item.title,
    description: ch ? `${ch.category} • ${ch.region}` : null,
    genres: item.genres,
    languages: item.languages,
    country: item.country ?? null,
    posterUrl: item.posterUrl ?? null,
    logoUrl: item.logoUrl ?? null,
    providerId: item.providerId,
    providerName: item.providerName,
    providerKind: item.providerKind,
    isPlayableInApp: item.isPlayableInApp,
    accessStatus: item.accessStatus,
    channel: ch,
  };
}

function buildSearchText(item: CatalogItem): { names: string[]; metadata: string } {
  const ch = item.channel;
  const names = [item.title, ...(ch?.aliases ?? [])].map(normalizeSearch);
  const metadata = normalizeSearch(
    [
      ch?.network ?? '',
      item.category,
      item.country ?? '',
      ch?.region ?? '',
      item.genres.join(' '),
      item.providerName,
    ].join(' '),
  );
  return { names, metadata };
}

export const App: React.FC = () => {
  const devicePort = useMemo(() => createDeviceAdapter(), []);
  const playerPort = useMemo(() => createUnifiedPlayerAdapter(), []);
  const addonBundle = useMemo(() => getAddonAdapterBundle(), []);

  const [workspaceTab, setWorkspaceTab] = useState<AppSection>('home');
  const [privatePlaylists, setPrivatePlaylists] = useState<PrivatePlaylistRecord[]>(() =>
    loadPrivatePlaylists(),
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | 'all'>('all');

  // Catálogo estendido carregado de forma assíncrona fora do bundle principal (padrão R07)
  const [extendedCatalog, setExtendedCatalog] = useState<CatalogChannel[]>([]);
  useEffect(() => {
    let active = true;
    fetch(new URL('data/catalog.metadata.extended.json', document.baseURI))
      .then((response) => {
        if (!response.ok) throw new Error('Catálogo ampliado indisponível');
        return response.json() as Promise<MetadataDocument>;
      })
      .then((metadata) => {
        if (!active) return;
        setExtendedCatalog(
          composeCatalog(
            metadata,
            { schemaVersion: '3.0.0', approved: [] },
            { schemaVersion: '3.0.0', restricted: [] },
            { schemaVersion: '3.0.0', timezone: 'UTC', entries: [] },
          ),
        );
      })
      .catch(() => {
        /* catálogo curado permanece disponível offline */
      });
    return () => {
      active = false;
    };
  }, []);

  // Addons compatíveis com Stremio (persistência local + fixture QA opcional)
  const [remoteAddons, setRemoteAddons] = useState<InstalledAddonRecord[]>(() =>
    addonBundle.loadInstalledAddons(),
  );
  const [fixtureEnabled, setFixtureEnabled] = useState<boolean>(() =>
    addonBundle.loadFixtureEnabled(),
  );
  const allInstalledAddons = useMemo<InstalledAddonRecord[]>(
    () => [addonBundle.createFixtureAddon(fixtureEnabled), ...remoteAddons],
    [addonBundle, fixtureEnabled, remoteAddons],
  );
  const enabledAddons = useMemo(
    () => allInstalledAddons.filter((a) => a.enabled),
    [allInstalledAddons],
  );
  const [addonCatalogItems, setAddonCatalogItems] = useState<CatalogItem[]>([]);
  const [addonCatalogLoading, setAddonCatalogLoading] = useState<boolean>(false);
  const [addonRefreshKey, setAddonRefreshKey] = useState<number>(0);

  useEffect(() => {
    let active = true;
    if (enabledAddons.length === 0) {
      setAddonCatalogItems([]);
      setAddonCatalogLoading(false);
      return;
    }
    setAddonCatalogLoading(true);
    const loadAll = async () => {
      const collected: CatalogItem[] = [];
      await Promise.all(
        enabledAddons.map(async (addon) => {
          const catalogs = addon.manifest.catalogs.slice(0, 6);
          await Promise.all(
            catalogs.map(async (cat) => {
              try {
                const page = await addonBundle.port.getCatalog(addon, {
                  type: cat.type,
                  catalogId: cat.id,
                });
                for (const meta of page.metas) {
                  collected.push(
                    mediaItemToCatalogItem(addonBundle.addonMetaToMediaItem(addon, meta)),
                  );
                }
              } catch {
                // Erro individual de catálogo não bloqueia demais addons
              }
            }),
          );
        }),
      );
      if (!active) return;
      // Deduplica por ID canônico
      const seen = new Set<string>();
      setAddonCatalogItems(
        collected.filter((item) => {
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        }),
      );
      setAddonCatalogLoading(false);
    };
    void loadAll();
    return () => {
      active = false;
    };
  }, [enabledAddons, addonBundle, addonRefreshKey]);

  const catalogChannels = useMemo(
    () => [...composedCatalog, ...extendedCatalog],
    [extendedCatalog],
  );
  const curatedItems = useMemo(
    () => composedCatalog.map(channelToCatalogItem),
    [],
  );
  const allCatalogItems = useMemo(
    () => catalogChannels.map(channelToCatalogItem),
    [catalogChannels],
  );
  const allPrivateChannels = useMemo(
    () => privatePlaylists.flatMap((p) => p.channels),
    [privatePlaylists],
  );
  const allPrivateItems = useMemo(
    () => allPrivateChannels.map(channelToCatalogItem),
    [allPrivateChannels],
  );

  const authorizedVodItems = useMemo<readonly CatalogItem[]>(
    () => getAuthorizedVodCatalogItems(),
    [],
  );

  // Filtros
  const [regionPref, setRegionPref] = useState<RegionPreference>(() => loadRegionPreference());
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [selectedCountry, setSelectedCountry] = useState<string>('Todos');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('Todos');
  const [accessFilter, setAccessFilter] = useState<AccessFilter>('playable');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [iaSearchItems, setIaSearchItems] = useState<CatalogItem[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(() =>
    loadFavorites(['tv-camara', 'mux-qa-reference', 'rpc-tv-curitiba', 'sportv']),
  );

  const handleChangeRegionScope = useCallback((scope: CatalogRegionScope) => {
    setRegionPref((prev) => {
      const next: RegionPreference = { ...prev, scope };
      saveRegionPreference(next);
      return next;
    });
    setSelectedCountry('Todos');
  }, []);

  // Busca ao vivo no Internet Archive (coleções abertas autorizadas) com fallback gracioso offline
  useEffect(() => {
    const clean = searchQuery.trim();
    const vodSearchActive =
      workspaceTab === 'search' ||
      workspaceTab === 'movies' ||
      workspaceTab === 'series' ||
      workspaceTab === 'anime';
    if (!vodSearchActive || clean.length < 3) {
      setIaSearchItems([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const kindFilter =
        workspaceTab === 'movies'
          ? 'movie'
          : workspaceTab === 'series'
            ? 'series'
            : workspaceTab === 'anime'
              ? 'anime'
              : undefined;
      searchInternetArchiveVod(clean, {
        rows: 12,
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          if (!res.ok) {
            setIaSearchItems([]);
            return;
          }
          const builtInIds = new Set(authorizedVodItems.map((it) => it.id));
          const mapped = res.items
            .map(authorizedVodToCatalogItem)
            .filter((it) => !builtInIds.has(it.id) && (!kindFilter || it.kind === kindFilter));
          setIaSearchItems(mapped);
        })
        .catch(() => {
          if (!controller.signal.aborted) setIaSearchItems([]);
        });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, workspaceTab, authorizedVodItems]);

  // Histórico e Continuar Assistindo
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>(() => loadWatchHistory());
  const continueWatching = useMemo(
    () => deriveContinueWatching(watchHistory, 16),
    [watchHistory],
  );

  // Dispositivo & UI
  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);
  const [manualLowRam, setManualLowRam] = useState<boolean>(() => loadLowRamOverride());
  const [inputMode, setInputMode] = useState<InputMode>('pointer');
  const [showLab, setShowLab] = useState<boolean>(() => isStandaloneLabRequested());
  const [detailModalItem, setDetailModalItem] = useState<MediaItem | null>(null);
  const [restoreFocusSignal, setRestoreFocusSignal] = useState<number>(0);

  const [waveVisible, setWaveVisible] = useState<boolean>(false);
  const [waveKey, setWaveKey] = useState<number>(0);
  const waveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Player state
  const [activeChannel, setActiveChannel] = useState<CatalogChannel | null>(null);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [activeSeriesTitle, setActiveSeriesTitle] = useState<string | null>(null);
  const [activeEpisodeLabel, setActiveEpisodeLabel] = useState<string | null>(null);
  const [activeSubtitleTracks, setActiveSubtitleTracks] = useState<readonly SubtitleTrackRef[]>([]);
  const activePlaybackMetaRef = useRef<ActivePlaybackMeta | null>(null);
  const lastHistorySaveAtRef = useRef<number>(0);

  const [playerState, setPlayerState] = useState<PlayerStateSnapshot>({
    state: 'idle',
    channelId: null,
    positionMs: 0,
    durationMs: null,
    isMuted: false,
    volume: 1,
  });
  const playerStateRef = useRef<PlayerStateSnapshot>(playerState);
  playerStateRef.current = playerState;
  const [lastError, setLastError] = useState<PlayerError | null>(null);

  const isLowRam = (capabilities?.isLowRamDevice ?? false) || manualLowRam;

  useEffect(() => {
    playerPort.setLowMemoryProfile(isLowRam);
  }, [playerPort, isLowRam]);

  const persistProgressSnapshot = useCallback(
    (meta: ActivePlaybackMeta | null, snap: PlayerStateSnapshot, force: boolean) => {
      if (!meta || snap.channelId !== meta.channelId) return;
      const now = Date.now();
      if (!force && now - lastHistorySaveAtRef.current < 5_000) return;
      lastHistorySaveAtRef.current = now;
      setWatchHistory((prev) => {
        const next = recordWatchProgress(prev, {
          id: meta.id,
          channelId: meta.channelId,
          title: meta.title,
          kind: meta.kind,
          sourceType: meta.sourceType,
          streamUrl: meta.streamUrl,
          mimeType: meta.mimeType,
          posterUrl: meta.posterUrl,
          logoUrl: meta.logoUrl,
          seriesTitle: meta.seriesTitle,
          episodeLabel: meta.episodeLabel,
          episodeId: meta.episodeId,
          addonId: meta.addonId,
          isLive: meta.isLive,
          positionMs: snap.positionMs,
          durationMs: snap.durationMs,
        });
        saveWatchHistory(next);
        return next;
      });
    },
    [],
  );

  // Salva progresso ao fechar/ocultar a aba
  useEffect(() => {
    const flushNow = () => {
      persistProgressSnapshot(activePlaybackMetaRef.current, playerStateRef.current, true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persistProgressSnapshot]);

  const runWithWaveTransition = useCallback(
    (action: () => void) => {
      if (isLowRam) {
        action();
        return;
      }
      if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
      setWaveKey((k) => k + 1);
      setWaveVisible(true);
      setTimeout(() => action(), 260);
      waveTimerRef.current = setTimeout(() => setWaveVisible(false), 780);
    },
    [isLowRam],
  );

  useEffect(() => {
    return () => {
      if (waveTimerRef.current) clearTimeout(waveTimerRef.current);
    };
  }, []);

  const allowlist = useMemo(
    () => [
      ...buildApprovedOrigins(composedCatalog),
      ...buildAuthorizedVodApprovedOrigins(),
    ],
    [],
  );

  // Métricas honestas
  const metrics = useMemo(() => {
    const playableBuiltin = catalogChannels.filter(isPlayableInApp).length;
    const playableVod = authorizedVodItems.filter((it) => it.isPlayableInApp).length;
    const playablePrivate = allPrivateChannels.length;
    const playableAddons = addonCatalogItems.length;
    const epgCount = catalogChannels.filter((c) => c.epg?.available).length;
    return {
      playableCount: playableBuiltin + playableVod + playablePrivate + playableAddons,
      totalCatalogCount:
        catalogChannels.length +
        authorizedVodItems.length +
        allPrivateChannels.length +
        addonCatalogItems.length,
      epgCount,
      activeAddonsCount: enabledAddons.length,
    };
  }, [catalogChannels, authorizedVodItems, allPrivateChannels, addonCatalogItems, enabledAddons]);

  // Trilhos da Home
  const homeRails = useMemo(() => {
    const playableCurated = sortItemsBrazilAndHealthFirst(
      curatedItems.filter((it) => it.isPlayableInApp),
      regionPref,
    );
    const favPlayable = playableCurated.find((it) =>
      favorites.has(it.channel?.channelId ?? it.id),
    );
    const camara = playableCurated.find((it) => it.channel?.channelId === 'tv-camara');
    const heroItem = favPlayable ?? camara ?? playableCurated[0] ?? null;

    const liveScoped = filterItemsByRegionScope(
      playableCurated.filter((it) => it.kind === 'live'),
      regionPref.scope,
    );
    const liveBrazilRail = (
      liveScoped.length > 0 ? liveScoped : playableCurated.filter((it) => it.kind === 'live')
    ).slice(0, 16);

    const sortVod = (arr: readonly CatalogItem[]) =>
      sortItemsBrazilAndHealthFirst([...arr], regionPref);

    const dedupeById = (arr: readonly CatalogItem[]) => {
      const seen = new Set<string>();
      return arr.filter((it) => {
        if (seen.has(it.id)) return false;
        seen.add(it.id);
        return true;
      });
    };

    const moviesRail = dedupeById([
      ...authorizedVodItems.filter((it) => it.kind === 'movie'),
      ...addonCatalogItems.filter((it) => it.kind === 'movie'),
      ...sortVod(curatedItems.filter((it) => it.kind === 'movie')),
    ]).slice(0, 16);

    const seriesRail = dedupeById([
      ...authorizedVodItems.filter((it) => it.kind === 'series'),
      ...addonCatalogItems.filter((it) => it.kind === 'series'),
      ...sortVod(curatedItems.filter((it) => it.kind === 'series')),
    ]).slice(0, 16);

    const animeRail = dedupeById([
      ...authorizedVodItems.filter((it) => it.kind === 'anime'),
      ...addonCatalogItems.filter((it) => it.kind === 'anime'),
      ...sortVod(curatedItems.filter((it) => it.kind === 'anime')),
    ]).slice(0, 16);

    const sportsFastRail = playableCurated
      .filter((it) => {
        const cat = it.category.toLowerCase();
        return cat.includes('esporte') || cat.includes('sport') || cat.includes('fast');
      })
      .slice(0, 16);

    const docsMusicRail = playableCurated
      .filter((it) => {
        const cat = it.category.toLowerCase();
        return (
          cat.includes('doc') ||
          cat.includes('músic') ||
          cat.includes('music') ||
          cat.includes('cultura') ||
          cat.includes('ciência')
        );
      })
      .slice(0, 16);

    return {
      heroItem,
      liveBrazilRail,
      moviesRail,
      seriesRail,
      animeRail,
      sportsFastRail,
      docsMusicRail,
      addonRail: dedupeById([...authorizedVodItems, ...addonCatalogItems]).slice(0, 20),
    };
  }, [curatedItems, authorizedVodItems, addonCatalogItems, favorites, regionPref]);

  // Fonte de itens para a seção atual
  const sectionSourceItems = useMemo<readonly CatalogItem[]>(() => {
    const mergeUnique = (lists: readonly (readonly CatalogItem[])[]): CatalogItem[] => {
      const seen = new Set<string>();
      const out: CatalogItem[] = [];
      for (const list of lists) {
        for (const it of list) {
          if (seen.has(it.id)) continue;
          seen.add(it.id);
          out.push(it);
        }
      }
      return out;
    };

    switch (workspaceTab) {
      case 'live': {
        const liveItems = allCatalogItems.filter((it) => it.kind === 'live');
        return filterItemsByRegionScope(liveItems, regionPref.scope);
      }
      case 'movies':
        return mergeUnique([
          authorizedVodItems.filter((it) => it.kind === 'movie'),
          iaSearchItems.filter((it) => it.kind === 'movie'),
          addonCatalogItems.filter((it) => it.kind === 'movie'),
          allCatalogItems.filter((it) => it.kind === 'movie'),
        ]);
      case 'series':
        return mergeUnique([
          authorizedVodItems.filter((it) => it.kind === 'series'),
          iaSearchItems.filter((it) => it.kind === 'series'),
          addonCatalogItems.filter((it) => it.kind === 'series'),
          allCatalogItems.filter((it) => it.kind === 'series'),
        ]);
      case 'anime':
        return mergeUnique([
          authorizedVodItems.filter((it) => it.kind === 'anime'),
          iaSearchItems.filter((it) => it.kind === 'anime'),
          addonCatalogItems.filter((it) => it.kind === 'anime'),
          allCatalogItems.filter((it) => it.kind === 'anime'),
        ]);
      case 'playlists':
        if (selectedPlaylistId === 'all') return allPrivateItems;
        return (
          privatePlaylists
            .find((p) => p.id === selectedPlaylistId)
            ?.channels.map(channelToCatalogItem) ?? []
        );
      case 'favorites':
        return mergeUnique([authorizedVodItems, addonCatalogItems, allCatalogItems, allPrivateItems]).filter(
          (it) =>
            favorites.has(it.id) || (it.channel ? favorites.has(it.channel.channelId) : false),
        );
      case 'search':
        return mergeUnique([
          authorizedVodItems,
          iaSearchItems,
          addonCatalogItems,
          allCatalogItems,
          allPrivateItems,
        ]);
      default:
        return allCatalogItems;
    }
  }, [
    workspaceTab,
    allCatalogItems,
    authorizedVodItems,
    iaSearchItems,
    addonCatalogItems,
    allPrivateItems,
    privatePlaylists,
    selectedPlaylistId,
    favorites,
    regionPref.scope,
  ]);

  const sourceChannelsForFacets = useMemo<readonly CatalogChannel[]>(
    () => sectionSourceItems.flatMap((it) => (it.channel ? [it.channel] : [])),
    [sectionSourceItems],
  );
  const categories = useMemo(
    () => extractCategories(sourceChannelsForFacets),
    [sourceChannelsForFacets],
  );
  const countries = useMemo(
    () => extractCountries(sourceChannelsForFacets),
    [sourceChannelsForFacets],
  );
  const languages = useMemo(
    () => extractLanguages(sourceChannelsForFacets),
    [sourceChannelsForFacets],
  );

  const searchIndex = useMemo(
    () => sectionSourceItems.map((item) => ({ item, ...buildSearchText(item) })),
    [sectionSourceItems],
  );

  const filteredItems = useMemo<readonly CatalogItem[]>(() => {
    const query = normalizeSearch(searchQuery);
    const terms = query ? query.split(' ') : [];
    const applyAccessFilter =
      workspaceTab === 'live' ||
      workspaceTab === 'movies' ||
      workspaceTab === 'series' ||
      workspaceTab === 'anime' ||
      workspaceTab === 'search';

    const matches = searchIndex.flatMap(({ item, names, metadata }) => {
      if (workspaceTab === 'live' && selectedCategory !== 'Todos' && item.category !== selectedCategory) {
        return [];
      }
      if (
        selectedCountry !== 'Todos' &&
        (item.country ?? '').toUpperCase() !== selectedCountry
      ) {
        return [];
      }
      if (
        selectedLanguage !== 'Todos' &&
        !item.languages.some((l) => l.toLowerCase() === selectedLanguage.toLowerCase())
      ) {
        return [];
      }
      if (applyAccessFilter && !query && accessFilter !== 'all') {
        const isAddonItem = item.providerKind === 'addon';
        const ok =
          (accessFilter === 'playable' && (item.isPlayableInApp || isAddonItem)) ||
          accessFilter === item.accessStatus ||
          (accessFilter === 'pending_or_unavailable' &&
            (item.accessStatus === 'pending_review' || item.accessStatus === 'unavailable'));
        if (!ok) return [];
      }
      if (terms.length > 0) {
        const fullText = [...names, metadata].join(' ');
        if (!terms.every((t) => fullText.includes(t))) return [];
      }
      const score = !query
        ? 0
        : names[0] === query
          ? 5
          : names.includes(query)
            ? 4
            : names.some((n) => n.startsWith(query))
              ? 3
              : names.some((n) => terms.every((t) => n.includes(t)))
                ? 2
                : 1;
      return [{ item, score }];
    });

    if (!query) {
      const sorted = sortItemsBrazilAndHealthFirst(
        matches.map((m) => m.item),
        regionPref,
      );
      if (workspaceTab === 'movies' || workspaceTab === 'series' || workspaceTab === 'anime') {
        const vodItems = sorted.filter((it) => !it.channel);
        const linearItems = sorted.filter((it) => Boolean(it.channel));
        return [...vodItems, ...linearItems];
      }
      return sorted;
    }
    return matches.sort((a, b) => b.score - a.score).map((m) => m.item);
  }, [
    searchIndex,
    workspaceTab,
    selectedCategory,
    selectedCountry,
    selectedLanguage,
    accessFilter,
    searchQuery,
    regionPref,
  ]);

  const playableLinearChannels = useMemo(
    () =>
      filteredItems.flatMap((it) =>
        it.channel && isPlayableInApp(it.channel) && Boolean(it.channel.streamUrl)
          ? [it.channel]
          : [],
      ),
    [filteredItems],
  );

  // Device capabilities
  useEffect(() => {
    let active = true;
    devicePort.getCapabilities().then((caps) => {
      if (!active) return;
      setCapabilities(caps);
      setInputMode(caps.primaryInput);
    });
    const unsubInput = devicePort.onInputModeChange((mode) => setInputMode(mode));
    return () => {
      active = false;
      unsubInput();
    };
  }, [devicePort]);

  useEffect(() => {
    playerPort.syncApprovedCatalog(allowlist).catch(() => {});
  }, [playerPort, allowlist]);

  useEffect(() => {
    const unsubState = playerPort.onStateChange((snap) => {
      setPlayerState(snap);
      const forceSave = snap.state === 'paused' || snap.state === 'ended';
      persistProgressSnapshot(activePlaybackMetaRef.current, snap, forceSave);
    });
    const unsubError = playerPort.onError((err) => setLastError(err));
    const unsubClosed = playerPort.onClosed(() => {
      setActiveChannel(null);
      setActiveItemId(null);
      setActiveSeriesTitle(null);
      setActiveEpisodeLabel(null);
      setActiveSubtitleTracks([]);
      setLastError(null);
      activePlaybackMetaRef.current = null;
      setRestoreFocusSignal((n) => n + 1);
    });
    return () => {
      unsubState();
      unsubError();
      unsubClosed();
    };
  }, [playerPort, persistProgressSnapshot]);

  const handleStopPlayback = useCallback(() => {
    persistProgressSnapshot(activePlaybackMetaRef.current, playerStateRef.current, true);
    activePlaybackMetaRef.current = null;
    playerPort.stop().catch(() => {});
    setActiveChannel(null);
    setActiveItemId(null);
    setActiveSeriesTitle(null);
    setActiveEpisodeLabel(null);
    setActiveSubtitleTracks([]);
    setLastError(null);
    setRestoreFocusSignal((n) => n + 1);
  }, [playerPort, persistProgressSnapshot]);

  const handleSelectChannel = useCallback(
    (ch: CatalogChannel, itemId?: string, startPositionMs = 0) => {
      persistProgressSnapshot(activePlaybackMetaRef.current, playerStateRef.current, true);
      setLastError(null);
      setActiveChannel(ch);
      setActiveItemId(itemId ?? makeChannelEntityId(ch.channelId, ch.sourceType));
      setActiveSeriesTitle(null);
      setActiveEpisodeLabel(null);
      setActiveSubtitleTracks([]);

      const canPlayDirect =
        (ch.accessStatus === 'approved_direct' ||
          ch.accessStatus === 'user_playlist' ||
          ch.sourceType === 'addon_stream') &&
        Boolean(ch.streamUrl);

      if (canPlayDirect && ch.streamUrl) {
        const meta: ActivePlaybackMeta = {
          id: itemId ?? makeChannelEntityId(ch.channelId, ch.sourceType),
          channelId: ch.channelId,
          title: ch.title,
          kind: 'live',
          sourceType: ch.sourceType,
          streamUrl: ch.streamUrl,
          mimeType: null,
          logoUrl: ch.logoUrl ?? null,
          isLive: ch.isLive,
        };
        activePlaybackMetaRef.current = meta;
        lastHistorySaveAtRef.current = 0;

        // Registra imediatamente no histórico para aparecer em Continuar Assistindo
        persistProgressSnapshot(
          meta,
          {
            ...playerStateRef.current,
            channelId: ch.channelId,
            positionMs: startPositionMs,
            durationMs: null,
          },
          true,
        );

        playerPort
          .play({
            channelId: ch.channelId,
            itemId: meta.id,
            title: ch.title,
            streamUrl: ch.streamUrl,
            isLive: ch.isLive,
            mediaKind: 'live',
            sourceType: ch.sourceType,
            startPositionMs: ch.isLive ? undefined : startPositionMs,
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Falha ao iniciar canal.';
            setLastError({ code: 'UNKNOWN', message, recoverable: true, channelId: ch.channelId });
          });
      } else {
        activePlaybackMetaRef.current = null;
        playerPort.stop().catch(() => {});
        setActiveChannel(ch);
      }
    },
    [playerPort, persistProgressSnapshot],
  );

  const handlePlayItem = useCallback(
    (item: CatalogItem) => {
      if (item.providerKind === 'addon') {
        setDetailModalItem(catalogItemToSyntheticMediaItem(item));
        return;
      }
      if (item.channel) {
        handleSelectChannel(item.channel, item.id);
        return;
      }
      setDetailModalItem(catalogItemToSyntheticMediaItem(item));
    },
    [handleSelectChannel],
  );

  const handleOpenDetails = useCallback((item: CatalogItem) => {
    setDetailModalItem(catalogItemToSyntheticMediaItem(item));
  }, []);

  const handlePlayFromModal = useCallback(
    ({
      item,
      source,
      episode = null,
      startPositionMs = 0,
    }: {
      readonly item: MediaItem;
      readonly source: PlaybackSource;
      readonly episode?: SeriesEpisode | null;
      readonly startPositionMs?: number;
    }) => {
      setDetailModalItem(null);

      if (source.kind === 'external-link') {
        window.open(source.url, '_blank', 'noopener,noreferrer');
        return;
      }

      if (item.channel && item.providerKind !== 'addon' && source.sourceType !== 'addon_stream') {
        handleSelectChannel(item.channel, item.id, startPositionMs);
        return;
      }

      persistProgressSnapshot(activePlaybackMetaRef.current, playerStateRef.current, true);
      setLastError(null);

      const historyId = episode ? episode.id : item.id;
      const channelId = historyId;
      const displayTitle = episode ? episode.title : item.title;
      const episodeLabel = episode
        ? `T${episode.season} • E${String(episode.episode).padStart(2, '0')}`
        : null;
      const seriesTitle = episode ? item.title : null;
      const isLive = source.isLive;

      const isAuthorizedVod = item.providerKind !== 'addon' && source.sourceType !== 'addon_stream';
      const syntheticChannel: CatalogChannel = {
        channelId,
        feedId: channelId,
        title: displayTitle,
        category: item.genres[0] ?? (item.kind === 'anime' ? 'Anime' : item.kind === 'series' ? 'Séries' : 'Filmes'),
        country: item.country ?? 'INT',
        region: item.providerName,
        languages: item.languages,
        modality: isAuthorizedVod ? 'FAST' : 'particular',
        logoUrl: item.posterUrl ?? item.logoUrl ?? null,
        isLive,
        sourceType: source.sourceType,
        accessStatus:
          source.kind === 'official-embed'
            ? 'approved_embed'
            : isAuthorizedVod
              ? 'approved_direct'
              : 'user_playlist',
        technicalStatus: 'online',
        authStatus: 'none',
        authorizationStatus: isAuthorizedVod ? 'authorized_public' : 'user_provided',
        streamUrl: source.kind === 'official-embed' ? null : source.url,
        embedUrl: source.kind === 'official-embed' ? source.url : null,
        sourceOrigin: source.providerName,
        authorizationEvidence:
          item.authorizationNote ??
          `Fonte selecionada de ${source.providerName} via HTTPS.`,
        licenseOrTerms: item.license ?? null,
      };

      const meta: ActivePlaybackMeta = {
        id: historyId,
        channelId,
        title: displayTitle,
        kind: item.kind,
        sourceType: source.sourceType,
        streamUrl: source.url,
        mimeType: source.mimeType ?? null,
        posterUrl: item.posterUrl ?? null,
        logoUrl: item.logoUrl ?? null,
        seriesTitle,
        episodeLabel,
        episodeId: episode?.id ?? null,
        addonId: item.providerKind === 'addon' ? item.providerId : null,
        isLive,
      };
      activePlaybackMetaRef.current = meta;
      lastHistorySaveAtRef.current = 0;

      setActiveChannel(syntheticChannel);
      setActiveItemId(item.id);
      setActiveSeriesTitle(seriesTitle);
      setActiveEpisodeLabel(episodeLabel);
      setActiveSubtitleTracks(source.subtitles ?? []);

      if (source.kind !== 'official-embed') {
        persistProgressSnapshot(
          meta,
          {
            ...playerStateRef.current,
            channelId,
            positionMs: startPositionMs,
            durationMs: null,
          },
          true,
        );
        playerPort
          .play({
            channelId,
            itemId: historyId,
            title: displayTitle,
            streamUrl: source.url,
            isLive,
            mediaKind: item.kind,
            sourceType: source.sourceType,
            mimeType: source.mimeType ?? undefined,
            startPositionMs: isLive ? undefined : startPositionMs,
            posterUrl: item.posterUrl ?? null,
            subtitleUrls: source.subtitles,
            addonId: meta.addonId,
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Falha ao iniciar reprodução.';
            setLastError({ code: 'UNKNOWN', message, recoverable: true, channelId });
          });
      }
    },
    [handleSelectChannel, playerPort, persistProgressSnapshot],
  );

  const handleResumeHistory = useCallback(
    (entry: WatchHistoryEntry | ContinueWatchingItem) => {
      const existingChannel = [...catalogChannels, ...allPrivateChannels].find(
        (c) => c.channelId === entry.channelId,
      );
      if (existingChannel) {
        handleSelectChannel(
          existingChannel,
          entry.id,
          entry.isLive || entry.completed ? 0 : entry.positionMs,
        );
        return;
      }

      if (entry.streamUrl) {
        persistProgressSnapshot(activePlaybackMetaRef.current, playerStateRef.current, true);
        setLastError(null);
        const startPositionMs = entry.isLive || entry.completed ? 0 : entry.positionMs;
        const vodMeta =
          findAuthorizedVodItemById(entry.id) ?? findAuthorizedVodItemById(entry.channelId);
        const isAuthorizedVod = Boolean(vodMeta) || entry.sourceType === 'builtin_catalog';
        const syntheticChannel: CatalogChannel = {
          channelId: entry.channelId,
          feedId: entry.channelId,
          title: entry.title,
          category: entry.kind === 'anime' ? 'Anime' : entry.kind === 'series' ? 'Séries' : 'Filmes',
          country: vodMeta?.country ?? 'INT',
          region: isAuthorizedVod ? 'Catálogo VOD Autorizado' : 'Retomado do histórico',
          languages: vodMeta?.audioLanguages ?? ['und'],
          modality: isAuthorizedVod ? 'FAST' : 'particular',
          logoUrl: entry.posterUrl ?? entry.logoUrl ?? null,
          isLive: entry.isLive,
          sourceType: entry.sourceType,
          accessStatus: isAuthorizedVod ? 'approved_direct' : 'user_playlist',
          technicalStatus: 'online',
          authStatus: 'none',
          authorizationStatus: isAuthorizedVod ? 'authorized_public' : 'user_provided',
          streamUrl: entry.streamUrl,
          sourceOrigin: isAuthorizedVod
            ? 'Catálogo VOD Autorizado'
            : entry.sourceType === 'addon_stream'
              ? 'Addon HTTPS'
              : 'Lista Particular',
          authorizationEvidence:
            vodMeta?.authorizationNote ?? 'Retomado do histórico local salvo neste dispositivo.',
          licenseOrTerms: vodMeta?.license ?? null,
        };
        const meta: ActivePlaybackMeta = {
          id: entry.id,
          channelId: entry.channelId,
          title: entry.title,
          kind: entry.kind,
          sourceType: entry.sourceType,
          streamUrl: entry.streamUrl,
          mimeType: entry.mimeType ?? null,
          posterUrl: entry.posterUrl ?? null,
          logoUrl: entry.logoUrl ?? null,
          seriesTitle: entry.seriesTitle ?? null,
          episodeLabel: entry.episodeLabel ?? null,
          episodeId: entry.episodeId ?? null,
          addonId: entry.addonId ?? null,
          isLive: entry.isLive,
        };
        activePlaybackMetaRef.current = meta;
        lastHistorySaveAtRef.current = 0;

        setActiveChannel(syntheticChannel);
        setActiveItemId(entry.id);
        setActiveSeriesTitle(entry.seriesTitle ?? null);
        setActiveEpisodeLabel(entry.episodeLabel ?? null);
        setActiveSubtitleTracks(vodMeta?.subtitles ?? []);

        playerPort
          .play({
            channelId: entry.channelId,
            itemId: entry.id,
            title: entry.title,
            streamUrl: entry.streamUrl,
            isLive: entry.isLive,
            mediaKind: entry.kind,
            sourceType: entry.sourceType,
            mimeType: entry.mimeType ?? undefined,
            startPositionMs: entry.isLive ? undefined : startPositionMs,
            posterUrl: entry.posterUrl ?? null,
            subtitleUrls: vodMeta?.subtitles,
            addonId: entry.addonId ?? null,
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Falha ao retomar reprodução.';
            setLastError({ code: 'UNKNOWN', message, recoverable: true, channelId: entry.channelId });
          });
        return;
      }

      const catalogMatch = [...authorizedVodItems, ...addonCatalogItems].find(
        (it) => it.id === entry.id,
      );
      if (catalogMatch) {
        setDetailModalItem(catalogItemToSyntheticMediaItem(catalogMatch));
      }
    },
    [
      catalogChannels,
      allPrivateChannels,
      authorizedVodItems,
      addonCatalogItems,
      handleSelectChannel,
      playerPort,
      persistProgressSnapshot,
    ],
  );

  const handleZapChannel = useCallback(
    (delta: -1 | 1) => {
      if (playableLinearChannels.length === 0) return;
      const currentIdx = activeChannel
        ? playableLinearChannels.findIndex((c) => c.channelId === activeChannel.channelId)
        : -1;
      const nextIdx =
        currentIdx < 0
          ? 0
          : (currentIdx + delta + playableLinearChannels.length) % playableLinearChannels.length;
      const next = playableLinearChannels[nextIdx];
      if (next) handleSelectChannel(next);
    },
    [playableLinearChannels, activeChannel, handleSelectChannel],
  );

  // Atalhos de troca rápida de canal (teclado + controle remoto TV)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'PageDown' || e.key === 'ChannelUp') {
        e.preventDefault();
        handleZapChannel(1);
      } else if (e.key === 'PageUp' || e.key === 'ChannelDown') {
        e.preventDefault();
        handleZapChannel(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleZapChannel]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const remotePromise = VitoMedia3.addListener('remoteAction', (evt) => {
      if (evt.action === 'channelUp') handleZapChannel(1);
      else if (evt.action === 'channelDown') handleZapChannel(-1);
    });
    const backPromise = CapApp.addListener('backButton', () => {
      if (detailModalItem) {
        setDetailModalItem(null);
        setRestoreFocusSignal((n) => n + 1);
        return;
      }
      if (showLab) {
        setShowLab(false);
        return;
      }
      if (activeChannel) {
        handleStopPlayback();
        return;
      }
      CapApp.exitApp();
    });
    return () => {
      remotePromise.then((h) => h.remove()).catch(() => {});
      backPromise.then((h) => h.remove()).catch(() => {});
    };
  }, [handleZapChannel, detailModalItem, showLab, activeChannel, handleStopPlayback]);

  // Handlers de favoritos, playlists, addons, histórico e configurações
  const handleToggleFavorite = useCallback((favKey: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(favKey)) next.delete(favKey);
      else next.add(favKey);
      saveFavorites(next);
      return next;
    });
  }, []);

  const handleClearFavorites = useCallback(() => {
    const empty = new Set<string>();
    setFavorites(empty);
    saveFavorites(empty);
  }, []);

  const handleImportPlaylist = useCallback((record: PrivatePlaylistRecord) => {
    setPrivatePlaylists((prev) => {
      const next = [record, ...prev];
      savePrivatePlaylists(next);
      return next;
    });
  }, []);

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setPrivatePlaylists((prev) => {
        const next = prev.filter((p) => p.id !== playlistId);
        savePrivatePlaylists(next);
        return next;
      });
      if (selectedPlaylistId === playlistId) {
        setSelectedPlaylistId('all');
      }
    },
    [selectedPlaylistId],
  );

  const handleInstallAddon = useCallback(
    (record: InstalledAddonRecord) => {
      setRemoteAddons((prev) => {
        const next = [record, ...prev.filter((a) => a.id !== record.id)];
        addonBundle.saveInstalledAddons(next);
        return next;
      });
    },
    [addonBundle],
  );

  const handleToggleAddon = useCallback(
    (addonId: string, enabled: boolean) => {
      setRemoteAddons((prev) => {
        const next = prev.map((a) => (a.id === addonId ? { ...a, enabled } : a));
        addonBundle.saveInstalledAddons(next);
        return next;
      });
    },
    [addonBundle],
  );

  const handleRemoveAddon = useCallback(
    (addonId: string) => {
      setRemoteAddons((prev) => {
        const next = prev.filter((a) => a.id !== addonId);
        addonBundle.saveInstalledAddons(next);
        return next;
      });
    },
    [addonBundle],
  );

  const handleToggleFixture = useCallback(
    (enabled: boolean) => {
      setFixtureEnabled(enabled);
      addonBundle.saveFixtureEnabled(enabled);
    },
    [addonBundle],
  );

  const handleRemoveHistory = useCallback((id: string) => {
    setWatchHistory((prev) => {
      const next = removeWatchHistoryEntry(prev, id);
      saveWatchHistory(next);
      return next;
    });
  }, []);

  const handleClearHistory = useCallback(() => {
    clearWatchHistory();
    setWatchHistory([]);
  }, []);

  const handleSelectWorkspaceTab = useCallback((tab: AppSection) => {
    setWorkspaceTab(tab);
    setSelectedCategory('Todos');
    setSelectedCountry('Todos');
    setSelectedLanguage('Todos');
  }, []);

  const handleToggleManualTv = useCallback(() => {
    const nextEnabled = !(capabilities?.manualTvModeEnabled ?? false);
    runWithWaveTransition(() => {
      devicePort.setManualTvMode(nextEnabled).then((caps) => setCapabilities(caps));
    });
  }, [capabilities, devicePort, runWithWaveTransition]);

  const handleToggleManualLowRam = useCallback(() => {
    setManualLowRam((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LOW_RAM_OVERRIDE_KEY, next ? '1' : '0');
      } catch {
        // Ignora ambientes sem storage
      }
      return next;
    });
  }, []);

  // Keep the DOM attachment callback stable: changing it would run the stage
  // effect cleanup and tear down the active HLS session on every player render.
  const handleAttachVideo = useCallback(
    (element: HTMLVideoElement | null) => playerPort.attachVideoElement(element),
    [playerPort],
  );

  const handleSeek = useCallback(
    (positionMs: number) => {
      playerPort.seek?.(positionMs).catch(() => {});
    },
    [playerPort],
  );

  const handleTogglePlayPause = useCallback(() => {
    if (playerStateRef.current.state === 'playing') {
      playerPort.pause().catch(() => {});
    } else {
      playerPort.resume().catch(() => {});
    }
  }, [playerPort]);

  const formFactor = capabilities?.formFactor ?? 'desktop';

  const playlistPanel = (
    <Suspense fallback={<LazyFallback label="Carregando playlists..." />}>
      <LazyPlaylistManagerPanel
        playlists={privatePlaylists}
        selectedPlaylistId={selectedPlaylistId}
        onSelectPlaylist={setSelectedPlaylistId}
        onImportPlaylist={handleImportPlaylist}
        onDeletePlaylist={handleDeletePlaylist}
      />
    </Suspense>
  );

  const addonPanel = (
    <Suspense fallback={<LazyFallback label="Carregando addons..." />}>
      <LazyAddonManagerPanel
        installedAddons={allInstalledAddons}
        fixtureEnabled={fixtureEnabled}
        catalogLoading={addonCatalogLoading}
        onInstallAddon={handleInstallAddon}
        onToggleAddon={handleToggleAddon}
        onRemoveAddon={handleRemoveAddon}
        onToggleFixture={handleToggleFixture}
        onRefreshCatalogs={() => setAddonRefreshKey((k) => k + 1)}
      />
    </Suspense>
  );

  const historyPanel = (
    <Suspense fallback={<LazyFallback label="Carregando histórico..." />}>
      <LazyWatchHistoryPanel
        watchHistory={watchHistory}
        continueWatching={continueWatching}
        onResume={handleResumeHistory}
        onRemoveEntry={handleRemoveHistory}
        onClearAll={handleClearHistory}
      />
    </Suspense>
  );

  const settingsPanel = (
    <Suspense fallback={<LazyFallback label="Carregando configurações..." />}>
      <LazySettingsPanel
        capabilities={capabilities}
        isLowRamEffective={isLowRam}
        manualLowRam={manualLowRam}
        playableCount={metrics.playableCount}
        totalCatalogCount={metrics.totalCatalogCount}
        historyCount={watchHistory.length}
        favoritesCount={favorites.size}
        regionScope={regionPref.scope}
        onChangeRegionScope={handleChangeRegionScope}
        onToggleManualTv={handleToggleManualTv}
        onToggleManualLowRam={handleToggleManualLowRam}
        onClearHistory={handleClearHistory}
        onClearFavorites={handleClearFavorites}
        onOpenLab={() => setShowLab(true)}
      />
    </Suspense>
  );

  const homeView = (
    <StreamingHomeView
      heroItem={homeRails.heroItem}
      metrics={metrics}
      continueWatching={continueWatching}
      liveBrazilRail={homeRails.liveBrazilRail}
      moviesRail={homeRails.moviesRail}
      seriesRail={homeRails.seriesRail}
      animeRail={homeRails.animeRail}
      sportsFastRail={homeRails.sportsFastRail}
      docsMusicRail={homeRails.docsMusicRail}
      addonRail={homeRails.addonRail}
      activeItemId={activeItemId}
      activeChannelId={activeChannel?.channelId ?? null}
      favorites={favorites}
      mobile={formFactor === 'mobile'}
      regionScope={regionPref.scope}
      onChangeRegionScope={handleChangeRegionScope}
      onPlayItem={handlePlayItem}
      onOpenDetails={handleOpenDetails}
      onResumeHistory={handleResumeHistory}
      onRemoveHistory={handleRemoveHistory}
      onToggleFavorite={handleToggleFavorite}
      onNavigateSection={handleSelectWorkspaceTab}
    />
  );

  const videoStage = (
    <WebVideoStage
      activeChannel={activeChannel}
      playerState={playerState}
      lastError={lastError}
      isNativeMedia3={playerPort.isNativeMedia3}
      canZap={playableLinearChannels.length > 1}
      seriesTitle={activeSeriesTitle}
      episodeLabel={activeEpisodeLabel}
      subtitleTracks={activeSubtitleTracks}
      onAttachVideo={handleAttachVideo}
      onToggleMute={() => playerPort.setMuted(!playerState.isMuted)}
      onTogglePlayPause={handleTogglePlayPause}
      onSeek={handleSeek}
      onRetry={() => {
        if (activeChannel) handleSelectChannel(activeChannel, activeItemId ?? undefined);
      }}
      onPrevChannel={() => handleZapChannel(-1)}
      onNextChannel={() => handleZapChannel(1)}
      onStop={handleStopPlayback}
    />
  );

  return (
    <div className={isLowRam ? 'vito-low-ram' : ''}>
      <PersonaBackdrop lowRam={isLowRam} />
      <WaveTransitionOverlay transitionKey={waveKey} visible={waveVisible} disabled={isLowRam} />

      {showLab ? (
        <div className="relative z-10 min-h-screen p-4 md:p-8">
          <Suspense fallback={<LazyFallback label="Carregando laboratório de segurança..." />}>
            <LazySecurityLabPanel
              capabilities={capabilities}
              inputMode={inputMode}
              allowlist={allowlist}
              onToggleManualTv={handleToggleManualTv}
              onClose={() => setShowLab(false)}
            />
          </Suspense>
        </div>
      ) : formFactor === 'tv' ? (
        <Tv10FootShell
          workspaceTab={workspaceTab}
          privatePlaylistsCount={privatePlaylists.length}
          favoritesCount={favorites.size}
          historyCount={watchHistory.length}
          activeAddonsCount={enabledAddons.length}
          playableCount={metrics.playableCount}
          totalCatalogCount={metrics.totalCatalogCount}
          items={filteredItems}
          homeFeatured={homeRails.heroItem}
          continueWatching={continueWatching}
          homeLiveRail={homeRails.liveBrazilRail}
          homeMoviesRail={homeRails.moviesRail}
          homeSeriesRail={homeRails.seriesRail}
          homeAnimeRail={homeRails.animeRail}
          accessFilter={accessFilter}
          activeItemId={activeItemId}
          activeChannelId={activeChannel?.channelId ?? null}
          restoreFocusSignal={restoreFocusSignal}
          playlistPanel={playlistPanel}
          addonPanel={addonPanel}
          historyPanel={historyPanel}
          settingsPanel={settingsPanel}
          videoStage={videoStage}
          regionScope={regionPref.scope}
          onChangeRegionScope={handleChangeRegionScope}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onSelectAccessFilter={setAccessFilter}
          onPlayItem={handlePlayItem}
          onResumeHistory={handleResumeHistory}
          onExitTvMode={handleToggleManualTv}
        />
      ) : formFactor === 'mobile' ? (
        <MobileShell
          workspaceTab={workspaceTab}
          privatePlaylistsCount={privatePlaylists.length}
          favoritesCount={favorites.size}
          historyCount={watchHistory.length}
          activeAddonsCount={enabledAddons.length}
          items={filteredItems}
          categories={categories}
          countries={countries}
          languages={languages}
          selectedCategory={selectedCategory}
          selectedCountry={selectedCountry}
          selectedLanguage={selectedLanguage}
          accessFilter={accessFilter}
          searchQuery={searchQuery}
          activeItemId={activeItemId}
          activeChannelId={activeChannel?.channelId ?? null}
          favorites={favorites}
          homeView={homeView}
          playlistPanel={playlistPanel}
          addonPanel={addonPanel}
          historyPanel={historyPanel}
          settingsPanel={settingsPanel}
          videoStage={videoStage}
          regionScope={regionPref.scope}
          onChangeRegionScope={handleChangeRegionScope}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onSelectCategory={setSelectedCategory}
          onSelectCountry={setSelectedCountry}
          onSelectLanguage={setSelectedLanguage}
          onSelectAccessFilter={setAccessFilter}
          onSearchChange={setSearchQuery}
          onPlayItem={handlePlayItem}
          onOpenDetails={handleOpenDetails}
          onToggleFavorite={handleToggleFavorite}
          onSwitchToTv={handleToggleManualTv}
        />
      ) : (
        <DesktopShell
          workspaceTab={workspaceTab}
          privatePlaylistsCount={privatePlaylists.length}
          favoritesCount={favorites.size}
          historyCount={watchHistory.length}
          activeAddonsCount={enabledAddons.length}
          playableCount={metrics.playableCount}
          totalCatalogCount={metrics.totalCatalogCount}
          items={filteredItems}
          categories={categories}
          countries={countries}
          languages={languages}
          selectedCategory={selectedCategory}
          selectedCountry={selectedCountry}
          selectedLanguage={selectedLanguage}
          accessFilter={accessFilter}
          searchQuery={searchQuery}
          activeItemId={activeItemId}
          activeChannelId={activeChannel?.channelId ?? null}
          favorites={favorites}
          homeView={homeView}
          playlistPanel={playlistPanel}
          addonPanel={addonPanel}
          historyPanel={historyPanel}
          settingsPanel={settingsPanel}
          videoStage={videoStage}
          regionScope={regionPref.scope}
          onChangeRegionScope={handleChangeRegionScope}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onSelectCategory={setSelectedCategory}
          onSelectCountry={setSelectedCountry}
          onSelectLanguage={setSelectedLanguage}
          onSelectAccessFilter={setAccessFilter}
          onSearchChange={setSearchQuery}
          onPlayItem={handlePlayItem}
          onOpenDetails={handleOpenDetails}
          onToggleFavorite={handleToggleFavorite}
          onSwitchToTv={handleToggleManualTv}
        />
      )}

      {detailModalItem && (
        <Suspense fallback={null}>
          <LazyMediaDetailModal
            item={detailModalItem}
            installedAddons={allInstalledAddons}
            watchHistory={watchHistory}
            isFavorite={
              favorites.has(detailModalItem.id) ||
              (detailModalItem.channel
                ? favorites.has(detailModalItem.channel.channelId)
                : false)
            }
            onClose={() => {
              setDetailModalItem(null);
              setRestoreFocusSignal((n) => n + 1);
            }}
            onToggleFavorite={handleToggleFavorite}
            onPlaySource={handlePlayFromModal}
          />
        </Suspense>
      )}
    </div>
  );
};
