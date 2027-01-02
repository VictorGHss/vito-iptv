import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import type { CatalogItem } from '../../../../packages/core/src/index.js';
import { getChannelFavoriteKey } from '../utils/streaming.js';
import { CompactMediaCard } from './CompactMediaCard.js';
import { SearchIcon } from './SectionIcons.js';

interface VirtualizedCatalogGridProps {
  readonly items: readonly CatalogItem[];
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly mobile?: boolean;
  readonly emptyMessage: string;
  readonly emptyTitle?: string;
  readonly emptyCtaLabel?: string;
  readonly onEmptyAction?: () => void;
  readonly onPlay: (item: CatalogItem) => void;
  readonly onOpenDetails?: (item: CatalogItem) => void;
  readonly onToggleFavorite: (favKey: string) => void;
}

const VIRTUALIZATION_THRESHOLD = 60;

function computeColumnCount(width: number, mobile: boolean, isPosterGrid: boolean): number {
  if (isPosterGrid) {
    if (mobile) return width >= 480 ? 3 : 2;
    if (width >= 1280) return 6;
    if (width >= 1024) return 5;
    if (width >= 768) return 4;
    if (width >= 480) return 3;
    return 2;
  }
  if (mobile) return width >= 340 ? 2 : 1;
  if (width >= 1220) return 4;
  if (width >= 900) return 3;
  if (width >= 540) return 2;
  return 1;
}

export const VirtualizedCatalogGrid: React.FC<VirtualizedCatalogGridProps> = ({
  items,
  activeItemId,
  activeChannelId,
  favorites,
  mobile = false,
  emptyMessage,
  emptyTitle = 'Nenhum resultado encontrado',
  emptyCtaLabel,
  onEmptyAction,
  onPlay,
  onOpenDetails,
  onToggleFavorite,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isPosterGrid = useMemo(
    () => items.length > 0 && items.every((it) => it.kind !== 'live'),
    [items],
  );
  const [cols, setCols] = useState<number>(() => (mobile ? 2 : isPosterGrid ? 5 : 4));
  const [scrollMargin, setScrollMargin] = useState<number>(0);

  const shouldVirtualize = items.length > VIRTUALIZATION_THRESHOLD;

  useLayoutEffect(() => {
    if (!shouldVirtualize) return;
    const node = containerRef.current;
    if (!node) return;

    const updateMetrics = () => {
      const rect = node.getBoundingClientRect();
      setCols(computeColumnCount(rect.width || window.innerWidth, mobile, isPosterGrid));
      setScrollMargin(Math.max(0, Math.round(rect.top + window.scrollY)));
    };

    updateMetrics();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateMetrics);
      resizeObserver.observe(node);
    }
    window.addEventListener('resize', updateMetrics);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, [shouldVirtualize, mobile, isPosterGrid, items.length, activeChannelId]);

  useEffect(() => {
    if (!shouldVirtualize) return;
    const timer = window.setTimeout(() => {
      const node = containerRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      setScrollMargin(Math.max(0, Math.round(rect.top + window.scrollY)));
    }, 60);
    return () => window.clearTimeout(timer);
  }, [shouldVirtualize, activeChannelId, activeItemId]);

  const rowCount = useMemo(
    () => (shouldVirtualize ? Math.ceil(items.length / cols) : 0),
    [shouldVirtualize, items.length, cols],
  );

  const virtualizer = useWindowVirtualizer({
    count: rowCount,
    estimateSize: () => (isPosterGrid ? (mobile ? 330 : 380) : mobile ? 255 : 290),
    overscan: 3,
    scrollMargin,
  });

  if (items.length === 0) {
    return (
      <div className="vito-surface-block flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#122340] text-[#38bdf8]">
          <SearchIcon className="h-5 w-5" />
        </div>
        <h2 className="mt-4 font-heading text-lg font-semibold text-white">{emptyTitle}</h2>
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#9cb4d4]">{emptyMessage}</p>
        {emptyCtaLabel && onEmptyAction && (
          <button
            type="button"
            onClick={onEmptyAction}
            className="vito-focus-ring vito-btn-primary mt-5 min-h-[42px] px-5 text-sm"
          >
            <span>{emptyCtaLabel}</span>
          </button>
        )}
      </div>
    );
  }

  const isItemActive = (item: CatalogItem) =>
    item.id === activeItemId ||
    (activeChannelId !== null && item.channel?.channelId === activeChannelId);

  if (!shouldVirtualize) {
    return (
      <div
        className={
          isPosterGrid
            ? mobile
              ? 'vito-mobile-poster-grid grid gap-3'
              : 'grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
            : mobile
              ? 'vito-mobile-grid grid gap-2.5'
              : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
        }
      >
        {items.map((item) => (
          <CompactMediaCard
            key={item.id}
            item={item}
            compact={mobile}
            isActive={isItemActive(item)}
            isFavorite={favorites.has(getChannelFavoriteKey(item)) || favorites.has(item.id)}
            onPlay={onPlay}
            onOpenDetails={onOpenDetails}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
    );
  }

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <div ref={containerRef} className="w-full min-w-0">
      <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualRows.map((virtualRow) => {
          const startIdx = virtualRow.index * cols;
          const slice = items.slice(startIdx, startIdx + cols);
          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 top-0 w-full"
              style={{
                transform: `translateY(${virtualRow.start - virtualizer.options.scrollMargin}px)`,
                paddingBottom: mobile ? '10px' : '16px',
              }}
            >
              <div
                className="grid min-w-0"
                style={{
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  gap: mobile ? '10px' : '16px',
                }}
              >
                {slice.map((item) => (
                  <CompactMediaCard
                    key={item.id}
                    item={item}
                    compact={mobile}
                    isActive={isItemActive(item)}
                    isFavorite={
                      favorites.has(getChannelFavoriteKey(item)) || favorites.has(item.id)
                    }
                    onPlay={onPlay}
                    onOpenDetails={onOpenDetails}
                    onToggleFavorite={onToggleFavorite}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-center text-xs text-[#7c95b8]">
        {items.length.toLocaleString('pt-BR')} itens carregados com rolagem otimizada
      </p>
    </div>
  );
};
