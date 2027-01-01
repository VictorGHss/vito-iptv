import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import metaRaw from '../../../data/catalog.metadata.json';
import playbackRaw from '../../../data/playback.approved.json';
import restrictedRaw from '../../../data/catalog.restricted.json';
import epgRaw from '../../../data/epg.br.json';
import {
  buildApprovedOrigins,
  composeCatalog,
  extractCategories,
  extractCountries,
  extractLanguages,
  isPlayableInApp,
  loadFavorites,
  loadPrivatePlaylists,
  saveFavorites,
  savePrivatePlaylists,
  type CatalogChannel,
  type EpgDocument,
  type MetadataDocument,
  type PlaybackApprovedDocument,
  type PrivatePlaylistRecord,
  type RestrictedDocument,
} from '../../../packages/core/src/index.js';
import type {
  DeviceCapabilities,
  InputMode,
  PlayerError,
  PlayerStateSnapshot,
} from '../../../packages/platform-ports/src/index.js';
import { SecurityLabPanel } from '../../lab/src/SecurityLabPanel.js';
import { createDeviceAdapter, VitoMedia3 } from './adapters/deviceAdapter.js';
import { createUnifiedPlayerAdapter } from './adapters/playerAdapter.js';
import { PersonaBackdrop } from './components/PersonaBackdrop.js';
import { PlaylistManagerPanel } from './components/PlaylistManagerPanel.js';
import { WaveTransitionOverlay } from './components/WaveTransitionOverlay.js';
import { WebVideoStage } from './components/WebVideoStage.js';
import { DesktopShell } from './shells/DesktopShell.js';
import { MobileShell } from './shells/MobileShell.js';
import { Tv10FootShell } from './shells/Tv10FootShell.js';

function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export type WorkspaceTab = 'catalog' | 'playlists' | 'favorites';

export type AccessFilter =
  | 'all'
  | 'playable'
  | 'official_link'
  | 'subscription_required'
  | 'pending_or_unavailable';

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

export const App: React.FC = () => {
  const devicePort = useMemo(() => createDeviceAdapter(), []);
  const playerPort = useMemo(() => createUnifiedPlayerAdapter(), []);

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('catalog');
  const [privatePlaylists, setPrivatePlaylists] = useState<PrivatePlaylistRecord[]>(() =>
    loadPrivatePlaylists(),
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | 'all'>('all');
  const [extendedCatalog, setExtendedCatalog] = useState<CatalogChannel[]>([]);
  useEffect(() => {
    let active = true;
    fetch(new URL('data/catalog.metadata.extended.json', document.baseURI))
      .then((response) => { if (!response.ok) throw new Error('Catálogo ampliado indisponível'); return response.json() as Promise<MetadataDocument>; })
      .then((metadata) => {
        if (!active) return;
        setExtendedCatalog(composeCatalog(metadata, { schemaVersion: '3.0.0', approved: [] }, { schemaVersion: '3.0.0', restricted: [] }, { schemaVersion: '3.0.0', timezone: 'UTC', entries: [] }));
      })
      .catch(() => { /* catálogo curado permanece disponível offline */ });
    return () => { active = false; };
  }, []);
  const catalogChannels = useMemo(() => [...composedCatalog, ...extendedCatalog], [extendedCatalog]);
  const [renderLimit, setRenderLimit] = useState(80);

  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [selectedCountry, setSelectedCountry] = useState<string>('Todos');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('Todos');
  const [accessFilter, setAccessFilter] = useState<AccessFilter>('playable');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [favorites, setFavorites] = useState<Set<string>>(() =>
    loadFavorites(['tv-camara', 'mux-qa-reference', 'rpc-tv-curitiba', 'sportv']),
  );

  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>('pointer');
  const [showLab, setShowLab] = useState<boolean>(() => isStandaloneLabRequested());

  const [waveVisible, setWaveVisible] = useState<boolean>(false);
  const [waveKey, setWaveKey] = useState<number>(0);
  const waveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeChannel, setActiveChannel] = useState<CatalogChannel | null>(null);
  const [playerState, setPlayerState] = useState<PlayerStateSnapshot>({
    state: 'idle',
    channelId: null,
    positionMs: 0,
    durationMs: null,
    isMuted: false,
    volume: 1,
  });
  const [lastError, setLastError] = useState<PlayerError | null>(null);

  const isLowRam = capabilities?.isLowRamDevice ?? false;

  useEffect(() => {
    playerPort.setLowMemoryProfile(isLowRam);
  }, [playerPort, isLowRam]);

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

  const allowlist = useMemo(() => buildApprovedOrigins(composedCatalog), []);

  const allPrivateChannels = useMemo(
    () => privatePlaylists.flatMap((p) => p.channels),
    [privatePlaylists],
  );

  const sourceChannels = useMemo<readonly CatalogChannel[]>(() => {
    if (workspaceTab === 'playlists') {
      if (selectedPlaylistId === 'all') return allPrivateChannels;
      return privatePlaylists.find((p) => p.id === selectedPlaylistId)?.channels ?? [];
    }
    if (workspaceTab === 'favorites') {
      return [...catalogChannels, ...allPrivateChannels].filter((ch) =>
        favorites.has(ch.channelId),
      );
    }
    return catalogChannels;
  }, [workspaceTab, selectedPlaylistId, allPrivateChannels, privatePlaylists, favorites, catalogChannels]);

  const categories = useMemo(() => extractCategories(sourceChannels), [sourceChannels]);
  const countries = useMemo(() => extractCountries(sourceChannels), [sourceChannels]);
  const languages = useMemo(() => extractLanguages(sourceChannels), [sourceChannels]);

  const searchIndex = useMemo(() => sourceChannels.map((channel) => ({
    channel,
    names: [channel.title, ...(channel.aliases ?? [])].map(normalizeSearch),
    metadata: normalizeSearch([channel.network, channel.category, channel.country, channel.region].join(' ')),
  })), [sourceChannels]);

  const filteredChannels = useMemo(() => {
    const query = normalizeSearch(searchQuery);
    const terms = query ? query.split(' ') : [];
    const matches = searchIndex.flatMap(({ channel: ch, names, metadata }) => {
      if (selectedCategory !== 'Todos' && ch.category !== selectedCategory) return [];
      if (selectedCountry !== 'Todos' && ch.country.toUpperCase() !== selectedCountry) return [];
      if (selectedLanguage !== 'Todos' && !ch.languages.some((l) => l.toLowerCase() === selectedLanguage.toLowerCase())) return [];
      const accessOk = workspaceTab !== 'catalog' || Boolean(query) || accessFilter === 'all' ||
        (accessFilter === 'playable' && isPlayableInApp(ch)) ||
        accessFilter === ch.accessStatus ||
        (accessFilter === 'pending_or_unavailable' &&
          (ch.accessStatus === 'pending_review' || ch.accessStatus === 'unavailable'));
      if (!accessOk) return [];
      const text = [...names, metadata].join(' ');
      if (!terms.every((term) => text.includes(term))) return [];
      const score = !query ? 0 : names[0] === query ? 5 : names.includes(query) ? 4 :
        names.some((name) => name.startsWith(query)) ? 3 :
        names.some((name) => terms.every((term) => name.includes(term))) ? 2 : 1;
      return [{ ch, score }];
    });
    return matches.sort((a, b) => b.score - a.score).map(({ ch }) => ch);
  }, [searchIndex, selectedCategory, selectedCountry, selectedLanguage, workspaceTab, accessFilter, searchQuery]);

  useEffect(() => { setRenderLimit(80); }, [workspaceTab, selectedCategory, selectedCountry, selectedLanguage, accessFilter, searchQuery, selectedPlaylistId]);
  const displayedChannels = filteredChannels.slice(0, renderLimit);

  const playableChannels = useMemo(
    () => filteredChannels.filter((ch) => isPlayableInApp(ch) && Boolean(ch.streamUrl)),
    [filteredChannels],
  );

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
    const unsubState = playerPort.onStateChange((snap) => setPlayerState(snap));
    const unsubError = playerPort.onError((err) => setLastError(err));
    const unsubClosed = playerPort.onClosed(() => {
      setActiveChannel(null);
    });
    return () => {
      unsubState();
      unsubError();
      unsubClosed();
    };
  }, [playerPort]);

  const handleSelectChannel = useCallback(
    (ch: CatalogChannel) => {
      setLastError(null);
      setActiveChannel(ch);

      const canPlayDirect =
        (ch.accessStatus === 'approved_direct' || ch.accessStatus === 'user_playlist') &&
        Boolean(ch.streamUrl);

      if (canPlayDirect && ch.streamUrl) {
        playerPort
          .play({
            channelId: ch.channelId,
            title: ch.title,
            streamUrl: ch.streamUrl,
            isLive: ch.isLive,
            sourceType: ch.sourceType,
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Falha ao iniciar canal.';
            setLastError({ code: 'UNKNOWN', message, recoverable: true, channelId: ch.channelId });
          });
      } else {
        playerPort.stop().catch(() => {});
        setActiveChannel(ch);
      }
    },
    [playerPort],
  );

  const handleZapChannel = useCallback(
    (delta: -1 | 1) => {
      if (playableChannels.length === 0) return;
      const currentIdx = activeChannel
        ? playableChannels.findIndex((c) => c.channelId === activeChannel.channelId)
        : -1;
      const nextIdx =
        currentIdx < 0
          ? 0
          : (currentIdx + delta + playableChannels.length) % playableChannels.length;
      const next = playableChannels[nextIdx];
      if (next) handleSelectChannel(next);
    },
    [playableChannels, activeChannel, handleSelectChannel],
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
      if (showLab) {
        setShowLab(false);
        return;
      }
      if (activeChannel) {
        playerPort.stop().catch(() => {});
        setActiveChannel(null);
        return;
      }
      CapApp.exitApp();
    });
    return () => {
      remotePromise.then((h) => h.remove()).catch(() => {});
      backPromise.then((h) => h.remove()).catch(() => {});
    };
  }, [handleZapChannel, showLab, activeChannel, playerPort]);

  const handleToggleFavorite = useCallback((channelId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      saveFavorites(next);
      return next;
    });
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

  const handleSelectWorkspaceTab = useCallback((tab: WorkspaceTab) => {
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

  // Keep the DOM attachment callback stable: changing it would run the stage
  // effect cleanup and tear down the active HLS session on every player render.
  const handleAttachVideo = useCallback(
    (element: HTMLVideoElement | null) => playerPort.attachVideoElement(element),
    [playerPort],
  );

  const formFactor = capabilities?.formFactor ?? 'desktop';

  const playlistPanel = (
    <PlaylistManagerPanel
      playlists={privatePlaylists}
      selectedPlaylistId={selectedPlaylistId}
      onSelectPlaylist={setSelectedPlaylistId}
      onImportPlaylist={handleImportPlaylist}
      onDeletePlaylist={handleDeletePlaylist}
    />
  );

  const videoStage = (
    <WebVideoStage
      activeChannel={activeChannel}
      playerState={playerState}
      lastError={lastError}
      isNativeMedia3={playerPort.isNativeMedia3}
      canZap={playableChannels.length > 1}
      onAttachVideo={handleAttachVideo}
      onToggleMute={() => playerPort.setMuted(!playerState.isMuted)}
      onRetry={() => {
        if (activeChannel) handleSelectChannel(activeChannel);
      }}
      onPrevChannel={() => handleZapChannel(-1)}
      onNextChannel={() => handleZapChannel(1)}
      onStop={() => {
        playerPort.stop().catch(() => {});
        setActiveChannel(null);
      }}
    />
  );

  return (
    <div className={isLowRam ? 'vito-low-ram' : ''}>
      <PersonaBackdrop lowRam={isLowRam} />
      <WaveTransitionOverlay transitionKey={waveKey} visible={waveVisible} disabled={isLowRam} />

      {showLab ? (
        <div className="relative z-10 min-h-screen p-4 md:p-8">
          <SecurityLabPanel
            capabilities={capabilities}
            inputMode={inputMode}
            allowlist={allowlist}
            onToggleManualTv={handleToggleManualTv}
            onClose={() => setShowLab(false)}
          />
        </div>
      ) : formFactor === 'tv' ? (
        <Tv10FootShell
          workspaceTab={workspaceTab}
          privatePlaylistsCount={privatePlaylists.length}
          favoritesCount={favorites.size}
          channels={displayedChannels}
          categories={categories}
          selectedCategory={selectedCategory}
          accessFilter={accessFilter}
          activeChannelId={activeChannel?.channelId ?? null}
          playlistPanel={playlistPanel}
          videoStage={videoStage}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onSelectCategory={setSelectedCategory}
          onSelectAccessFilter={setAccessFilter}
          onPlayChannel={handleSelectChannel}
          onExitTvMode={handleToggleManualTv}
        />
      ) : formFactor === 'mobile' ? (
        <MobileShell
          workspaceTab={workspaceTab}
          privatePlaylistsCount={privatePlaylists.length}
          channels={displayedChannels}
          categories={categories}
          countries={countries}
          languages={languages}
          selectedCategory={selectedCategory}
          selectedCountry={selectedCountry}
          selectedLanguage={selectedLanguage}
          accessFilter={accessFilter}
          searchQuery={searchQuery}
          activeChannelId={activeChannel?.channelId ?? null}
          favorites={favorites}
          playlistPanel={playlistPanel}
          videoStage={videoStage}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onSelectCategory={setSelectedCategory}
          onSelectCountry={setSelectedCountry}
          onSelectLanguage={setSelectedLanguage}
          onSelectAccessFilter={setAccessFilter}
          onSearchChange={setSearchQuery}
          onPlayChannel={handleSelectChannel}
          onToggleFavorite={handleToggleFavorite}
          onSwitchToTv={handleToggleManualTv}
        />
      ) : (
        <DesktopShell
          workspaceTab={workspaceTab}
          privatePlaylistsCount={privatePlaylists.length}
          favoritesCount={favorites.size}
          channels={displayedChannels}
          categories={categories}
          countries={countries}
          languages={languages}
          selectedCategory={selectedCategory}
          selectedCountry={selectedCountry}
          selectedLanguage={selectedLanguage}
          accessFilter={accessFilter}
          searchQuery={searchQuery}
          activeChannelId={activeChannel?.channelId ?? null}
          favorites={favorites}
          playlistPanel={playlistPanel}
          videoStage={videoStage}
          onSelectWorkspaceTab={handleSelectWorkspaceTab}
          onSelectCategory={setSelectedCategory}
          onSelectCountry={setSelectedCountry}
          onSelectLanguage={setSelectedLanguage}
          onSelectAccessFilter={setAccessFilter}
          onSearchChange={setSearchQuery}
          onPlayChannel={handleSelectChannel}
          onToggleFavorite={handleToggleFavorite}
          onSwitchToTv={handleToggleManualTv}
        />
      )}
      {filteredChannels.length > renderLimit && (
        <button type="button" className="relative z-40 mx-auto my-6 block vito-btn-secondary px-5 py-3 text-sm" onClick={() => setRenderLimit((count) => count + 80)}>
          Mostrar mais canais ({renderLimit} de {filteredChannels.length})
        </button>
      )}
    </div>
  );
};
