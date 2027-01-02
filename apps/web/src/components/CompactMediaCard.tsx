import React, { useState } from 'react';
import type { CatalogItem } from '../../../../packages/core/src/index.js';
import { isImageBlocked, recordImageFailure } from '../utils/imageFallbackCache.js';
import {
  buildTitleInitials,
  getChannelFavoriteKey,
  getItemBadge,
  getItemPrimaryCta,
} from '../utils/streaming.js';
import { ExternalLinkIcon, InfoIcon, PlayIcon, StarIcon } from './SectionIcons.js';

interface CompactMediaCardProps {
  readonly item: CatalogItem;
  readonly isActive: boolean;
  readonly isFavorite: boolean;
  readonly compact?: boolean;
  readonly progressPercent?: number | null;
  readonly episodeLabel?: string | null;
  readonly onPlay: (item: CatalogItem) => void;
  readonly onOpenDetails?: (item: CatalogItem) => void;
  readonly onToggleFavorite: (favKey: string) => void;
}

const POSTER_GRADIENTS: readonly string[] = [
  'linear-gradient(160deg, #102447 0%, #091529 55%, #050c18 100%)',
  'linear-gradient(160deg, #0d2a52 0%, #09172e 58%, #050c18 100%)',
  'linear-gradient(160deg, #12213d 0%, #0a1426 55%, #050c18 100%)',
  'linear-gradient(160deg, #0b243f 0%, #091426 56%, #050c18 100%)',
];

function pickCardGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return POSTER_GRADIENTS[hash % POSTER_GRADIENTS.length];
}

export const CompactMediaCard: React.FC<CompactMediaCardProps> = ({
  item,
  isActive,
  isFavorite,
  compact = false,
  progressPercent = null,
  episodeLabel = null,
  onPlay,
  onOpenDetails,
  onToggleFavorite,
}) => {
  const [, setImageFailureTick] = useState(0);

  const isVodKind = item.kind === 'movie' || item.kind === 'series' || item.kind === 'anime';
  const posterUrl = item.posterUrl ?? null;
  const logoUrl = item.logoUrl ?? (!isVodKind ? item.imageUrl ?? null : null);
  const hasPoster = Boolean(posterUrl) && !isImageBlocked(posterUrl);
  const hasLogo = Boolean(logoUrl) && !hasPoster && !isImageBlocked(logoUrl);

  const handleImageError = (failedUrl: string | null) => {
    recordImageFailure(failedUrl);
    setImageFailureTick((tick) => tick + 1);
  };

  const badge = getItemBadge(item);
  const cta = getItemPrimaryCta(item, isActive);
  const favKey = getChannelFavoriteKey(item);
  const initials = buildTitleInitials(item.title);
  const isLiveBadge =
    (isActive && item.isPlayableInApp && item.kind === 'live') ||
    (badge.tone === 'live' && item.kind === 'live');
  const badgeText = isActive && item.isPlayableInApp ? 'No ar' : badge.label;

  const subtitleText =
    episodeLabel ??
    item.subtitle ??
    `${item.category}${item.country ? ` • ${item.country}` : ''}`;

  const showDetailsButton =
    Boolean(onOpenDetails) && item.providerKind !== 'addon' && isVodKind;

  return (
    <article
      className={`vito-card group flex h-full min-w-0 flex-col overflow-hidden ${
        isActive ? 'vito-card--active' : ''
      }`}
    >
      {/* Área visual: 2:3 vertical para VOD (filmes/séries/anime) e 16:10 para canais ao vivo */}
      <div
        className={`relative w-full shrink-0 overflow-hidden bg-[#081324] ${
          isVodKind ? 'aspect-[2/3]' : 'aspect-[16/10]'
        }`}
        style={{ background: pickCardGradient(item.id) }}
      >
        <button
          type="button"
          onClick={() => onPlay(item)}
          aria-label={`${cta}: ${item.title}`}
          className="vito-focus-ring flex h-full w-full items-center justify-center overflow-hidden p-0 text-left"
        >
          {hasPoster ? (
            <>
              <img
                src={posterUrl!}
                alt={item.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => handleImageError(posterUrl)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#050c18]/95 via-[#050c18]/35 to-transparent"
              />
            </>
          ) : hasLogo ? (
            <div className="flex h-full w-full items-center justify-center p-4">
              <div
                className={`vito-logo-plate ${
                  isVodKind ? 'h-[36%] w-[78%]' : 'h-[72%] w-[82%]'
                }`}
              >
                <img
                  src={logoUrl!}
                  alt={item.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => handleImageError(logoUrl)}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-3 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[rgba(148,184,232,0.2)] bg-[#0e203d] shadow-inner">
                <span className="vito-card-initials !text-lg">{initials}</span>
              </div>
              <span className="mt-2 max-w-full truncate text-[11px] font-medium text-[#9cb4d4]">
                {item.category}
              </span>
            </div>
          )}
        </button>

        {/* Único badge limpo */}
        <div className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-3.25rem)]">
          <span
            className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold leading-snug ${
              isLiveBadge
                ? 'bg-[#050c18]/90 text-white ring-1 ring-[rgba(255,46,84,0.45)]'
                : badge.tone === 'verified'
                  ? 'bg-[#050c18]/90 text-[#6ee7b7] ring-1 ring-[rgba(52,211,153,0.4)]'
                  : 'bg-[#050c18]/85 text-[#cfe3fc] ring-1 ring-[rgba(148,184,232,0.22)]'
            }`}
          >
            {isLiveBadge && <span className="vito-live-dot" aria-hidden="true" />}
            {badge.tone === 'verified' && !isLiveBadge && (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400"
                aria-hidden="true"
              />
            )}
            <span className="truncate">{badgeText}</span>
          </span>
        </div>

        {/* Favorito */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(favKey);
          }}
          aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
          aria-pressed={isFavorite}
          className={`vito-focus-ring absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
            isFavorite
              ? 'border-[#38bdf8]/60 bg-[#0e7cff] text-white'
              : 'border-[rgba(148,184,232,0.22)] bg-[#050c18]/85 text-[#c7d7eb] hover:text-white'
          }`}
        >
          <StarIcon className="h-3.5 w-3.5" filled={isFavorite} />
        </button>

        {/* Barra de progresso fina (crimson reservado) */}
        {typeof progressPercent === 'number' && progressPercent > 0 && progressPercent < 100 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-[rgba(5,12,24,0.8)]">
            <div
              className="h-full bg-[#ff2e54]"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>
        )}
      </div>

      {/* Corpo limpo do card (sem rodapé de detalhes técnicos) */}
      <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'p-2.5' : 'p-3'}`}>
        <h3
          className={`line-clamp-2 font-heading font-semibold leading-snug text-[#f1f6fd] ${
            compact ? 'text-[13px]' : 'text-sm'
          }`}
          title={item.title}
        >
          {item.title}
        </h3>

        <p className="mt-1 truncate text-xs text-[#8ea7c7]" title={subtitleText}>
          {subtitleText}
        </p>

        <div className="mt-auto flex items-center gap-1.5 pt-2.5">
          <button
            type="button"
            onClick={() => onPlay(item)}
            className={`vito-focus-ring min-h-[36px] flex-1 truncate px-2.5 py-1.5 text-xs ${
              item.isPlayableInApp ? 'vito-btn-primary' : 'vito-btn-secondary'
            }`}
          >
            {item.isPlayableInApp ? (
              <PlayIcon className="h-3 w-3 shrink-0" />
            ) : (
              <ExternalLinkIcon className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">{cta}</span>
          </button>

          {showDetailsButton && (
            <button
              type="button"
              onClick={() => onOpenDetails!(item)}
              aria-label={`Ver detalhes de ${item.title}`}
              className="vito-focus-ring vito-btn-secondary min-h-[36px] min-w-[36px] shrink-0 px-2 text-xs"
            >
              <InfoIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
