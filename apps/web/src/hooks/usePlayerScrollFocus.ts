import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface UsePlayerScrollFocusOptions {
  readonly isOpen: boolean;
  readonly activeKey: string | null;
}

export interface UsePlayerScrollFocusResult {
  readonly containerRef: React.RefObject<HTMLElement>;
  readonly scrollMarginTopPx: number;
}

function measureStickyHeaderOffset(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 16;
  }

  let safeTop = 0;
  const mobileRoot = document.querySelector('.vito-mobile');
  if (mobileRoot instanceof HTMLElement) {
    const rawSafe = getComputedStyle(mobileRoot).getPropertyValue('--safe-top');
    const parsed = parseFloat(rawSafe);
    if (Number.isFinite(parsed) && parsed > 0) safeTop = parsed;
  }

  const header = document.querySelector(
    'header[data-vito-sticky-header="true"], header.vito-mobile-header',
  );
  if (header instanceof HTMLElement) {
    const rect = header.getBoundingClientRect();
    const headerHeight = Math.max(rect.height, header.offsetHeight);
    if (headerHeight > 0) {
      return Math.ceil(Math.max(headerHeight, safeTop) + 12);
    }
  }

  return Math.ceil(safeTop + 12);
}

/**
 * Gerencia auto-scroll, scroll-margin-top dinâmico, foco acessível e restauração
 * de posição de rolagem ao abrir, trocar canal ou fechar o player.
 */
export function usePlayerScrollFocus({
  isOpen,
  activeKey,
}: UsePlayerScrollFocusOptions): UsePlayerScrollFocusResult {
  const containerRef = useRef<HTMLElement>(null);
  const wasOpenRef = useRef(false);
  const prevKeyRef = useRef<string | null>(null);
  const savedScrollYRef = useRef<number | null>(null);
  const [scrollMarginTopPx, setScrollMarginTopPx] = useState<number>(72);

  const scrollToPlayer = useCallback((onlyIfOutOfView: boolean): number => {
    const offset = measureStickyHeaderOffset();
    setScrollMarginTopPx(offset);

    const node = containerRef.current;
    if (!node || typeof window === 'undefined') return offset;

    const rect = node.getBoundingClientRect();
    const needsScroll =
      !onlyIfOutOfView || rect.top < offset - 12 || rect.top > window.innerHeight * 0.55;

    if (needsScroll) {
      const rawTargetTop = Math.max(0, Math.round(rect.top + window.scrollY - offset));
      // Evita deslocamento residual causado pelo translateY inicial da animação vitoSlideUp
      const targetTop = rawTargetTop <= 24 ? 0 : rawTargetTop;
      try {
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      } catch {
        window.scrollTo(0, targetTop);
      }
    }

    return offset;
  }, []);

  // Captura a posição de rolagem antes do paint/auto-scroll e recalcula o offset
  // depois que o MobileShell revela o cabeçalho em useLayoutEffect.
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    if (!wasOpenRef.current && isOpen) {
      if (savedScrollYRef.current === null) {
        savedScrollYRef.current = Math.max(0, window.scrollY);
      }
      setScrollMarginTopPx(measureStickyHeaderOffset());
    }
  }, [isOpen, activeKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const wasOpen = wasOpenRef.current;
    const prevKey = prevKeyRef.current;

    if (!wasOpen && isOpen) {
      if (savedScrollYRef.current === null) {
        savedScrollYRef.current = Math.max(0, window.scrollY);
      }
      const offset = measureStickyHeaderOffset();
      setScrollMarginTopPx(offset);

      const timer = window.setTimeout(() => {
        scrollToPlayer(false);
        const node = containerRef.current;
        if (node) {
          try {
            node.focus({ preventScroll: true });
          } catch {
            // Navegador antigo sem suporte a preventScroll
          }
        }
      }, 36);

      wasOpenRef.current = true;
      prevKeyRef.current = activeKey;
      return () => window.clearTimeout(timer);
    }

    if (wasOpen && isOpen && activeKey !== prevKey) {
      // Troca de canal: preserva savedScrollYRef e garante visibilidade do player
      const timer = window.setTimeout(() => {
        scrollToPlayer(true);
      }, 24);
      prevKeyRef.current = activeKey;
      return () => window.clearTimeout(timer);
    }

    if (wasOpen && !isOpen) {
      const restoreTop = savedScrollYRef.current;
      savedScrollYRef.current = null;
      wasOpenRef.current = false;
      prevKeyRef.current = null;

      if (restoreTop !== null) {
        const timer = window.setTimeout(() => {
          try {
            window.scrollTo({ top: restoreTop, behavior: 'smooth' });
          } catch {
            window.scrollTo(0, restoreTop);
          }
        }, 20);
        return () => window.clearTimeout(timer);
      }
    }

    wasOpenRef.current = isOpen;
    prevKeyRef.current = activeKey;
    return undefined;
  }, [isOpen, activeKey, scrollToPlayer]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onResize = () => {
      setScrollMarginTopPx(measureStickyHeaderOffset());
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [isOpen]);

  return { containerRef, scrollMarginTopPx };
}
