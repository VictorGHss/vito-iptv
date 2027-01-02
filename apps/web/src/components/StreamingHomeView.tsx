import React from 'react';
import type {
  CatalogItem,
  ContinueWatchingItem,
} from '../../../../packages/core/src/index.js';
import {
  formatDurationMs,
  getChannelFavoriteKey,
  getKindLabel,
  type AppSection,
} from '../utils/streaming.js';
import { CompactMediaCard } from './CompactMediaCard.js';

export interface HomeMetrics {
  readonly playableCount: number;
  readonly totalCatalogCount: number;
  readonly epgCount: number;
  readonly activeAddonsCount: number;
}

interface StreamingHomeViewProps {
  readonly heroItem: CatalogItem | null;
  readonly metrics: HomeMetrics;
  readonly continueWatching: readonly ContinueWatchingItem[];
  readonly liveBrazilRail: readonly CatalogItem[];
  readonly moviesRail: readonly CatalogItem[];
  readonly seriesRail: readonly CatalogItem[];
  readonly animeRail: readonly CatalogItem[];
  readonly sportsFastRail: readonly CatalogItem[];
  readonly docsMusicRail: readonly CatalogItem[];
  readonly addonRail: readonly CatalogItem[];
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly mobile?: boolean;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onOpenDetails: (item: CatalogItem) => void;
  readonly onResumeHistory: (entry: ContinueWatchingItem) => void;
  readonly onRemoveHistory: (id: string) => void;
  readonly onToggleFavorite: (favKey: string) => void;
  readonly onNavigateSection: (section: AppSection) => void;
}

interface ContentRailProps {
  readonly title: string;
  readonly kicker: string;
  readonly items: readonly CatalogItem[];
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly mobile: boolean;
  readonly seeAllSection?: AppSection;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onOpenDetails: (item: CatalogItem) => void;
  readonly onToggleFavorite: (favKey: string) => void;
  readonly onNavigateSection: (section: AppSection) => void;
}

const ContentRail: React.FC<ContentRailProps> = ({
  title,
  kicker,
  items,
  activeItemId,
  activeChannelId,
  favorites,
  mobile,
  seeAllSection,
  onPlayItem,
  onOpenDetails,
  onToggleFavorite,
  onNavigateSection,
}) => {
  if (items.length === 0) return null;

  return (
    <section className="mb-7 min-w-0">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-vito-cyan/20 pb-2">
        <div>
          <span className="vito-kicker !text-[10px]">{kicker}</span>
          <h2 className="mt-1.5 font-display text-2xl uppercase tracking-wide text-vito-ice sm:text-3xl">
            {title}
          </h2>
        </div>
        {seeAllSection && (
          <button
            type="button"
            onClick={() => onNavigateSection(seeAllSection)}
            className="vito-focus-ring font-mono text-xs font-bold uppercase text-vito-cyan hover:text-white"
          >
            Ver todos →
          </button>
        )}
      </div>

      <div className="vito-rail flex gap-3 overflow-x-auto pb-3">
        {items.map((item) => {
          const isActive =
            item.id === activeItemId ||
            (activeChannelId !== null && item.channel?.channelId === activeChannelId);
          return (
            <div
              key={item.id}
              className={`vito-rail-item shrink-0 ${
                mobile ? 'w-[215px]' : 'w-[250px] lg:w-[270px]'
              }`}
            >
              <CompactMediaCard
                item={item}
                compact={mobile}
                isActive={isActive}
                isFavorite={favorites.has(getChannelFavoriteKey(item)) || favorites.has(item.id)}
                onPlay={onPlayItem}
                onOpenDetails={onOpenDetails}
                onToggleFavorite={onToggleFavorite}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const StreamingHomeView: React.FC<StreamingHomeViewProps> = ({
  heroItem,
  metrics,
  continueWatching,
  liveBrazilRail,
  moviesRail,
  seriesRail,
  animeRail,
  sportsFastRail,
  docsMusicRail,
  addonRail,
  activeItemId,
  activeChannelId,
  favorites,
  mobile = false,
  onPlayItem,
  onOpenDetails,
  onResumeHistory,
  onRemoveHistory,
  onToggleFavorite,
  onNavigateSection,
}) => {
  return (
    <div className="min-w-0">
      {/* Diagonal Persona Hero Spotlight */}
      <section className="vito-hero relative mb-6 overflow-hidden border border-vito-cyan/35 p-5 sm:p-7">
        <div className="vito-hero__halftone" aria-hidden="true" />
        <div className="vito-hero__slash" aria-hidden="true" />

        <div className="relative z-10 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="vito-kicker vito-kicker--accent">
              {heroItem ? 'DESTAQUE REPRODUZÍVEL' : 'VITO STREAMING'}
            </span>
            {heroItem?.channel?.epg?.available && (
              <span className="border border-vito-cyan/40 bg-vito-canvas/85 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-vito-cyan">
                EPG ATIVO ({heroItem.channel.epg.guidesCount})
              </span>
            )}
          </div>

          <h1 className="vito-display-title mt-3 text-4xl text-white sm:text-5xl lg:text-6xl">
            {heroItem ? heroItem.title : 'Vito IPTV'}
          </h1>

          <p className="mt-3 max-w-xl font-sans text-sm leading-relaxed text-slate-200 sm:text-base">
            {heroItem
              ? `${heroItem.category}${heroItem.country ? ` • ${heroItem.country}` : ''} — transmissão HTTPS autorizada pronta para reprodução imediata no app, além de catálogo de filmes, séries, anime e addons compatíveis.`
              : 'Assista canais ao vivo autorizados em HTTPS, importe playlists particulares M3U e conecte addons compatíveis com o protocolo Stremio.'}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {heroItem && (
              <button
                type="button"
                onClick={() => onPlayItem(heroItem)}
                className="vito-focus-ring vito-btn-primary min-h-[44px] px-5 py-2.5 text-xs sm:text-sm"
              >
                <span>▶ Assistir Agora</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateSection('addons')}
              className="vito-focus-ring vito-btn-secondary min-h-[44px] px-5 py-2.5 text-xs sm:text-sm"
            >
              <span>Explorar Addons</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('live')}
              className="vito-focus-ring font-mono text-xs font-bold uppercase text-vito-cyan underline-offset-4 hover:text-white hover:underline"
            >
              Ver TV ao Vivo →
            </button>
          </div>
        </div>
      </section>

      {/* Honest Metrics Strip */}
      <section
        aria-label="Métricas do catálogo"
        className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <div className="vito-stat-card p-3.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-vito-cyan">
            Reproduzíveis no App
          </span>
          <div className="mt-1 font-display text-3xl text-white">
            {metrics.playableCount.toLocaleString('pt-BR')}
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-slate-300">
            Streams HTTPS ativos / listas / addons
          </p>
        </div>

        <div className="vito-stat-card p-3.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
            Total Catalogado
          </span>
          <div className="mt-1 font-display text-3xl text-white">
            {metrics.totalCatalogCount.toLocaleString('pt-BR')}
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-slate-300">
            Metadados (inclui portais e assinaturas)
          </p>
        </div>

        <div className="vito-stat-card p-3.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-vito-cyan">
            EPG
          </span>
          <div className="mt-1 font-display text-3xl text-white">
            {metrics.epgCount.toLocaleString('pt-BR')}
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-slate-300">
            Canais com guia de programação
          </p>
        </div>

        <div className="vito-stat-card p-3.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-vito-accent">
            Addons
          </span>
          <div className="mt-1 font-display text-3xl text-white">{metrics.activeAddonsCount}</div>
          <p className="mt-0.5 font-mono text-[10px] text-slate-300">
            {metrics.activeAddonsCount > 0 ? 'Fontes ativas conectadas' : 'Pronto para conectar'}
          </p>
        </div>
      </section>

      {/* Continuar Assistindo Rail */}
      {continueWatching.length > 0 && (
        <section className="mb-7 min-w-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-vito-cyan/20 pb-2">
            <div>
              <span className="vito-kicker vito-kicker--accent !text-[10px]">RETOMAR AGORA</span>
              <h2 className="mt-1.5 font-display text-2xl uppercase tracking-wide text-vito-ice sm:text-3xl">
                Continuar Assistindo
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('history')}
              className="vito-focus-ring font-mono text-xs font-bold uppercase text-vito-cyan hover:text-white"
            >
              Ver histórico →
            </button>
          </div>

          <div className="vito-rail flex gap-3 overflow-x-auto pb-3">
            {continueWatching.map((entry) => (
              <article
                key={entry.id}
                className={`vito-rail-item vito-card flex shrink-0 flex-col p-3 ${
                  mobile ? 'w-[240px]' : 'w-[280px]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="vito-kicker !px-2 !py-0.5 !text-[10px]">
                    {entry.isLive ? 'AO VIVO' : `${getKindLabel(entry.kind)} • ${entry.progressPercent}%`}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${entry.title} de Continuar Assistindo`}
                    onClick={() => onRemoveHistory(entry.id)}
                    className="px-1 font-mono text-xs text-slate-400 hover:text-vito-accent"
                  >
                    ✕
                  </button>
                </div>

                <h3 className="mt-2 line-clamp-1 font-heading text-sm font-bold text-white">
                  {entry.seriesTitle ? `${entry.seriesTitle}` : entry.title}
                </h3>
                <p className="mt-0.5 line-clamp-1 font-mono text-[11px] text-slate-300">
                  {entry.episodeLabel
                    ? `${entry.episodeLabel} • ${entry.title}`
                    : entry.isLive
                      ? 'Retomar canal ao vivo'
                      : `${formatDurationMs(entry.positionMs)}${
                          entry.durationMs ? ` / ${formatDurationMs(entry.durationMs)}` : ''
                        }`}
                </p>

                <div className="mt-2.5 h-1.5 w-full overflow-hidden bg-vito-canvas">
                  <div
                    className="h-full bg-vito-accent"
                    style={{ width: `${entry.isLive ? 100 : entry.progressPercent}%` }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onResumeHistory(entry)}
                  className="vito-focus-ring vito-btn-primary mt-3 min-h-[38px] w-full text-xs"
                >
                  <span>{entry.isLive ? 'Sintonizar' : 'Retomar'}</span>
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Horizontal Persona Rails */}
      <ContentRail
        title="TV ao Vivo Brasil"
        kicker="SINAIS ABERTOS & PÚBLICOS"
        items={liveBrazilRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        seeAllSection="live"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Filmes"
        kicker="CANAIS & ADDONS"
        items={moviesRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        seeAllSection="movies"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Séries"
        kicker="TEMPORADAS & CANAIS"
        items={seriesRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        seeAllSection="series"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Anime"
        kicker="ANIMAÇÃO & ADDONS"
        items={animeRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        seeAllSection="anime"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Esportes & FAST"
        kicker="TRANSMISSÕES LINEARES"
        items={sportsFastRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        seeAllSection="live"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Documentários & Música"
        kicker="CULTURA & SOM"
        items={docsMusicRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        seeAllSection="live"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      {addonRail.length > 0 ? (
        <ContentRail
          title="Catálogos de Addons"
          kicker="PROTOCOLO STREMIO • HTTPS"
          items={addonRail}
          activeItemId={activeItemId}
          activeChannelId={activeChannelId}
          favorites={favorites}
          mobile={mobile}
          seeAllSection="addons"
          onPlayItem={onPlayItem}
          onOpenDetails={onOpenDetails}
          onToggleFavorite={onToggleFavorite}
          onNavigateSection={onNavigateSection}
        />
      ) : (
        <section className="vito-surface-block mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="max-w-xl">
            <span className="vito-kicker !text-[10px]">EXPANSÃO MODULAR</span>
            <h2 className="mt-2 font-heading text-xl font-bold text-white">
              Conecte Addons de Filmes, Séries e Anime
            </h2>
            <p className="mt-1 font-sans text-sm text-slate-300">
              Suporte estrutural ao protocolo HTTP JSON de addons (Stremio) com validação HTTPS,
              anti-SSRF e bloqueio de P2P. Ative o catálogo QA de exemplo ou instale seu addon
              autorizado.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('addons')}
            className="vito-focus-ring vito-btn-primary min-h-[42px] px-4 py-2 text-xs"
          >
            <span>Gerenciar Addons</span>
          </button>
        </section>
      )}
    </div>
  );
};
