import React, { useEffect } from 'react';
import { init } from '@noriginmedia/norigin-spatial-navigation-core';
import { FocusContext, useFocusable } from '@noriginmedia/norigin-spatial-navigation-react';
import type { CatalogChannel } from '../../../../packages/core/src/index.js';

interface Tv10FootShellProps {
  readonly channels: readonly CatalogChannel[];
  readonly categories: readonly string[];
  readonly selectedCategory: string;
  readonly activeChannelId: string | null;
  readonly onSelectCategory: (cat: string) => void;
  readonly onPlayChannel: (channel: CatalogChannel) => void;
  readonly onOpenLab: () => void;
}

let noriginInitialized = false;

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

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={0}
      onClick={() => onSelect(channel)}
      className={`flex flex-col justify-between rounded-xl border-2 p-4 text-left transition-transform ${
        focused
          ? 'scale-105 border-sky-400 bg-sky-950 text-white'
          : isActive
            ? 'border-sky-600 bg-vito-elevated text-white'
            : 'border-slate-700 bg-vito-surface text-slate-100 hover:border-sky-400'
      }`}
    >
      <div>
        <span className="inline-block rounded bg-sky-700 px-2 py-0.5 text-xs font-bold text-white">
          {channel.quality}
        </span>
        <div className="mt-2 text-lg font-bold leading-snug">{channel.title}</div>
      </div>
      <div className="mt-3 text-sm text-slate-300">
        {channel.category} • {channel.region}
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
      className={`mb-2 w-full rounded-lg border-2 px-4 py-3 text-left text-base font-semibold ${
        focused
          ? 'border-sky-400 bg-sky-600 text-white'
          : active
            ? 'border-sky-700 bg-vito-elevated text-sky-300'
            : 'border-transparent bg-transparent text-slate-300 hover:border-slate-600'
      }`}
    >
      {label}
    </button>
  );
};

/**
 * Shell 10-Foot UI para Android TV, Google TV e TV Boxes (overscan 5%, Norigin Spatial Navigation,
 * suporte simultâneo a D-pad e air-mouse, sem backdrop-filter pesado).
 */
export const Tv10FootShell: React.FC<Tv10FootShellProps> = ({
  channels,
  categories,
  selectedCategory,
  activeChannelId,
  onSelectCategory,
  onPlayChannel,
  onOpenLab,
}) => {
  useEffect(() => {
    if (!noriginInitialized) {
      init({
        debug: false,
        visualDebug: false,
        throttle: 80,
        throttleKeypresses: true,
      });
      noriginInitialized = true;
    }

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

  return (
    <FocusContext.Provider value={rootFocusKey}>
      <div ref={rootRef} className="vito-tv-overscan flex min-h-screen bg-vito-canvas text-slate-50">
        <aside className="mr-8 w-64 shrink-0 rounded-xl border border-slate-800 bg-vito-surface p-4">
          <div className="mb-6 border-b border-slate-800 pb-3">
            <div className="text-2xl font-extrabold tracking-tight text-sky-400">VITO IPTV</div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Modo TV • Controle Remoto
            </div>
          </div>

          <nav aria-label="Categorias TV">
            {categories.map((cat) => (
              <TvNavButton
                key={cat}
                label={cat}
                focusKey={`tv-cat-${cat}`}
                active={selectedCategory === cat}
                onSelect={() => onSelectCategory(cat)}
              />
            ))}
            <div className="mt-4 border-t border-slate-800 pt-4">
              <TvNavButton
                label="Laboratório Técnico"
                focusKey="tv-open-lab"
                active={false}
                onSelect={onOpenLab}
              />
            </div>
          </nav>
        </aside>

        <main className="flex-1">
          <header className="mb-6 flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-white">{selectedCategory}</h1>
              <p className="text-base text-slate-400">
                Use as setas do controle remoto e OK para abrir o canal em tela cheia.
              </p>
            </div>
            <span className="rounded-lg border border-slate-700 bg-vito-surface px-3 py-1.5 text-sm text-sky-300">
              {channels.length} canais HTTPS
            </span>
          </header>

          <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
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
