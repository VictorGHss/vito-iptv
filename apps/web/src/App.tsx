import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import catalogRaw from '../../../data/catalog.json';
import {
  buildApprovedOrigins,
  extractCategories,
  parseHttpsM3u,
  type CatalogChannel,
  type CatalogDocument,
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
import { WebVideoStage } from './components/WebVideoStage.js';
import { DesktopShell } from './shells/DesktopShell.js';
import { MobileShell } from './shells/MobileShell.js';
import { Tv10FootShell } from './shells/Tv10FootShell.js';

const initialCatalog = catalogRaw as CatalogDocument;

export const App: React.FC = () => {
  const devicePort = useMemo(() => createDeviceAdapter(), []);
  const playerPort = useMemo(() => createUnifiedPlayerAdapter(), []);

  const [channels, setChannels] = useState<readonly CatalogChannel[]>(initialCatalog.channels);
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set(['rede-minas', 'tve-rs']));
  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>('pointer');
  const [showLab, setShowLab] = useState<boolean>(false);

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

  const allowlist = useMemo(() => buildApprovedOrigins(channels), [channels]);
  const categories = useMemo(() => extractCategories(channels), [channels]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      const catOk = selectedCategory === 'Todos' || ch.category === selectedCategory;
      const queryOk = !q || ch.title.toLowerCase().includes(q) || ch.category.toLowerCase().includes(q);
      return catOk && queryOk;
    });
  }, [channels, selectedCategory, searchQuery]);

  // Inicializa capacidades reais e listeners de entrada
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

  // Sincroniza allowlist de origens aprovadas com o player (Web e Nativo Media3)
  useEffect(() => {
    playerPort.syncApprovedCatalog(allowlist).catch(() => {});
  }, [playerPort, allowlist]);

  // Eventos do PlayerPort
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

  // Botão Back físico no Android (Capacitor App)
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

  const handlePlayChannel = useCallback(
    (ch: CatalogChannel) => {
      setLastError(null);
      setActiveChannel(ch);
      playerPort.play(ch).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Falha ao iniciar canal.';
        setLastError({ code: 'UNKNOWN', message, recoverable: false, channelId: ch.channelId });
      });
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
    devicePort.setManualTvMode(nextEnabled).then((caps) => setCapabilities(caps));
  }, [capabilities, devicePort]);

  const handleImportM3u = useCallback((rawText: string) => {
    const parsed = parseHttpsM3u(rawText, 'lab-m3u');
    if (parsed.accepted.length > 0) {
      setChannels((prev) => {
        const existingIds = new Set(prev.map((c) => c.channelId));
        const fresh = parsed.accepted.filter((c) => !existingIds.has(c.channelId));
        return [...prev, ...fresh];
      });
    }
    return {
      accepted: parsed.accepted.length,
      rejectedInsecure: parsed.rejectedInsecureCount,
      rejectedInvalid: parsed.rejectedInvalidCount,
    };
  }, []);

  if (showLab) {
    return (
      <div className="min-h-screen bg-vito-canvas p-4 md:p-8">
        <SecurityLabPanel
          capabilities={capabilities}
          inputMode={inputMode}
          allowlist={allowlist}
          onToggleManualTv={handleToggleManualTv}
          onImportM3u={handleImportM3u}
          onClose={() => setShowLab(false)}
        />
      </div>
    );
  }

  const formFactor = capabilities?.formFactor ?? 'desktop';

  if (formFactor === 'tv') {
    return (
      <Tv10FootShell
        channels={filteredChannels}
        categories={categories}
        selectedCategory={selectedCategory}
        activeChannelId={activeChannel?.channelId ?? null}
        onSelectCategory={setSelectedCategory}
        onPlayChannel={handlePlayChannel}
        onOpenLab={() => setShowLab(true)}
      />
    );
  }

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

  if (formFactor === 'mobile') {
    return (
      <MobileShell
        channels={filteredChannels}
        categories={categories}
        selectedCategory={selectedCategory}
        searchQuery={searchQuery}
        activeChannelId={activeChannel?.channelId ?? null}
        favorites={favorites}
        videoStage={videoStage}
        onSelectCategory={setSelectedCategory}
        onSearchChange={setSearchQuery}
        onPlayChannel={handlePlayChannel}
        onToggleFavorite={handleToggleFavorite}
        onOpenLab={() => setShowLab(true)}
        onSwitchToTv={handleToggleManualTv}
      />
    );
  }

  return (
    <DesktopShell
      channels={filteredChannels}
      categories={categories}
      selectedCategory={selectedCategory}
      searchQuery={searchQuery}
      activeChannelId={activeChannel?.channelId ?? null}
      favorites={favorites}
      videoStage={videoStage}
      onSelectCategory={setSelectedCategory}
      onSearchChange={setSearchQuery}
      onPlayChannel={handlePlayChannel}
      onToggleFavorite={handleToggleFavorite}
      onOpenLab={() => setShowLab(true)}
      onSwitchToTv={handleToggleManualTv}
    />
  );
};
