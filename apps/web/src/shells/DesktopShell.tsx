import React from 'react';
import { isPlayableInApp, type CatalogChannel } from '../../../../packages/core/src/index.js';
import type { AccessFilter, WorkspaceTab } from '../App.js';

interface DesktopShellProps {
  readonly workspaceTab: WorkspaceTab;
  readonly privatePlaylistsCount: number;
  readonly favoritesCount: number;
  readonly channels: readonly CatalogChannel[];
  readonly categories: readonly string[];
  readonly countries: readonly string[];
  readonly languages: readonly string[];
  readonly selectedCategory: string;
  readonly selectedCountry: string;
  readonly selectedLanguage: string;
  readonly accessFilter: AccessFilter;
  readonly searchQuery: string;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly playlistPanel: React.ReactNode;
  readonly videoStage: React.ReactNode;
  readonly onSelectWorkspaceTab: (tab: WorkspaceTab) => void;
  readonly onSelectCategory: (cat: string) => void;
  readonly onSelectCountry: (country: string) => void;
  readonly onSelectLanguage: (lang: string) => void;
  readonly onSelectAccessFilter: (filter: AccessFilter) => void;
  readonly onSearchChange: (q: string) => void;
  readonly onPlayChannel: (ch: CatalogChannel) => void;
  readonly onToggleFavorite: (channelId: string) => void;
  readonly onSwitchToTv: () => void;
}

const ACCESS_LABELS: Record<CatalogChannel['accessStatus'], { tag: string; cta: string; accent: boolean }> = {
  approved_direct: { tag: 'APROVADO • HLS', cta: 'Assistir Agora', accent: true },
  approved_embed: { tag: 'EMBED OFICIAL', cta: 'Player Oficial', accent: true },
  user_playlist: { tag: 'LISTA PARTICULAR', cta: 'Reproduzir', accent: true },
  official_link: { tag: 'SITE OFICIAL', cta: 'Ver Site Oficial', accent: false },
  subscription_required: { tag: 'ASSINATURA', cta: 'Serviço Oficial', accent: false },
  pending_review: { tag: 'EM REVISÃO', cta: 'Ver Portal', accent: false },
  unavailable: { tag: 'INDISPONÍVEL', cta: 'Ver Status', accent: false },
};

const FILTER_TABS: readonly { id: AccessFilter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'playable', label: 'Reproduzíveis no App' },
  { id: 'official_link', label: 'Site Oficial' },
  { id: 'subscription_required', label: 'Assinatura (Oficial)' },
  { id: 'pending_or_unavailable', label: 'Revisão / Indisp.' },
];

export const DesktopShell: React.FC<DesktopShellProps> = ({
  workspaceTab,
  privatePlaylistsCount,
  favoritesCount,
  channels,
  categories,
  countries,
  languages,
  selectedCategory,
  selectedCountry,
  selectedLanguage,
  accessFilter,
  searchQuery,
  activeChannelId,
  favorites,
  playlistPanel,
  videoStage,
  onSelectWorkspaceTab,
  onSelectCategory,
  onSelectCountry,
  onSelectLanguage,
  onSelectAccessFilter,
  onSearchChange,
  onPlayChannel,
  onToggleFavorite,
  onSwitchToTv,
}) => {
  const headerTitle =
    workspaceTab === 'playlists'
      ? 'Minhas Listas'
      : workspaceTab === 'favorites'
        ? 'Favoritos'
        : selectedCategory;

  return (
    <div className="relative z-10 flex min-h-screen text-vito-ice">
      <aside className="w-64 shrink-0 border-r-2 border-vito-electric/40 bg-vito-surface/95 p-5">
        <div className="mb-6">
          <div className="vito-brand text-2xl">
            <span className="vito-brand__badge">VITO</span>
            <span className="vito-brand__suffix">IPTV</span>
          </div>
          <div className="mt-3">
            <span className="vito-kicker">HTTPS • PLAYER R04</span>
          </div>
        </div>

        <div className="mb-5 space-y-2 border-b border-vito-cyan/20 pb-5" aria-label="Origem dos canais">
          <button
            type="button"
            onClick={() => onSelectWorkspaceTab('catalog')}
            className={`vito-focus-ring vito-nav-item px-3.5 py-2 text-xs ${
              workspaceTab === 'catalog'
                ? 'vito-nav-item--active'
                : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
            }`}
          >
            <span>Catálogo Integrado</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectWorkspaceTab('playlists')}
            className={`vito-focus-ring vito-nav-item px-3.5 py-2 text-xs ${
              workspaceTab === 'playlists'
                ? 'vito-nav-item--active'
                : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
            }`}
          >
            <span>Minhas Listas ({privatePlaylistsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectWorkspaceTab('favorites')}
            className={`vito-focus-ring vito-nav-item px-3.5 py-2 text-xs ${
              workspaceTab === 'favorites'
                ? 'vito-nav-item--active'
                : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
            }`}
          >
            <span>Favoritos ({favoritesCount})</span>
          </button>
        </div>

        <nav className="space-y-1.5" aria-label="Categorias">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`vito-focus-ring vito-nav-item px-3.5 py-2 text-xs ${
                  active
                    ? 'vito-nav-item--active'
                    : 'text-slate-300 hover:bg-vito-elevated hover:text-white'
                }`}
              >
                <span>{cat}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-6 space-y-3 border-t border-vito-cyan/20 pt-5">
          <button
            type="button"
            onClick={onSwitchToTv}
            className="vito-focus-ring vito-btn-secondary w-full px-3 py-2.5 text-xs"
          >
            <span>Modo TV (10-Foot)</span>
          </button>
        </div>
      </aside>

      <main className="relative flex-1 overflow-hidden p-6 lg:p-8">
        <div className="vito-watermark" aria-hidden="true">
          {headerTitle}
        </div>

        <header className="vito-section-header relative z-10 mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="vito-kicker mb-2">{channels.length} CANAIS EXIBIDOS</span>
            <h1 className="vito-display-title text-4xl text-vito-ice">{headerTitle}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por país"
              value={selectedCountry}
              onChange={(e) => onSelectCountry(e.target.value)}
              className="vito-focus-ring border border-vito-cyan/40 bg-vito-surface px-2.5 py-2 font-mono text-xs text-white"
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
              className="vito-focus-ring border border-vito-cyan/40 bg-vito-surface px-2.5 py-2 font-mono text-xs text-white"
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  Idioma: {l.toUpperCase()}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar canal, rede ou região..."
              className="vito-focus-ring w-64 border border-vito-cyan/40 bg-vito-surface px-3.5 py-2 font-mono text-xs text-white placeholder-slate-400"
            />
          </div>
        </header>

        {workspaceTab === 'catalog' && (
          <div className="relative z-10 mb-6 flex flex-wrap items-center">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectAccessFilter(tab.id)}
                className={`vito-focus-ring mb-2 mr-2 px-3 py-1.5 font-mono text-xs font-bold uppercase ${
                  accessFilter === tab.id
                    ? 'bg-vito-cyan text-vito-canvas'
                    : 'border border-vito-cyan/30 bg-vito-surface text-slate-200 hover:border-vito-cyan'
                }`}
                style={{ transform: 'skewX(-8deg)' }}
              >
                <span style={{ display: 'inline-block', transform: 'skewX(8deg)' }}>{tab.label}</span>
              </button>
            ))}
          </div>
        )}

        {workspaceTab === 'playlists' && <div className="relative z-10">{playlistPanel}</div>}

        <div className="relative z-10">{videoStage}</div>

        {channels.length === 0 ? (
          <div className="vito-surface-block relative z-10 p-6 font-mono text-xs text-slate-300">
            {workspaceTab === 'playlists'
              ? 'Nenhuma playlist particular importada ainda. Use o painel acima para importar um arquivo .m3u/.m3u8, colar texto ou carregar o exemplo HTTPS.'
              : 'Nenhum canal corresponde aos filtros selecionados.'}
          </div>
        ) : (
          <div className="relative z-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {channels.map((ch, idx) => {
              const isFav = favorites.has(ch.channelId);
              const isActive = ch.channelId === activeChannelId;
              const meta = ACCESS_LABELS[ch.accessStatus];
              const playable = isPlayableInApp(ch);

              return (
                <div
                  key={ch.channelId}
                  style={{ animationDelay: `${Math.min(idx * 25, 200)}ms` }}
                  className={`vito-animate-in vito-card p-4 ${isActive ? 'vito-card--active' : ''}`}
                >
                  <div className="flex items-start justify-between">
                    <span className={`vito-kicker ${meta.accent || isActive ? 'vito-kicker--accent' : ''}`}>
                      {isActive && playable ? 'NO AR' : meta.tag}
                    </span>
                    <button
                      type="button"
                      aria-label={isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                      onClick={() => onToggleFavorite(ch.channelId)}
                      className="font-mono text-xs font-bold uppercase text-vito-cyan hover:text-white"
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                  </div>

                  <h3 className="mt-3 font-heading text-lg font-bold leading-snug text-white">
                    {ch.title}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-slate-300">
                    {ch.modality.toUpperCase()} // {ch.region}
                  </p>
                  <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-400">
                    <span>{ch.network ?? ch.languages.join('/').toUpperCase()}</span>
                    {ch.epg?.available ? (
                      <span className="text-vito-cyan">EPG ({ch.epg.guidesCount})</span>
                    ) : (
                      <span>{ch.languages.join('/').toUpperCase()}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onPlayChannel(ch)}
                    className={`vito-focus-ring mt-4 w-full px-3 py-2 text-xs ${
                      playable ? 'vito-btn-primary' : 'vito-btn-secondary'
                    }`}
                  >
                    <span>{isActive && playable ? 'Reproduzindo' : meta.cta}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
