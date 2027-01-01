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
  type CatalogChannel,
  type EpgDocument,
  type MetadataDocument,
  type PlaybackApprovedDocument,
  type RestrictedDocument,
  importPrivatePlaylist, readPrivatePlaylists, savePrivatePlaylist, type PrivatePlaylist,
} from '../../../packages/core/src/index.js';
import type {
  DeviceCapabilities,
  InputMode,
  PlayerError,
  PlayerStateSnapshot,
} from '../../../packages/platform-ports/src/index.js';
import { SecurityLabPanel } from '../../lab/src/SecurityLabPanel.js';
import { createDeviceAdapter } from './adapters/deviceAdapter.js';
import { createUnifiedPlayerAdapter } from './adapters/playerAdapter.js';
import { PersonaBackdrop } from './components/PersonaBackdrop.js';
import { WaveTransitionOverlay } from './components/WaveTransitionOverlay.js';
import { WebVideoStage } from './components/WebVideoStage.js';
import { DesktopShell } from './shells/DesktopShell.js';
import { MobileShell } from './shells/MobileShell.js';
import { Tv10FootShell } from './shells/Tv10FootShell.js';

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

export const App: React.FC = () => {
  const devicePort = useMemo(() => createDeviceAdapter(), []);
  const playerPort = useMemo(() => createUnifiedPlayerAdapter(), []);

  const [privatePlaylists, setPrivatePlaylists] = useState<PrivatePlaylist[]>(() => readPrivatePlaylists());
  const [extendedCatalog, setExtendedCatalog] = useState<CatalogChannel[]>([]);
  useEffect(() => {
    let active = true;
    fetch(new URL('data/catalog.metadata.extended.json', document.baseURI))
      .then((response) => { if (!response.ok) throw new Error('Catálogo ampliado indisponível'); return response.json() as Promise<MetadataDocument>; })
      .then((metadata) => { if (!active) return; setExtendedCatalog(composeCatalog(metadata, { schemaVersion: '3.0.0', approved: [] }, { schemaVersion: '3.0.0', restricted: [] }, { schemaVersion: '3.0.0', timezone: 'UTC', entries: [] })); })
      .catch(() => { /* catálogo curado continua disponível offline */ });
    return () => { active = false; };
  }, []);
  const channels = useMemo(() => [...composedCatalog, ...extendedCatalog, ...privatePlaylists.flatMap((playlist) => playlist.channels)], [extendedCatalog, privatePlaylists]);
  const [importMessage, setImportMessage] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [accessFilter, setAccessFilter] = useState<AccessFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [favorites, setFavorites] = useState<Set<string>>(
    () => new Set(['tv-camara', 'mux-qa-reference', 'rpc-tv-curitiba', 'sportv']),
  );
  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>('pointer');
  const [showLab, setShowLab] = useState<boolean>(false);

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
  const showLabRef = useRef(showLab);
  showLabRef.current = showLab;

  const isLowRam = capabilities?.isLowRamDevice ?? false;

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

  const allowlist = useMemo(() => buildApprovedOrigins(channels), [channels]);
  const categories = useMemo(() => extractCategories(channels), [channels]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      const catOk = selectedCategory === 'Todos' || ch.category === selectedCategory;
      const accessOk =
        accessFilter === 'all' ||
        (accessFilter === 'playable' &&
          (ch.accessStatus === 'approved_direct' || ch.accessStatus === 'approved_embed')) ||
        (accessFilter === 'official_link' && ch.accessStatus === 'official_link') ||
        (accessFilter === 'subscription_required' && ch.accessStatus === 'subscription_required') ||
        (accessFilter === 'pending_or_unavailable' &&
          (ch.accessStatus === 'pending_review' || ch.accessStatus === 'unavailable'));
      const queryOk =
        !q ||
        ch.title.toLowerCase().includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        ch.country.toLowerCase().includes(q) ||
        ch.region.toLowerCase().includes(q) ||
        (ch.network ?? '').toLowerCase().includes(q);
      return catOk && accessOk && queryOk;
    });
  }, [channels, selectedCategory, accessFilter, searchQuery]);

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

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handlePromise = CapApp.addListener('backButton', () => {
      if (showLabRef.current) {
        setShowLab(false);
        return;
      }
      CapApp.exitApp();
    });
    return () => {
      handlePromise.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  const handleSelectChannel = useCallback(
    (ch: CatalogChannel) => {
      setLastError(null);
      setActiveChannel(ch);

      if (ch.accessStatus === 'approved_direct' && ch.streamUrl) {
        playerPort
          .play({
            channelId: ch.channelId,
            title: ch.title,
            streamUrl: ch.streamUrl,
            isLive: ch.isLive,
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Falha ao iniciar canal.';
            setLastError({ code: 'UNKNOWN', message, recoverable: false, channelId: ch.channelId });
          });
      } else {
        playerPort.stop().catch(() => {});
        setActiveChannel(ch);
      }
    },
    [playerPort],
  );

  const handleToggleFavorite = useCallback((channelId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) next.delete(channelId);
      else next.add(channelId);
      return next;
    });
  }, []);

  const handleToggleManualTv = useCallback(() => {
    const nextEnabled = !(capabilities?.manualTvModeEnabled ?? false);
    runWithWaveTransition(() => {
      devicePort.setManualTvMode(nextEnabled).then((caps) => setCapabilities(caps));
    });
  }, [capabilities, devicePort, runWithWaveTransition]);

  const handleOpenLab = useCallback(() => {
    runWithWaveTransition(() => setShowLab(true));
  }, [runWithWaveTransition]);

  const handleCloseLab = useCallback(() => {
    runWithWaveTransition(() => setShowLab(false));
  }, [runWithWaveTransition]);

  const formFactor = capabilities?.formFactor ?? 'desktop';

  const videoStage = (
    <WebVideoStage
      activeChannel={activeChannel}
      playerState={playerState}
      lastError={lastError}
      isNativeMedia3={playerPort.isNativeMedia3}
      onAttachVideo={(el) => playerPort.attachVideoElement(el)}
      onToggleMute={() => playerPort.setMuted(!playerState.isMuted)}
      onStop={() => {
        playerPort.stop().catch(() => {});
        setActiveChannel(null);
      }}
    />
  );

  return (
    <div className={isLowRam ? 'vito-low-ram' : ''}>
      <label className="fixed bottom-4 right-4 z-50 vito-btn-secondary cursor-pointer px-4 py-3 text-xs shadow-lg">
        Importar playlist M3U
        <input className="sr-only" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain" onChange={async (event) => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (!file) return;
          try { const text = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Arquivo M3U inválido.')); reader.onerror = () => reject(new Error('Falha ao ler arquivo.')); reader.readAsText(file); }); const { playlist, result } = importPrivatePlaylist(file.name, text); savePrivatePlaylist(playlist); setPrivatePlaylists(readPrivatePlaylists()); setImportMessage(`${result.accepted.length} canais importados para playlist particular; ${result.rejectedInsecureCount} HTTP/restritos, ${result.rejectedInvalidCount} inválidos e ${result.duplicateCount} duplicados ignorados.`); }
          catch (error) { setImportMessage(error instanceof Error ? error.message : 'Não foi possível importar a playlist.'); }
        }} />
      </label>
      {importMessage && <div role="status" className="fixed bottom-16 right-4 z-50 max-w-sm border border-vito-cyan bg-vito-surface p-3 text-sm text-vito-ice">{importMessage}<button className="ml-3 underline" onClick={() => setImportMessage('')}>Fechar</button></div>}
      <PersonaBackdrop lowRam={isLowRam} />
      <WaveTransitionOverlay transitionKey={waveKey} visible={waveVisible} disabled={isLowRam} />

      {showLab ? (
        <div className="relative z-10 min-h-screen p-4 md:p-8">
          <SecurityLabPanel
            capabilities={capabilities}
            inputMode={inputMode}
            allowlist={allowlist}
            onToggleManualTv={handleToggleManualTv}
            onClose={handleCloseLab}
          />
        </div>
      ) : formFactor === 'tv' ? (
        <Tv10FootShell
          channels={filteredChannels}
          categories={categories}
          selectedCategory={selectedCategory}
          accessFilter={accessFilter}
          activeChannelId={activeChannel?.channelId ?? null}
          videoStage={videoStage}
          onSelectCategory={setSelectedCategory}
          onSelectAccessFilter={setAccessFilter}
          onPlayChannel={handleSelectChannel}
          onOpenLab={handleOpenLab}
        />
      ) : formFactor === 'mobile' ? (
        <MobileShell
          channels={filteredChannels}
          categories={categories}
          selectedCategory={selectedCategory}
          accessFilter={accessFilter}
          searchQuery={searchQuery}
          activeChannelId={activeChannel?.channelId ?? null}
          favorites={favorites}
          videoStage={videoStage}
          onSelectCategory={setSelectedCategory}
          onSelectAccessFilter={setAccessFilter}
          onSearchChange={setSearchQuery}
          onPlayChannel={handleSelectChannel}
          onToggleFavorite={handleToggleFavorite}
          onOpenLab={handleOpenLab}
          onSwitchToTv={handleToggleManualTv}
        />
      ) : (
        <DesktopShell
          channels={filteredChannels}
          categories={categories}
          selectedCategory={selectedCategory}
          accessFilter={accessFilter}
          searchQuery={searchQuery}
          activeChannelId={activeChannel?.channelId ?? null}
          favorites={favorites}
          videoStage={videoStage}
          onSelectCategory={setSelectedCategory}
          onSelectAccessFilter={setAccessFilter}
          onSearchChange={setSearchQuery}
          onPlayChannel={handleSelectChannel}
          onToggleFavorite={handleToggleFavorite}
          onOpenLab={handleOpenLab}
          onSwitchToTv={handleToggleManualTv}
        />
      )}
    </div>
  );
};
