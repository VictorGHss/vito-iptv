import { describe, expect, it } from 'vitest';
import {
  channelToCatalogItem,
  channelToPlaybackSource,
  composeCatalog,
  deriveContinueWatching,
  inferChannelMediaKind,
  loadWatchHistory,
  makeAddonMediaId,
  makeChannelEntityId,
  makeEpisodeEntityId,
  mediaItemToCatalogItem,
  parseEntityId,
  recordWatchProgress,
  removeWatchHistoryEntry,
  saveWatchHistory,
  validateStreamUrl,
  WATCH_HISTORY_STORAGE_KEY,
  type CatalogChannel,
  type MediaItem,
} from '../src/index.js';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('R08 Contratos Compartilhados, Namespaces e Watch History', () => {
  it('previne colisões de IDs entre catálogo integrado, playlists M3U e addons', () => {
    const vitoId = makeChannelEntityId('tv-camara', 'builtin_catalog');
    const m3uId = makeChannelEntityId('tv-camara', 'user_playlist');
    const addonMovieId = makeAddonMediaId('br.vito.sample', 'movie', 'tv-camara');
    const episodeId = makeEpisodeEntityId('br.vito.sample', 'ser-001', 1, 2);

    expect(vitoId).toBe('live:vito:tv-camara');
    expect(m3uId).toBe('live:m3u:tv-camara');
    expect(addonMovieId).toBe('addon:br.vito.sample:movie:tv-camara');
    expect(episodeId).toBe('addon:br.vito.sample:episode:ser-001:s1:e2');
    expect(new Set([vitoId, m3uId, addonMovieId, episodeId]).size).toBe(4);

    expect(parseEntityId(vitoId)).toEqual({
      namespace: 'live',
      providerId: 'vito',
      kind: 'live',
      rawId: 'tv-camara',
    });
    expect(parseEntityId(addonMovieId)).toEqual({
      namespace: 'addon',
      providerId: 'br.vito.sample',
      kind: 'movie',
      rawId: 'tv-camara',
    });
  });

  it('propaga logoUrl em composeCatalog e converte CatalogChannel/MediaItem para CatalogItem', () => {
    const [composed] = composeCatalog(
      {
        schemaVersion: '3.0.0',
        generatedAt: '2027-01-02T00:00:00Z',
        channels: [
          {
            channelId: 'anime-fast-test',
            feedId: 'Anime.test',
            name: 'Anime Fast Test',
            aliases: [],
            country: 'US',
            category: 'Anime',
            languages: ['eng'],
            modality: 'FAST',
            logoUrl: 'https://cdn.example.org/logo.png',
            accessStatus: 'approved_direct',
            sources: ['iptv-org'],
            updatedAt: '2027-01-02',
          },
        ],
      },
      {
        schemaVersion: '3.0.0',
        approved: [
          {
            channelId: 'anime-fast-test',
            mode: 'direct-hls',
            authorizedOrigin: 'https://stream.example.org',
            validatedUrl: 'https://stream.example.org/live.m3u8',
            evidence: 'Teste',
            licenseOrTerms: 'Public',
            verifiedAt: '2027-01-02',
            territorialRestrictions: 'none',
          },
        ],
      },
      { schemaVersion: '3.0.0', restricted: [] },
      { schemaVersion: '3.0.0', timezone: 'UTC', entries: [] },
    );

    expect(composed.logoUrl).toBe('https://cdn.example.org/logo.png');
    expect(inferChannelMediaKind(composed)).toBe('anime');

    const catalogItem = channelToCatalogItem(composed);
    expect(catalogItem.id).toBe('live:vito:anime-fast-test');
    expect(catalogItem.logoUrl).toBe('https://cdn.example.org/logo.png');
    expect(catalogItem.isPlayableInApp).toBe(true);

    const pbSource = channelToPlaybackSource(composed as CatalogChannel);
    expect(pbSource?.kind).toBe('direct-hls');

    const movie: MediaItem = {
      id: makeAddonMediaId('br.vito.pd', 'movie', 'pd-001'),
      rawId: 'pd-001',
      kind: 'movie',
      title: 'Public Domain Classic',
      genres: ['Filmes', 'Clássicos'],
      languages: ['eng'],
      providerId: 'br.vito.pd',
      providerName: 'Vito PD Fixture',
      providerKind: 'addon',
      isPlayableInApp: true,
      accessStatus: 'approved_direct',
      posterUrl: 'https://cdn.example.org/poster.jpg',
    };
    const movieItem = mediaItemToCatalogItem(movie);
    expect(movieItem.kind).toBe('movie');
    expect(movieItem.posterUrl).toBe('https://cdn.example.org/poster.jpg');
  });

  it('valida addon_stream exigindo HTTPS e bloqueando hosts privados/SSRF', () => {
    const ok = validateStreamUrl('addon-item-1', 'https://cdn.authorized.example/movie.mp4', [], 'addon_stream');
    expect(ok.ok).toBe(true);

    const httpBlocked = validateStreamUrl('addon-item-1', 'http://cdn.authorized.example/movie.mp4', [], 'addon_stream');
    expect(httpBlocked.ok).toBe(false);
    if (!httpBlocked.ok) expect(httpBlocked.error.code).toBe('CLEARTEXT_BLOCKED');

    const ssrfBlocked = validateStreamUrl('addon-item-1', 'https://192.168.1.25/movie.mp4', [], 'addon_stream');
    expect(ssrfBlocked.ok).toBe(false);
    if (!ssrfBlocked.ok) expect(ssrfBlocked.error.code).toBe('PRIVATE_NETWORK_BLOCKED');

    // built-in catalog continua exigindo allowlist estrita
    const builtinBlocked = validateStreamUrl('tv-camara', 'https://evil.example/live.m3u8', [], 'builtin_catalog');
    expect(builtinBlocked.ok).toBe(false);
    if (!builtinBlocked.ok) expect(builtinBlocked.error.code).toBe('UNAUTHORIZED_ORIGIN');
  });

  it('persiste WatchHistory e deriva ContinueWatching corretamente', () => {
    const storage = createMemoryStorage();
    let history = loadWatchHistory(storage);
    expect(history).toEqual([]);

    history = recordWatchProgress(history, {
      id: 'addon:sample:movie:1',
      channelId: 'addon-movie-1',
      title: 'Filme Retomável',
      kind: 'movie',
      sourceType: 'addon_stream',
      isLive: false,
      positionMs: 45_000,
      durationMs: 120_000,
      nowIso: '2027-01-02T00:00:00.000Z',
    });

    history = recordWatchProgress(history, {
      id: 'addon:sample:movie:2',
      channelId: 'addon-movie-2',
      title: 'Filme Quase Completo',
      kind: 'movie',
      sourceType: 'addon_stream',
      isLive: false,
      positionMs: 95_000,
      durationMs: 100_000,
      nowIso: '2027-01-02T00:01:00.000Z',
    });

    history = recordWatchProgress(history, {
      id: 'live:vito:tv-camara',
      channelId: 'tv-camara',
      title: 'TV Câmara',
      kind: 'live',
      sourceType: 'builtin_catalog',
      isLive: true,
      positionMs: 0,
      durationMs: null,
      nowIso: '2027-01-02T00:02:00.000Z',
    });

    expect(saveWatchHistory(history, storage)).toBe(true);
    expect(storage.getItem(WATCH_HISTORY_STORAGE_KEY)).toBeTruthy();

    const loaded = loadWatchHistory(storage);
    expect(loaded).toHaveLength(3);
    expect(loaded.find((h) => h.id === 'addon:sample:movie:2')?.completed).toBe(true);

    const cont = deriveContinueWatching(loaded);
    expect(cont.map((c) => c.id)).toEqual(['live:vito:tv-camara', 'addon:sample:movie:1']);
    expect(cont[1]?.progressPercent).toBe(38);

    const afterRemove = removeWatchHistoryEntry(loaded, 'addon:sample:movie:1');
    expect(afterRemove).toHaveLength(2);
  });
});
