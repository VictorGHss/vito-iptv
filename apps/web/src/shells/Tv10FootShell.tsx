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
      className={`vito-card flex flex-col justify-between p-5 text-left ${
        focused ? 'vito-card--tv-focused' : isActive ? 'vito-card--active' : ''
      }`}
    >
      <div>
        <span className={`vito-kicker ${focused || isActive ? 'vito-kicker--accent' : ''}`}>
          {isActive ? 'NO AR' : channel.quality}
        </span>
        <div className="mt-3 font-heading text-xl font-bold leading-snug text-white">
          {channel.title}
        </div>
      </div>
      <div className="mt-4 font-mono text-sm text-vito-cyan">
        {channel.category} // {channel.region}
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
      className={`vito-nav-item mb-2.5 px-4 py-3 text-base ${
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

/**
 * Shell 10-Foot UI com estética Persona para Android TV, Google TV e TV Boxes:
 * overscan 5%, foco D-pad de alto contraste com Norigin Spatial Navigation,
 * suporte simultâneo a air-mouse e sem backdrop-filter pesado.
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
      <div
        ref={rootRef}
        className="vito-tv-overscan relative z-10 flex min-h-screen text-vito-ice"
      >
        <aside className="vito-surface-block mr-8 w-64 shrink-0 p-5">
          <div className="mb-6 border-b border-vito-cyan/20 pb-4">
            <div className="vito-brand text-2xl">
              <span className="vito-brand__badge">VITO</span>
              <span className="vito-brand__suffix">IPTV</span>
            </div>
            <div className="mt-3">
              <span className="vito-kicker vito-kicker--accent">10-FOOT • TV</span>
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
            <div className="mt-5 border-t border-vito-cyan/20 pt-4">
              <TvNavButton
                label="Laboratório Técnico"
                focusKey="tv-open-lab"
                active={false}
                onSelect={onOpenLab}
              />
            </div>
          </nav>
        </aside>

        <main className="relative flex-1 overflow-hidden">
          <div className="vito-watermark" aria-hidden="true">
            {selectedCategory}
          </div>

          <header className="vito-section-header relative z-10 mb-7 flex items-end justify-between">
            <div>
              <span className="vito-kicker mb-2">D-PAD • CONTROLE REMOTO</span>
              <h1 className="vito-display-title text-4xl text-vito-ice">{selectedCategory}</h1>
              <p className="mt-2 font-mono text-sm text-slate-300">
                Use as setas e OK para abrir o canal em tela cheia (Media3 nativo no Android).
              </p>
            </div>
            <span className="vito-kicker">{channels.length} CANAIS HTTPS</span>
          </header>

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
