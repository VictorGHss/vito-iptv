import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import type { CatalogItem } from '../../../../packages/core/src/index.js';
import { getChannelFavoriteKey } from '../utils/streaming.js';
import { CompactMediaCard } from './CompactMediaCard.js';

interface VirtualizedCatalogGridProps {
  readonly items: readonly CatalogItem[];
  readonly activeItemId: string | null;
  readonly activeChannelId: string | null;
  readonly favorites: ReadonlySet<string>;
  readonly mobile?: boolean;
  readonly emptyMessage: string;
  readonly onPlay: (item: CatalogItem) => void;
  readonly onOpenDetails?: (item: CatalogItem) => void;
  readonly onToggleFavorite: (favKey: string) => void;
}

const VIRTUALIZATION_THRESHOLD = 60;

function computeColumnCount(width: number, mobile: boolean): number {
  if (mobile) {
    return width >= 360 ? 2 : 1;
  }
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
  onPlay,
  onOpenDetails,
  onToggleFavorite,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [cols, setCols] = useState<number>(() => (mobile ? 2 : 4));
  const [scrollMargin, setScrollMargin] = useState<number>(0);

  const shouldVirtualize = items.length > VIRTUALIZATION_THRESHOLD;

  useLayoutEffect(() => {
    if (!shouldVirtualize) return;
    const node = containerRef.current;
    if (!node) return;

    const updateMetrics = () => {
      const rect = node.getBoundingClientRect();
      setCols(computeColumnCount(rect.width || window.innerWidth, mobile));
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
  }, [shouldVirtualize, mobile, items.length, activeChannelId]);

  // Recalcula scrollMargin ao abrir/fechar o player acima do grid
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
    estimateSize: () => (mobile ? 310 : 350),
    overscan: 3,
    scrollMargin,
  });

  if (items.length === 0) {
    return (
      <div className="vito-surface-block p-5 font-mono text-xs text-slate-300">{emptyMessage}</div>
    );
  }

  const isItemActive = (item: CatalogItem) =>
    item.id === activeItemId ||
    (activeChannelId !== null && item.channel?.channelId === activeChannelId);

  if (!shouldVirtualize) {
    return (
      <div
        className={
          mobile
            ? 'vito-mobile-grid grid gap-2'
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
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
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
                paddingBottom: mobile ? '10px' : '18px',
              }}
            >
              <div
                className="grid min-w-0"
                style={{
                  gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                  gap: mobile ? '8px' : '16px',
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

      <p className="mt-3 text-center font-mono text-[11px] text-slate-400">
        {items.length.toLocaleString('pt-BR')} itens na lista • grade virtualizada para baixo consumo de memória
      </p>
    </div>
  );
};
