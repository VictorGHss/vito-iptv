import { parseHttpsM3u, type M3uParseResult } from './m3uParser.js';
import type { CatalogChannel } from './catalog.js';

const STORAGE_KEY = 'vito.private-playlists.v1';
export interface PrivatePlaylist { readonly id: string; readonly name: string; readonly importedAt: string; readonly channels: readonly CatalogChannel[]; }
export function importPrivatePlaylist(name: string, text: string): { playlist: PrivatePlaylist; result: M3uParseResult } {
  const safeName = name.trim().slice(0, 80) || 'Playlist particular';
  const result = parseHttpsM3u(text, safeName);
  const playlist = { id: `playlist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: safeName, importedAt: new Date().toISOString(), channels: result.accepted };
  return { playlist, result };
}
export function readPrivatePlaylists(storage: Pick<Storage, 'getItem'> = localStorage): PrivatePlaylist[] {
  try { const value: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]'); return Array.isArray(value) ? value.filter(isPlaylist) : []; } catch { return []; }
}
export function savePrivatePlaylist(playlist: PrivatePlaylist, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  const current = readPrivatePlaylists(storage).filter((entry) => entry.id !== playlist.id);
  current.push(playlist);
  storage.setItem(STORAGE_KEY, JSON.stringify(current));
}
export function removePrivatePlaylist(id: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(readPrivatePlaylists(storage).filter((item) => item.id !== id)));
}
function isPlaylist(value: unknown): value is PrivatePlaylist {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PrivatePlaylist>;
  return typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.channels) && item.channels.every((ch) => ch && typeof ch.channelId === 'string' && ch.accessStatus === 'pending_review' && !ch.streamUrl && !ch.embedUrl);
}
