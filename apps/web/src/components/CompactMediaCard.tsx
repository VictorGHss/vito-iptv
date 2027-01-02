import React, { useId, useState } from 'react';
import type { CatalogItem } from '../../../../packages/core/src/index.js';
import {
  buildTitleInitials,
  catalogChannelStatusLabels,
  getChannelFavoriteKey,
  getItemBadge,
  getItemPrimaryCta,
} from '../utils/streaming.js';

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

const ACCENT_HUES: readonly string[] = [
  'linear-gradient(135deg, #0b234a 0%, #102b57 52%, #0e7cff 100%)',
  'linear-gradient(135deg, #071934 0%, #123468 58%, #0a63cc 100%)',
  'linear-gradient(135deg, #0a1f3d 0%, #182b57 55%, #3f1c3a 100%)',
  'linear-gradient(135deg, #05162d 0%, #0d325e 52%, #0f6894 100%)',
];

function pickCardGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return ACCENT_HUES[hash % ACCENT_HUES.length];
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
  const [imgFailed, setImgFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();

  const mediaUrl = item.posterUrl ?? item.logoUrl ?? item.imageUrl ?? null;
  const isPoster = Boolean(item.posterUrl);
  const showImage = Boolean(mediaUrl) && !imgFailed;
  const badge = getItemBadge(item);
  const cta = getItemPrimaryCta(item, isActive);
  const favKey = getChannelFavoriteKey(item);
  const initials = buildTitleInitials(item.title);
  const ch = item.channel;
  const techLabels = ch ? catalogChannelStatusLabels(ch) : null;

  return (
    <article
      className={`vito-card flex h-full min-w-0 flex-col overflow-hidden ${isActive ? 'vito-card--active' : ''} ${
        compact ? 'p-2' : 'p-3'
      }`}
    >
      <div
        className={`relative w-full overflow-hidden border border-vito-cyan/20 bg-vito-canvas ${
          compact ? 'aspect-[16/10]' : 'aspect-video'
        }`}
      >
        {showImage ? (
          <img
            src={mediaUrl!}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`h-full w-full ${isPoster ? 'object-cover' : 'object-contain p-3'}`}
          />
        ) : (
          <div
            className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
            style={{ background: pickCardGradient(item.id) }}
            aria-hidden="true"
          >
            <div className="vito-card-halftone" />
            <span className="vito-card-initials">{initials}</span>
            <span className="relative z-10 mt-1 max-w-[90%] truncate px-2 font-mono text-[10px] uppercase tracking-widest text-vito-cyan/90">
              {item.category}
            </span>
          </div>
        )}

        <div className="absolute left-1.5 top-1.5 max-w-[calc(100%-3rem)]">
          <span
            className={`vito-kicker truncate !px-2 !py-0.5 !text-[10px] ${
              badge.accent || isActive ? 'vito-kicker--accent' : ''
            }`}
          >
            {isActive && item.isPlayableInApp ? 'NO AR' : badge.label}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onToggleFavorite(favKey)}
          aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
          aria-pressed={isFavorite}
          className={`vito-focus-ring absolute right-1 top-1 flex items-center justify-center bg-vito-canvas/90 font-mono text-sm font-bold text-vito-cyan transition-colors hover:text-white ${
            compact ? 'min-h-[36px] min-w-[36px]' : 'min-h-[36px] min-w-[36px]'
          }`}
          style={{ border: '1px solid rgba(60, 226, 255, 0.35)' }}
        >
          {isFavorite ? '★' : '☆'}
        </button>

        {typeof progressPercent === 'number' && progressPercent > 0 && progressPercent < 100 && (
          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-vito-canvas/90">
            <div
              className="h-full bg-vito-accent"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>
        )}
      </div>

      <div className="mt-2.5 flex min-w-0 flex-1 flex-col">
        <h3
          className={`font-heading font-bold leading-snug text-white ${
            compact ? 'line-clamp-2 text-sm' : 'line-clamp-2 text-base'
          }`}
          title={item.title}
        >
          {item.title}
        </h3>

        <p className="mt-1 truncate font-mono text-[11px] text-slate-300">
          {episodeLabel
            ? episodeLabel
            : item.subtitle ?? `${item.category}${item.country ? ` • ${item.country}` : ''}`}
        </p>

        <div className="mt-auto pt-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPlay(item)}
              className={`vito-focus-ring min-h-[38px] flex-1 px-2.5 py-1.5 text-[11px] sm:text-xs ${
                item.isPlayableInApp ? 'vito-btn-primary' : 'vito-btn-secondary'
              }`}
            >
              <span className="truncate">{cta}</span>
            </button>

            {onOpenDetails && item.providerKind !== 'addon' && item.kind !== 'live' && (
              <button
                type="button"
                onClick={() => onOpenDetails(item)}
                aria-label={`Ver detalhes de ${item.title}`}
                className="vito-focus-ring vito-btn-secondary min-h-[38px] px-2.5 py-1.5 text-[11px]"
              >
                <span>Info</span>
              </button>
            )}
          </div>

          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((v) => !v)}
            className="vito-focus-ring mt-2 flex w-full items-center justify-between border-t border-vito-cyan/15 pt-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:text-vito-cyan"
          >
            <span>Detalhes técnicos</span>
            <span aria-hidden="true">{expanded ? '▲' : '▼'}</span>
          </button>

          {expanded && (
            <div
              id={detailsId}
              className="mt-1.5 space-y-1 border-l-2 border-vito-cyan/40 bg-vito-canvas px-2.5 py-2 font-mono text-[11px] leading-snug text-slate-200"
            >
              {ch ? (
                <>
                  <div>
                    <span className="text-vito-cyan">Modalidade:</span> {ch.modality.toUpperCase()} //{' '}
                    {ch.region}
                  </div>
                  <div>
                    <span className="text-vito-cyan">EPG:</span>{' '}
                    {ch.epg?.available
                      ? `${ch.epg.primarySite ?? 'Disponível'} (${ch.epg.guidesCount})`
                      : 'Sem guia vinculado'}
                  </div>
                  <div>
                    <span className="text-vito-cyan">Origem:</span> {ch.sourceOrigin}
                  </div>
                  {techLabels && (
                    <div>
                      <span className="text-vito-cyan">Status:</span> Sinal {techLabels.tech} • Auth{' '}
                      {techLabels.auth} • Aut. {techLabels.authz}
                    </div>
                  )}
                  <p className="break-words text-slate-300">{ch.authorizationEvidence}</p>
                </>
              ) : (
                <>
                  <div>
                    <span className="text-vito-cyan">Provedor:</span> {item.providerName}
                  </div>
                  <div>
                    <span className="text-vito-cyan">Tipo:</span> {item.kind.toUpperCase()}
                  </div>
                  <div>
                    <span className="text-vito-cyan">Gêneros:</span>{' '}
                    {item.genres.join(', ') || 'Geral'}
                  </div>
                  {item.media?.description && (
                    <p className="break-words text-slate-300">{item.media.description}</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
