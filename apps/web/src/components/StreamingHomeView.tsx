import React, { useState } from 'react';
import type {
  CatalogItem,
  CatalogRegionScope,
  ContinueWatchingItem,
} from '../../../../packages/core/src/index.js';
import { isImageBlocked, recordImageFailure } from '../utils/imageFallbackCache.js';
import {
  formatDurationMs,
  getChannelFavoriteKey,
  getKindLabel,
  getRegionScopeLabel,
  type AppSection,
} from '../utils/streaming.js';
import { CompactMediaCard } from './CompactMediaCard.js';
import { ChevronRightIcon, CloseIcon, GlobeIcon, PlayIcon } from './SectionIcons.js';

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
  readonly regionScope?: CatalogRegionScope;
  readonly onChangeRegionScope?: (scope: CatalogRegionScope) => void;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onOpenDetails: (item: CatalogItem) => void;
  readonly onResumeHistory: (entry: ContinueWatchingItem) => void;
  readonly onRemoveHistory: (id: string) => void;
  readonly onToggleFavorite: (favKey: string) => void;
  readonly onNavigateSection: (section: AppSection) => void;
}

interface ContentRailProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly items: readonly CatalogItem[];
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly mobile: boolean;
  readonly posterRail?: boolean;
  readonly seeAllSection?: AppSection;
  readonly onPlayItem: (item: CatalogItem) => void;
  readonly onOpenDetails: (item: CatalogItem) => void;
  readonly onToggleFavorite: (favKey: string) => void;
  readonly onNavigateSection: (section: AppSection) => void;
}

const ContentRail: React.FC<ContentRailProps> = ({
  title,
  subtitle,
  items,
  activeItemId,
  activeChannelId,
  favorites,
  mobile,
  posterRail = false,
  seeAllSection,
  onPlayItem,
  onOpenDetails,
  onToggleFavorite,
  onNavigateSection,
}) => {
  if (items.length === 0) return null;

  return (
    <section className="mb-8 min-w-0">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-lg font-semibold tracking-tight text-white sm:text-xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[#8ea7c7]">{subtitle}</p>
          )}
        </div>
        {seeAllSection && (
          <button
            type="button"
            onClick={() => onNavigateSection(seeAllSection)}
            className="vito-focus-ring inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#38bdf8] transition-colors hover:bg-[#122340] hover:text-white"
          >
            <span>Ver todos</span>
            <ChevronRightIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="vito-rail flex gap-3 overflow-x-auto pb-2.5 sm:gap-3.5">
        {items.map((item) => {
          const isActive =
            item.id === activeItemId ||
            (activeChannelId !== null && item.channel?.channelId === activeChannelId);
          return (
            <div
              key={item.id}
              className={`vito-rail-item shrink-0 ${
                posterRail
                  ? mobile
                    ? 'w-[144px]'
                    : 'w-[168px] lg:w-[186px]'
                  : mobile
                    ? 'w-[210px]'
                    : 'w-[244px] lg:w-[260px]'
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
  regionScope,
  onChangeRegionScope,
  onPlayItem,
  onOpenDetails,
  onResumeHistory,
  onRemoveHistory,
  onToggleFavorite,
  onNavigateSection,
}) => {
  const [, setHeroLogoFailureTick] = useState(0);

  const heroLogo = heroItem?.logoUrl ?? null;
  const showHeroLogo = Boolean(heroLogo) && !isImageBlocked(heroLogo);

  return (
    <div className="min-w-0">
      {/* Hero limpo estilo streaming moderno */}
      <section className="vito-hero relative mb-7 overflow-hidden p-4 sm:p-7 lg:p-8">
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#122340] px-2.5 py-1 text-xs font-semibold text-[#e6f3ff] ring-1 ring-[rgba(56,189,248,0.28)]">
                {heroItem?.isPlayableInApp && heroItem.kind === 'live' && (
                  <span className="vito-live-dot" aria-hidden="true" />
                )}
                <span>
                  {heroItem
                    ? heroItem.kind === 'live'
                      ? 'Destaque ao vivo'
                      : `Destaque • ${getKindLabel(heroItem.kind)}`
                    : 'Vito IPTV'}
                </span>
              </span>

              {regionScope && onChangeRegionScope && (
                <button
                  type="button"
                  onClick={() => {
                    const order: CatalogRegionScope[] = ['br_pt', 'international', 'all'];
                    const next = order[(order.indexOf(regionScope) + 1) % order.length];
                    onChangeRegionScope(next);
                  }}
                  className="vito-focus-ring inline-flex items-center gap-1.5 rounded-full border border-[rgba(148,184,232,0.18)] bg-[#081324] px-2.5 py-1 text-xs font-medium text-[#b9cde6] hover:text-white"
                >
                  <GlobeIcon className="h-3.5 w-3.5 text-[#38bdf8]" />
                  <span>{getRegionScopeLabel(regionScope)}</span>
                </button>
              )}
            </div>

            <h1 className="vito-display-title mt-3 text-3xl text-white sm:text-4xl lg:text-5xl">
              {heroItem ? heroItem.title : 'Vito IPTV'}
            </h1>

            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#b9cde6] sm:text-base">
              {heroItem
                ? `${heroItem.category}${heroItem.country ? ` • ${heroItem.country}` : ''} — transmissão HTTPS pronta para assistir no app, junto com filmes, séries, anime e listas particulares.`
                : 'Canais ao vivo autorizados em HTTPS, playlists particulares M3U e catálogo sob demanda em um só lugar.'}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-1.5 sm:gap-2.5">
              {heroItem && (
                <button
                  type="button"
                  onClick={() => onPlayItem(heroItem)}
                  className="vito-focus-ring vito-btn-primary min-h-[42px] whitespace-nowrap px-3.5 text-[13px] sm:min-h-[44px] sm:px-5 sm:text-sm"
                >
                  <PlayIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Assistir agora</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateSection('live')}
                className="vito-focus-ring vito-btn-secondary min-h-[42px] whitespace-nowrap px-3 text-[13px] sm:min-h-[44px] sm:px-4 sm:text-sm"
              >
                <span>TV ao vivo</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('addons')}
                className="vito-focus-ring whitespace-nowrap rounded-xl px-2 py-2 text-[13px] font-medium text-[#38bdf8] transition-colors hover:bg-[#122340] hover:text-white sm:px-3 sm:text-sm"
              >
                Addons
              </button>
            </div>

            {/* Resumo sutil e honesto sem poluir com cards administrativos */}
            <p className="mt-4 text-xs text-[#8ea7c7]">
              {metrics.playableCount.toLocaleString('pt-BR')} reproduzíveis no app
              {' • '}
              {metrics.totalCatalogCount.toLocaleString('pt-BR')} catalogados
              {metrics.epgCount > 0
                ? ` • ${metrics.epgCount.toLocaleString('pt-BR')} com EPG`
                : ''}
            </p>
          </div>

          {showHeroLogo && heroLogo && (
            <div className="hidden shrink-0 sm:flex">
              <div className="vito-logo-plate h-28 w-44 !rounded-2xl !p-4 lg:h-32 lg:w-52">
                <img
                  src={heroLogo}
                  alt={heroItem?.title ?? ''}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    recordImageFailure(heroLogo);
                    setHeroLogoFailureTick((tick) => tick + 1);
                  }}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Continuar Assistindo */}
      {continueWatching.length > 0 && (
        <section className="mb-8 min-w-0">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 className="font-heading text-lg font-semibold tracking-tight text-white sm:text-xl">
              Continuar assistindo
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('history')}
              className="vito-focus-ring inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#38bdf8] transition-colors hover:bg-[#122340] hover:text-white"
            >
              <span>Histórico</span>
              <ChevronRightIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="vito-rail flex gap-3 overflow-x-auto pb-2.5 sm:gap-3.5">
            {continueWatching.map((entry) => (
              <article
                key={entry.id}
                className={`vito-rail-item vito-card flex shrink-0 flex-col p-3.5 ${
                  mobile ? 'w-[228px]' : 'w-[264px]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#122340] px-2 py-0.5 text-[10px] font-semibold text-[#cfe3fc]">
                    {entry.isLive && <span className="vito-live-dot" aria-hidden="true" />}
                    <span>
                      {entry.isLive
                        ? 'Ao vivo'
                        : `${getKindLabel(entry.kind)} • ${entry.progressPercent}%`}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${entry.title} de Continuar assistindo`}
                    onClick={() => onRemoveHistory(entry.id)}
                    className="vito-focus-ring rounded-lg p-1 text-[#7c95b8] transition-colors hover:bg-[#122340] hover:text-white"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>

                <h3 className="mt-2.5 line-clamp-1 font-heading text-sm font-semibold text-white">
                  {entry.seriesTitle ? entry.seriesTitle : entry.title}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-xs text-[#8ea7c7]">
                  {entry.episodeLabel
                    ? `${entry.episodeLabel} • ${entry.title}`
                    : entry.isLive
                      ? 'Canal recente'
                      : `${formatDurationMs(entry.positionMs)}${
                          entry.durationMs ? ` / ${formatDurationMs(entry.durationMs)}` : ''
                        }`}
                </p>

                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[rgba(148,184,232,0.18)]">
                  <div
                    className="h-full rounded-full bg-[#ff2e54]"
                    style={{ width: `${entry.isLive ? 100 : entry.progressPercent}%` }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onResumeHistory(entry)}
                  className="vito-focus-ring vito-btn-primary mt-3 min-h-[38px] w-full text-xs"
                >
                  <PlayIcon className="h-3 w-3" />
                  <span>{entry.isLive ? 'Sintonizar' : 'Retomar'}</span>
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Trilhos horizontais */}
      <ContentRail
        title="TV ao vivo Brasil"
        subtitle="Canais abertos, públicos e regionais com sinal HTTPS"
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
        items={moviesRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        posterRail
        seeAllSection="movies"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Séries"
        items={seriesRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        posterRail
        seeAllSection="series"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Anime"
        items={animeRail}
        activeItemId={activeItemId}
        activeChannelId={activeChannelId}
        favorites={favorites}
        mobile={mobile}
        posterRail
        seeAllSection="anime"
        onPlayItem={onPlayItem}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onNavigateSection={onNavigateSection}
      />

      <ContentRail
        title="Esportes & FAST"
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
          title="Catálogos de addons"
          items={addonRail}
          activeItemId={activeItemId}
          activeChannelId={activeChannelId}
          favorites={favorites}
          mobile={mobile}
          posterRail
          seeAllSection="addons"
          onPlayItem={onPlayItem}
          onOpenDetails={onOpenDetails}
          onToggleFavorite={onToggleFavorite}
          onNavigateSection={onNavigateSection}
        />
      ) : (
        <section className="vito-surface-block mb-6 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="max-w-xl">
            <h2 className="font-heading text-lg font-semibold text-white">
              Amplie com addons de filmes, séries e anime
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#9cb4d4]">
              Conecte fontes compatíveis via HTTPS (protocolo Stremio) ou ative o catálogo de
              demonstração na área de Addons.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('addons')}
            className="vito-focus-ring vito-btn-secondary min-h-[42px] shrink-0 px-4 text-xs sm:text-sm"
          >
            <span>Gerenciar addons</span>
          </button>
        </section>
      )}
    </div>
  );
};
