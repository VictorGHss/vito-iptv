import type { StreamSourceType } from '../../platform-ports/src/index.js';
import type { MediaKind } from './contracts.js';

export const WATCH_HISTORY_STORAGE_KEY = 'vito_iptv_watch_history_v1';
const MAX_HISTORY_ENTRIES = 100;
const MIN_RESUME_MS = 5_000;
const COMPLETED_RATIO = 0.92;

export interface WatchHistoryEntry {
  readonly id: string;
  readonly channelId: string;
  readonly title: string;
  readonly kind: MediaKind;
  readonly sourceType: StreamSourceType;
  readonly streamUrl?: string | null;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm' | null;
  readonly posterUrl?: string | null;
  readonly logoUrl?: string | null;
  readonly seriesTitle?: string | null;
  readonly episodeLabel?: string | null;
  readonly episodeId?: string | null;
  readonly addonId?: string | null;
  readonly isLive: boolean;
  readonly positionMs: number;
  readonly durationMs: number | null;
  readonly lastWatchedAt: string;
  readonly completed: boolean;
}

export type WatchHistory = readonly WatchHistoryEntry[];

export interface ContinueWatchingItem extends WatchHistoryEntry {
  readonly progressPercent: number;
}

export type ContinueWatching = readonly ContinueWatchingItem[];

export interface RecordWatchProgressInput {
  readonly id: string;
  readonly channelId: string;
  readonly title: string;
  readonly kind: MediaKind;
  readonly sourceType: StreamSourceType;
  readonly streamUrl?: string | null;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm' | null;
  readonly posterUrl?: string | null;
  readonly logoUrl?: string | null;
  readonly seriesTitle?: string | null;
  readonly episodeLabel?: string | null;
  readonly episodeId?: string | null;
  readonly addonId?: string | null;
  readonly isLive: boolean;
  readonly positionMs: number;
  readonly durationMs: number | null;
  readonly nowIso?: string;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage indisponível (SSR / modo privado restrito)
  }
  return null;
}

function isValidEntry(value: unknown): value is WatchHistoryEntry {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.channelId === 'string' &&
    typeof v.title === 'string' &&
    typeof v.lastWatchedAt === 'string' &&
    typeof v.positionMs === 'number'
  );
}

export function loadWatchHistory(storage: Storage | null = getStorage()): WatchHistoryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(WATCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function saveWatchHistory(
  history: WatchHistory,
  storage: Storage | null = getStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(WATCH_HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, MAX_HISTORY_ENTRIES)));
    return true;
  } catch {
    return false;
  }
}

export function recordWatchProgress(
  history: WatchHistory,
  input: RecordWatchProgressInput,
): WatchHistoryEntry[] {
  const safePos = Number.isFinite(input.positionMs) ? Math.max(0, Math.round(input.positionMs)) : 0;
  const safeDuration =
    input.durationMs !== null && Number.isFinite(input.durationMs) && input.durationMs > 0
      ? Math.round(input.durationMs)
      : null;
  const completed =
    !input.isLive && safeDuration !== null ? safePos / safeDuration >= COMPLETED_RATIO : false;

  const entry: WatchHistoryEntry = {
    id: input.id,
    channelId: input.channelId,
    title: input.title,
    kind: input.kind,
    sourceType: input.sourceType,
    streamUrl: input.streamUrl ?? null,
    mimeType: input.mimeType ?? null,
    posterUrl: input.posterUrl ?? null,
    logoUrl: input.logoUrl ?? null,
    seriesTitle: input.seriesTitle ?? null,
    episodeLabel: input.episodeLabel ?? null,
    episodeId: input.episodeId ?? null,
    addonId: input.addonId ?? null,
    isLive: input.isLive,
    positionMs: safePos,
    durationMs: safeDuration,
    lastWatchedAt: input.nowIso ?? new Date().toISOString(),
    completed,
  };

  const filtered = history.filter((item) => item.id !== input.id);
  return [entry, ...filtered].slice(0, MAX_HISTORY_ENTRIES);
}

export function removeWatchHistoryEntry(history: WatchHistory, id: string): WatchHistoryEntry[] {
  return history.filter((item) => item.id !== id);
}

export function clearWatchHistory(storage: Storage | null = getStorage()): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(WATCH_HISTORY_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Deriva a lista "Continuar Assistindo":
 * - VOD: posição >= 5s e não concluído (< 92% da duração).
 * - Canais ao vivo: entradas recentes assistidas para retomada rápida.
 */
export function deriveContinueWatching(history: WatchHistory, limit = 16): ContinueWatchingItem[] {
  const result: ContinueWatchingItem[] = [];
  for (const entry of history) {
    if (result.length >= limit) break;
    if (entry.isLive) {
      result.push({ ...entry, progressPercent: 100 });
      continue;
    }
    if (entry.completed) continue;
    if (entry.positionMs < MIN_RESUME_MS) continue;
    const progressPercent =
      entry.durationMs && entry.durationMs > 0
        ? Math.min(99, Math.max(1, Math.round((entry.positionMs / entry.durationMs) * 100)))
        : 10;
    result.push({ ...entry, progressPercent });
  }
  return result;
}
