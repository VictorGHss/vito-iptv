import type { CatalogChannel } from './catalog.js';

export interface PrivatePlaylistRecord {
  readonly id: string;
  readonly name: string;
  readonly importedAt: string;
  readonly sourceKind: 'file' | 'paste' | 'url';
  readonly sourceHint?: string | null;
  readonly channels: readonly CatalogChannel[];
  readonly stats: {
    readonly accepted: number;
    readonly rejectedInsecure: number;
    readonly rejectedPrivateHost: number;
    readonly rejectedInvalid: number;
    readonly ignoredHeaderDirectives: number;
  };
}

export const PRIVATE_PLAYLISTS_STORAGE_KEY = 'vito_iptv_private_playlists_v1';
export const FAVORITES_STORAGE_KEY = 'vito_iptv_favorites_v1';

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage indisponível (modo privado restrito ou ambiente SSR/teste)
  }
  return null;
}

export function loadPrivatePlaylists(storage: Storage | null = getStorage()): PrivatePlaylistRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PRIVATE_PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PrivatePlaylistRecord =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.channels)),
    );
  } catch {
    return [];
  }
}

export function savePrivatePlaylists(
  playlists: readonly PrivatePlaylistRecord[],
  storage: Storage | null = getStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PRIVATE_PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists));
    return true;
  } catch {
    return false;
  }
}

export function loadFavorites(
  fallbackIds: readonly string[],
  storage: Storage | null = getStorage(),
): Set<string> {
  if (!storage) return new Set(fallbackIds);
  try {
    const raw = storage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return new Set(fallbackIds);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set(fallbackIds);
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set(fallbackIds);
  }
}

export function saveFavorites(
  favorites: ReadonlySet<string>,
  storage: Storage | null = getStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(Array.from(favorites)));
    return true;
  } catch {
    return false;
  }
}
