import { describe, expect, it } from 'vitest';
import { importPrivatePlaylist, readPrivatePlaylists, savePrivatePlaylist } from '../src/privatePlaylists.js';

function storageMock() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
}

describe('private playlist import and persistence', () => {
  it('parses safe HTTPS entries, deduplicates, and separates them from approved playback', () => {
    const { playlist, result } = importPrivatePlaylist('Minha lista', '#EXTM3U\n#EXTINF:-1 group-title="News",News One\nhttps://example.test/a.m3u8\n#EXTINF:-1,duplicate\nhttps://example.test/a.m3u8\n#EXTINF:-1,bad\nhttp://example.test/b.m3u8\n');
    expect(result.accepted).toHaveLength(1);
    expect(result.duplicateCount).toBe(1);
    expect(result.rejectedInsecureCount).toBe(1);
    expect(playlist.channels[0].accessStatus).toBe('pending_review');
    expect(playlist.channels[0].streamUrl).toBeNull();
  });
  it('rejects credential-bearing URLs and enforces input bounds', () => {
    const parsed = importPrivatePlaylist('x', '#EXTM3U\n#EXTINF:-1,x\nhttps://user:pass@example.test/a.m3u8');
    expect(parsed.result.rejectedInsecureCount).toBe(1);
    expect(() => importPrivatePlaylist('x', 'x'.repeat(2_000_001))).toThrow();
  });
  it('persists playlist metadata locally and drops forged playable entries', () => {
    const storage = storageMock();
    const { playlist } = importPrivatePlaylist('Fixture', '#EXTM3U\n#EXTINF:-1,x\nhttps://example.test/x.m3u8');
    savePrivatePlaylist(playlist, storage);
    expect(readPrivatePlaylists(storage)).toHaveLength(1);
    storage.setItem('vito.private-playlists.v1', JSON.stringify([{ ...playlist, channels: [{ ...playlist.channels[0], accessStatus: 'approved_direct', streamUrl: 'https://example.test/x.m3u8' }] }]));
    expect(readPrivatePlaylists(storage)).toEqual([]);
  });
});
