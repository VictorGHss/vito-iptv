import React, { useEffect } from 'react';
import { init } from '@noriginmedia/norigin-spatial-navigation-core';
import { FocusContext, useFocusable } from '@noriginmedia/norigin-spatial-navigation-react';
import { isPlayableInApp, type CatalogChannel } from '../../../../packages/core/src/index.js';
import type { AccessFilter, WorkspaceTab } from '../App.js';

interface Tv10FootShellProps {
  readonly workspaceTab: WorkspaceTab;
  readonly privatePlaylistsCount: number;
  readonly favoritesCount: number;
  readonly channels: readonly CatalogChannel[];
  readonly categories: readonly string[];
  readonly selectedCategory: string;
  readonly accessFilter: AccessFilter;
  readonly activeChannelId: string | null;
  readonly playlistPanel: React.ReactNode;
  readonly videoStage: React.ReactNode;
  readonly onSelectWorkspaceTab: (tab: WorkspaceTab) => void;
  readonly onSelectCategory: (cat: string) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onPlayChannel: (channel: CatalogChannel) => void;
  readonly onExitTvMode: () => void;
}

let noriginInitialized = false;

function ensureNoriginInitialized(): void {
  if (noriginInitialized) return;
  // Run synchronously in this shell's render, before React mounts child
  // useFocusable effects. A parent useEffect runs too late for those effects.
  init({ debug: false, visualDebug: false, throttle: 80, throttleKeypresses: true });
  noriginInitialized = true;
}

const TV_STATUS_TAG: Record<CatalogChannel['accessStatus'], string> = {
  approved_direct: 'APROVADO • HLS',
  approved_embed: 'EMBED OFICIAL',
  user_playlist: 'LISTA PARTICULAR',
  official_link: 'SITE OFICIAL',
  subscription_required: 'ASSINATURA',
  pending_review: 'EM REVISÃO',
  unavailable: 'INDISPONÍVEL',
};

interface TvCardProps {
  readonly channel: CatalogChannel;
  readonly isActive: boolean;
  readonly onSelect: (ch: CatalogChannel) => void;
}

const TvChannelCard: React.FC<TvCardProps> = ({ channel, isActive, onSelect }) => {
  const { ref, focused } = useFocusable({
    focusKey: `tv-ch-${channel.channelId}`,
    onEnterPress: () => onSelect(channel),
  });

  const playable = isPlayableInApp(channel);

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onClick={() => onSelect(channel)}
      className={`vito-card flex flex-col justify-between p-5 text-left ${
        focused ? 'vito-card--tv-focused' : isActive ? 'vito-card--active' : ''
      }`}
    >
      <div>
        <span className={`vito-kicker ${focused || playable ? 'vito-kicker--accent' : ''}`}>
          {isActive && playable ? 'NO AR' : TV_STATUS_TAG[channel.accessStatus]}
        </span>
        <div className="mt-3 font-heading text-xl font-bold leading-snug text-white">
          {channel.title}
        </div>
      </div>
      <div className="mt-4 font-mono text-xs text-vito-cyan">
        {channel.modality.toUpperCase()} // {channel.region}{' '}
        {channel.epg?.available ? `• EPG (${channel.epg.guidesCount})` : ''}
      </div>
    </button>
  );
};

interface TvNavButtonProps {
  readonly label: string;
  readonly focusKey: string;
  readonly active: boolean;
  readonly onSelect: () => void;
}

const TvNavButton: React.FC<TvNavButtonProps> = ({ label, focusKey, active, onSelect }) => {
  const { ref, focused } = useFocusable({
    focusKey,
    onEnterPress: onSelect,
  });

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onClick={onSelect}
      className={`vito-nav-item mb-2 px-4 py-2.5 text-sm ${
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
  channels,
  categories,
  selectedCategory,
  accessFilter,
  activeChannelId,
  playlistPanel,
  videoStage,
  onSelectWorkspaceTab,
  onSelectCategory,
  onSelectAccessFilter,
  onPlayChannel,
  onExitTvMode,
}) => {
  ensureNoriginInitialized();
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

  const headerTitle =
    workspaceTab === 'playlists'
      ? 'Minhas Listas'
      : workspaceTab === 'favorites'
        ? 'Favoritos'
        : selectedCategory;

  return (
    <FocusContext.Provider value={rootFocusKey}>
      <div
        ref={rootRef}
        className="vito-tv-overscan relative z-10 flex min-h-screen text-vito-ice"
      >
        <aside className="vito-surface-block mr-8 w-64 shrink-0 p-5">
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
            <TvNavButton
              label="Catálogo Integrado"
              focusKey="tv-tab-catalog"
              active={workspaceTab === 'catalog'}
              onSelect={() => onSelectWorkspaceTab('catalog')}
            />
            <TvNavButton
              label={`Minhas Listas (${privatePlaylistsCount})`}
              focusKey="tv-tab-playlists"
              active={workspaceTab === 'playlists'}
              onSelect={() => onSelectWorkspaceTab('playlists')}
            />
            <TvNavButton
              label={`Favoritos (${favoritesCount})`}
              focusKey="tv-tab-favorites"
              active={workspaceTab === 'favorites'}
              onSelect={() => onSelectWorkspaceTab('favorites')}
            />

            {workspaceTab === 'catalog' && (
              <div className="my-3 border-t border-vito-cyan/20 pt-3">
                <TvNavButton
                  label={accessFilter === 'playable' ? 'Filtro: Só Reproduzíveis' : 'Filtro: Todos'}
                  focusKey="tv-filter-toggle"
                  active={accessFilter === 'playable'}
                  onSelect={() =>
                    onSelectAccessFilter(accessFilter === 'playable' ? 'all' : 'playable')
                  }
                />
              </div>
            )}

            <div className="my-3 border-t border-vito-cyan/20 pt-3">
              {categories.map((cat) => (
                <TvNavButton
                  key={cat}
                  label={cat}
                  focusKey={`tv-cat-${cat}`}
                  active={selectedCategory === cat}
                  onSelect={() => onSelectCategory(cat)}
                />
              ))}
            </div>

            <div className="mt-4 border-t border-vito-cyan/20 pt-4">
              <TvNavButton
                label="Sair do Modo TV"
                focusKey="tv-exit-mode"
                active={false}
                onSelect={onExitTvMode}
              />
            </div>
          </nav>
        </aside>

        <main className="relative flex-1 overflow-hidden">
          <div className="vito-watermark" aria-hidden="true">
            {headerTitle}
          </div>

          <header className="vito-section-header relative z-10 mb-6 flex items-end justify-between">
            <div>
              <span className="vito-kicker mb-2">D-PAD • CH+ / CH- TROCA RÁPIDA</span>
              <h1 className="vito-display-title text-4xl text-vito-ice">{headerTitle}</h1>
              <p className="mt-2 font-mono text-sm text-slate-300">
                Use as setas e OK para escolher. PageUp/PageDown ou CH-/CH+ trocam o canal ativo.
              </p>
            </div>
            <span className="vito-kicker">{channels.length} CANAIS</span>
          </header>

          {workspaceTab === 'playlists' && <div className="relative z-10">{playlistPanel}</div>}

          <div className="relative z-10">{videoStage}</div>

          <div className="relative z-10 grid grid-cols-2 gap-6 lg:grid-cols-3">
            {channels.map((ch) => (
              <TvChannelCard
                key={ch.channelId}
                channel={ch}
                isActive={ch.channelId === activeChannelId}
                onSelect={onPlayChannel}
              />
            ))}
          </div>
        </main>
      </div>
    </FocusContext.Provider>
  );
};
