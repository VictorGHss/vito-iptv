import { describe, expect, it } from 'vitest';
import { loadFavorites, loadPrivatePlaylists, saveFavorites, savePrivatePlaylists } from '../src/playlistStorage.js';

function fakeStorage(): Storage {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); }, clear: () => values.clear(), key: (index) => [...values.keys()][index] ?? null, get length() { return values.size; } };
}

describe('local playlist and favorite persistence', () => {
  it('round trips private playlist records independently from catalog metadata', () => {
    const storage = fakeStorage();
    const record = { id: 'private-1', name: 'Authorized list', importedAt: '2027-01-01T00:00:00Z', sourceKind: 'paste' as const, sourceHint: null, channels: [], stats: { accepted: 0, rejectedInsecure: 0, rejectedPrivateHost: 0, rejectedInvalid: 0, ignoredHeaderDirectives: 0 } };
    expect(savePrivatePlaylists([record], storage)).toBe(true);
    expect(loadPrivatePlaylists(storage)).toEqual([record]);
  });
  it('round trips favorites and handles malformed persisted data safely', () => {
    const storage = fakeStorage();
    expect(saveFavorites(new Set(['tv-camara']), storage)).toBe(true);
    expect(loadFavorites([], storage)).toEqual(new Set(['tv-camara']));
    storage.setItem('vito_iptv_favorites_v1', '{broken');
    expect(loadFavorites(['fallback'], storage)).toEqual(new Set(['fallback']));
  });
});
