import { describe, expect, it, vi } from 'vitest';
import type {
  AddonManifest,
  InstalledAddonRecord,
} from '../../platform-ports/src/index.js';
import {
  BLOCKED_STREAM_REASONS,
  INSTALLED_ADDONS_STORAGE_KEY,
  MAX_ADDON_URL_LENGTH,
  SAMPLE_ADDON_CATALOG_ITEMS,
  SAMPLE_ADDON_META_MAP,
  SAMPLE_PUBLIC_DOMAIN_ADDON,
  StremioAddonAdapterError,
  addonMetaToMediaItem,
  addonStreamToPlaybackSource,
  buildCatalogUrl,
  classifyStremioStream,
  createAddonCatalogProvider,
  createFixtureStremioAdapter,
  createHybridStremioAdapter,
  createStremioAddonAdapter,
  hasResource,
  installStremioAddon,
  loadInstalledAddons,
  normalizeAndValidateManifestUrl,
  normalizeAddonKind,
  refreshInstalledAddon,
  removeInstalledAddon,
  saveInstalledAddons,
  toggleInstalledAddon,
  validateAddonAssetUrl,
} from '../src/addons/index.js';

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

function makeJsonResponse(body: unknown, status = 200, url = ''): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    json: async () => body,
  } as unknown as Response;
}

const SAMPLE_MANIFEST: AddonManifest = {
  id: 'org.example.ptbr-catalog',
  version: '1.2.0',
  name: 'Catálogo PT-BR Teste',
  description: 'Addon sintético para testes unitários.',
  types: ['movie', 'series', 'anime'],
  resources: [
    'catalog',
    { name: 'meta', types: ['movie', 'series', 'anime'], idPrefixes: ['tt', 'ex:'] },
    { name: 'stream', types: ['movie', 'series', 'anime'], idPrefixes: ['tt', 'ex:'] },
  ],
  catalogs: [
    {
      type: 'movie',
      id: 'filmes-ptbr',
      name: 'Filmes',
      extra: [{ name: 'search' }, { name: 'genre' }, { name: 'skip' }],
    },
    {
      type: 'series',
      id: 'series-ptbr',
      name: 'Séries',
      extraSupported: ['search', 'genre', 'skip'],
    },
  ],
};

function makeInstalledAddon(overrides: Partial<InstalledAddonRecord> = {}): InstalledAddonRecord {
  return {
    id: SAMPLE_MANIFEST.id,
    manifestUrl: 'https://addon.example.org/cfg-ptbr-1080p/manifest.json',
    baseUrl: 'https://addon.example.org/cfg-ptbr-1080p',
    manifest: SAMPLE_MANIFEST,
    enabled: true,
    installedAt: '2027-01-01T00:00:00.000Z',
    userAuthorizedAt: '2027-01-01T00:00:00.000Z',
    lastCheckedAt: '2027-01-01T00:00:00.000Z',
    lastError: null,
    isFixture: false,
    ...overrides,
  };
}

describe('addonSecurityPolicy', () => {
  it('normaliza stremio:// para https:// e preserva segmentos configuráveis no baseUrl', () => {
    const res = normalizeAndValidateManifestUrl(
      'stremio://addon.example.org/cfg-ptbr-hd%7Cleg/manifest.json',
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.manifestUrl).toBe('https://addon.example.org/cfg-ptbr-hd%7Cleg/manifest.json');
      expect(res.baseUrl).toBe('https://addon.example.org/cfg-ptbr-hd%7Cleg');
      expect(res.origin).toBe('https://addon.example.org');
    }

    const withoutSuffix = normalizeAndValidateManifestUrl(
      'https://addon.example.org/cfg-ptbr-1080p/',
    );
    expect(withoutSuffix.ok).toBe(true);
    if (withoutSuffix.ok) {
      expect(withoutSuffix.manifestUrl).toBe(
        'https://addon.example.org/cfg-ptbr-1080p/manifest.json',
      );
      expect(withoutSuffix.baseUrl).toBe('https://addon.example.org/cfg-ptbr-1080p');
    }
  });

  it('rejeita HTTP, hosts privados/SSRF, credenciais e URLs acima do limite', () => {
    const http = normalizeAndValidateManifestUrl('http://addon.example.org/manifest.json');
    expect(http.ok).toBe(false);
    if (!http.ok) expect(http.error.code).toBe('INSECURE_PROTOCOL');

    const loopbackBlocked = normalizeAndValidateManifestUrl('http://127.0.0.1:8787/manifest.json');
    expect(loopbackBlocked.ok).toBe(false);
    if (!loopbackBlocked.ok) expect(loopbackBlocked.error.code).toBe('INSECURE_PROTOCOL');

    const loopbackAllowed = normalizeAndValidateManifestUrl('http://127.0.0.1:8787/manifest.json', {
      allowDebugLoopback: true,
    });
    expect(loopbackAllowed.ok).toBe(true);

    const localhostAllowed = normalizeAndValidateManifestUrl('http://localhost:8787/cfg/manifest.json', {
      allowDebugLoopback: true,
    });
    expect(localhostAllowed.ok).toBe(true);

    // Mesmo com allowDebugLoopback, hosts RFC1918 / link-local permanecem bloqueados
    const privateLan = normalizeAndValidateManifestUrl('http://192.168.0.10/manifest.json', {
      allowDebugLoopback: true,
    });
    expect(privateLan.ok).toBe(false);
    if (!privateLan.ok) expect(privateLan.error.code).toBe('INSECURE_PROTOCOL');

    const privateHttps = normalizeAndValidateManifestUrl('https://10.0.0.1/manifest.json', {
      allowDebugLoopback: true,
    });
    expect(privateHttps.ok).toBe(false);
    if (!privateHttps.ok) expect(privateHttps.error.code).toBe('PRIVATE_HOST_BLOCKED');

    const metaIp = normalizeAndValidateManifestUrl('https://169.254.169.254/latest/meta-data');
    expect(metaIp.ok).toBe(false);
    if (!metaIp.ok) expect(metaIp.error.code).toBe('PRIVATE_HOST_BLOCKED');

    const creds = normalizeAndValidateManifestUrl('https://user:pass@addon.example.org/manifest.json');
    expect(creds.ok).toBe(false);
    if (!creds.ok) expect(creds.error.code).toBe('INVALID_URL');

    const tooLong = normalizeAndValidateManifestUrl(
      `https://addon.example.org/${'a'.repeat(MAX_ADDON_URL_LENGTH)}/manifest.json`,
    );
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error.code).toBe('INVALID_URL');
  });

  it('valida URLs de assets (poster, backdrop, logo, legendas) com HTTPS público', () => {
    expect(validateAddonAssetUrl('https://cdn.example.org/poster.jpg')).toBe(
      'https://cdn.example.org/poster.jpg',
    );
    expect(validateAddonAssetUrl('http://cdn.example.org/poster.jpg')).toBeNull();
    expect(validateAddonAssetUrl('https://192.168.1.5/poster.jpg')).toBeNull();
    expect(validateAddonAssetUrl('https://user:secret@cdn.example.org/sub.vtt')).toBeNull();
    expect(
      validateAddonAssetUrl('http://127.0.0.1:9000/sub.vtt', { allowDebugLoopback: true }),
    ).toBe('http://127.0.0.1:9000/sub.vtt');
    expect(validateAddonAssetUrl(null)).toBeNull();
  });

  it('bloqueia streams P2P, protocolos inseguros, NZB e arquivos compactados', () => {
    expect(classifyStremioStream({ infoHash: '0123456789abcdef0123456789abcdef01234567' }, 0))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.P2P_TORRENT_BLOCKED });

    expect(classifyStremioStream({ url: 'magnet:?xt=urn:btih:abc123' }, 1))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.P2P_TORRENT_BLOCKED });

    expect(classifyStremioStream({ url: 'acestream://abc123def456' }, 2))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.P2P_STREAM_BLOCKED });

    expect(classifyStremioStream({ url: 'rtmp://live.example.org/app/stream' }, 3))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL });

    expect(classifyStremioStream({ url: 'http://cdn.example.org/video.m3u8' }, 4))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL });

    expect(classifyStremioStream({ url: 'https://192.168.1.2/video.mp4' }, 5))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.PRIVATE_HOST_BLOCKED });

    expect(classifyStremioStream({ nzbUrl: 'https://cdn.example.org/file.nzb' }, 6))
      .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.USENET_NZB_BLOCKED });

    for (const key of ['rarUrls', 'zipUrls', '7zipUrls', 'tgzUrls', 'tarUrls'] as const) {
      expect(classifyStremioStream({ [key]: [{ url: 'https://cdn.example.org/archive.bin' }] }, 7))
        .toMatchObject({ url: null, blockedReason: BLOCKED_STREAM_REASONS.ARCHIVE_STREAM_BLOCKED });
    }
  });

  it('descarta behaviorHints.proxyHeaders e valida HLS/MP4/WebM/TS, externalUrl, ytId e legendas', () => {
    const hls = classifyStremioStream(
      {
        name: 'FHD PT-BR',
        title: 'Dublado • 1080p',
        url: 'https://cdn.example.org/live/master.m3u8',
        behaviorHints: {
          bingeGroup: 'grp-01',
          proxyHeaders: {
            request: {
              Cookie: 'session=abc',
              Authorization: 'Bearer secret',
              Referer: 'https://other.example',
            },
          },
        },
        subtitles: [
          { id: 'pt', lang: 'por', label: 'Português', url: 'https://cdn.example.org/pt.vtt' },
          { id: 'bad-http', lang: 'eng', url: 'http://cdn.example.org/en.vtt' },
          { id: 'bad-ssrf', lang: 'spa', url: 'https://127.0.0.1/es.vtt' },
        ],
      },
      0,
    );

    expect(hls.blockedReason).toBeNull();
    expect(hls.url).toBe('https://cdn.example.org/live/master.m3u8');
    expect(hls.mimeType).toBe('application/x-mpegURL');
    expect(hls.ignoredProxyHeaders).toBe(true);
    expect(hls.bingeGroup).toBe('grp-01');
    expect(hls.description).toBe('Dublado • 1080p');
    expect(hls.subtitles).toEqual([
      { id: 'pt', lang: 'por', label: 'Português', url: 'https://cdn.example.org/pt.vtt' },
    ]);
    expect('proxyHeaders' in hls).toBe(false);

    expect(classifyStremioStream({ url: 'https://cdn.example.org/movie.mp4' }, 1).mimeType).toBe(
      'video/mp4',
    );
    expect(classifyStremioStream({ url: 'https://cdn.example.org/movie.webm' }, 2).mimeType).toBe(
      'video/webm',
    );
    expect(classifyStremioStream({ url: 'https://cdn.example.org/seg.ts' }, 3).mimeType).toBe(
      'video/mp2t',
    );

    const ext = classifyStremioStream({ externalUrl: 'https://portal.example.org/watch' }, 4);
    expect(ext.blockedReason).toBeNull();
    expect(ext.externalUrl).toBe('https://portal.example.org/watch');

    const yt = classifyStremioStream({ ytId: 'dQw4w9WgXcQ' }, 5);
    expect(yt.blockedReason).toBeNull();
    expect(yt.ytId).toBe('dQw4w9WgXcQ');

    const badYt = classifyStremioStream({ ytId: '../../evil<script>' }, 6);
    expect(badYt.ytId).toBeNull();
    expect(badYt.blockedReason).toBe(BLOCKED_STREAM_REASONS.INVALID_YT_ID);
  });
});

describe('stremioAddonAdapter', () => {
  it('suporta resources como strings e objetos com types e idPrefixes', () => {
    expect(hasResource(SAMPLE_MANIFEST, 'catalog', 'movie')).toBe(true);
    expect(hasResource(SAMPLE_MANIFEST, 'catalog', 'tv')).toBe(false);
    expect(hasResource(SAMPLE_MANIFEST, 'meta', 'series', 'tt123456')).toBe(true);
    expect(hasResource(SAMPLE_MANIFEST, 'meta', 'series', 'ex:custom-1')).toBe(true);
    expect(hasResource(SAMPLE_MANIFEST, 'stream', 'movie', 'other:999')).toBe(false);
  });

  it('codifica search, genre e skip na URL do catálogo e aplica heurística hasMore', async () => {
    const built = buildCatalogUrl('https://addon.example.org/cfg-ptbr-1080p', {
      type: 'movie',
      catalogId: 'filmes-ptbr',
      search: 'ação & aventura',
      genre: 'Ficção Científica',
      skip: 20,
    });
    expect(built).toBe(
      'https://addon.example.org/cfg-ptbr-1080p/catalog/movie/filmes-ptbr/search=a%C3%A7%C3%A3o%20%26%20aventura&genre=Fic%C3%A7%C3%A3o%20Cient%C3%ADfica&skip=20.json',
    );

    const metas = Array.from({ length: 20 }, (_, i) => ({
      id: `tt000${i}`,
      type: 'movie',
      name: `Filme ${i + 1}`,
      poster: i === 0 ? 'http://insecure.example.org/p.jpg' : `https://cdn.example.org/p${i}.jpg`,
    }));

    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(makeJsonResponse({ metas }));
    const adapter = createStremioAddonAdapter({ fetchImpl });
    const page = await adapter.getCatalog(makeInstalledAddon(), {
      type: 'movie',
      catalogId: 'filmes-ptbr',
      search: 'ação & aventura',
      genre: 'Ficção Científica',
      skip: 20,
    });

    expect(fetchImpl).toHaveBeenCalledWith(built, expect.objectContaining({ credentials: 'omit' }));
    expect(page.metas).toHaveLength(20);
    expect(page.metas[0]?.poster).toBeNull();
    expect(page.skip).toBe(20);
    expect(page.hasMore).toBe(true);
  });

  it('ordena episódios em meta suportando tt123:1:1 e idPrefixes arbitrários', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        meta: {
          id: 'tt123',
          type: 'series',
          name: 'Série Teste',
          videos: [
            { id: 'tt123:2:1', title: 'T2E1' },
            { id: 'tt123:1:2', title: 'T1E2' },
            { id: 'ex:custom:1:1', title: 'T1E1', season: 1, episode: 1 },
          ],
        },
      }),
    );

    const adapter = createStremioAddonAdapter({ fetchImpl });
    const detail = await adapter.getMeta(makeInstalledAddon(), 'series', 'tt123');
    expect(detail?.videos?.map((v) => `${v.season}:${v.episode}`)).toEqual(['1:1', '1:2', '2:1']);
  });

  it('retorna candidatos válidos e bloqueados em getStreams', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        streams: [
          { name: 'HLS Seguro', url: 'https://cdn.example.org/ep1.m3u8' },
          { name: 'Torrent P2P', infoHash: 'abcdef1234567890' },
          { name: 'HTTP Inseguro', url: 'http://cdn.example.org/ep1.mp4' },
        ],
      }),
    );

    const adapter = createStremioAddonAdapter({ fetchImpl });
    const streams = await adapter.getStreams(makeInstalledAddon(), 'series', 'tt123:1:1');
    expect(streams).toHaveLength(3);
    expect(streams[0]?.blockedReason).toBeNull();
    expect(streams[1]?.blockedReason).toBe(BLOCKED_STREAM_REASONS.P2P_TORRENT_BLOCKED);
    expect(streams[2]?.blockedReason).toBe(BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL);
  });

  it('mapeia erros HTTP 404/500, timeout, CORS, manifesto inválido e recurso não suportado', async () => {
    const notFoundFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(makeJsonResponse({}, 404));
    await expect(
      createStremioAddonAdapter({ fetchImpl: notFoundFetch }).fetchManifest(
        'https://addon.example.org/manifest.json',
      ),
    ).rejects.toMatchObject({ code: 'HTTP_ERROR', httpStatus: 404 });

    const serverErrFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(makeJsonResponse({}, 500));
    await expect(
      createStremioAddonAdapter({ fetchImpl: serverErrFetch }).fetchManifest(
        'https://addon.example.org/manifest.json',
      ),
    ).rejects.toMatchObject({ code: 'HTTP_ERROR', httpStatus: 500 });

    const invalidManifestFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(makeJsonResponse({ name: 'Sem ID' }));
    await expect(
      createStremioAddonAdapter({ fetchImpl: invalidManifestFetch }).fetchManifest(
        'https://addon.example.org/manifest.json',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_MANIFEST_SCHEMA' });

    const invalidCatalogFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(makeJsonResponse({ wrong: [] }));
    await expect(
      createStremioAddonAdapter({ fetchImpl: invalidCatalogFetch }).getCatalog(
        makeInstalledAddon(),
        { type: 'movie', catalogId: 'filmes-ptbr' },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE_SCHEMA' });

    const corsFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(
      createStremioAddonAdapter({ fetchImpl: corsFetch }).fetchManifest(
        'https://addon.example.org/manifest.json',
      ),
    ).rejects.toMatchObject({ code: 'CORS_BLOCKED' });

    const timeoutFetch = vi.fn<typeof fetch>().mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );
    await expect(
      createStremioAddonAdapter({ fetchImpl: timeoutFetch, timeoutMs: 100 }).fetchManifest(
        'https://addon.example.org/manifest.json',
      ),
    ).rejects.toMatchObject({ code: 'NETWORK_TIMEOUT' });

    await expect(
      createStremioAddonAdapter({ fetchImpl: notFoundFetch }).getCatalog(makeInstalledAddon(), {
        type: 'tv',
        catalogId: 'live',
      }),
    ).rejects.toMatchObject({ code: 'RESOURCE_NOT_SUPPORTED' });
  });
});

describe('addonStorage e addonRegistry', () => {
  it('salva e carrega addons instalados com tolerância a JSON corrompido', () => {
    const storage = createMemoryStorage();
    expect(loadInstalledAddons(storage)).toEqual([]);

    const addon = makeInstalledAddon();
    expect(saveInstalledAddons([addon], storage)).toBe(true);
    expect(storage.getItem(INSTALLED_ADDONS_STORAGE_KEY)).toBeTruthy();
    expect(loadInstalledAddons(storage)).toEqual([addon]);

    storage.setItem(INSTALLED_ADDONS_STORAGE_KEY, '{invalid-json');
    expect(loadInstalledAddons(storage)).toEqual([]);
    expect(loadInstalledAddons(null)).toEqual([]);
    expect(saveInstalledAddons([addon], null)).toBe(false);
  });

  it('exige consentimento explícito em installStremioAddon e suporta toggle/remove/refresh', async () => {
    await expect(
      installStremioAddon('https://addon.example.org/manifest.json', {
        userAuthorized: false,
      }),
    ).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' });

    const adapter = {
      fetchManifest: vi.fn().mockResolvedValue(SAMPLE_MANIFEST),
      getCatalog: vi.fn(),
      getMeta: vi.fn(),
      getStreams: vi.fn(),
    };

    const installed = await installStremioAddon(
      'stremio://addon.example.org/cfg-ptbr/manifest.json',
      {
        userAuthorized: true,
        adapter,
        nowIso: '2027-01-02T00:00:00.000Z',
      },
    );

    expect(installed.id).toBe(SAMPLE_MANIFEST.id);
    expect(installed.manifestUrl).toBe('https://addon.example.org/cfg-ptbr/manifest.json');
    expect(installed.baseUrl).toBe('https://addon.example.org/cfg-ptbr');
    expect(installed.enabled).toBe(true);

    const toggled = toggleInstalledAddon([installed], installed.id);
    expect(toggled[0]?.enabled).toBe(false);

    const removed = removeInstalledAddon(toggled, installed.id);
    expect(removed).toHaveLength(0);

    const failingAdapter = {
      ...adapter,
      fetchManifest: vi.fn().mockRejectedValue(
        new StremioAddonAdapterError({
          code: 'HTTP_ERROR',
          message: 'Falha 503',
          httpStatus: 503,
        }),
      ),
    };
    const refreshed = await refreshInstalledAddon(installed, {
      adapter: failingAdapter,
      nowIso: '2027-01-02T01:00:00.000Z',
    });
    expect(refreshed.manifest).toEqual(installed.manifest);
    expect(refreshed.lastError?.code).toBe('HTTP_ERROR');
    expect(refreshed.lastError?.httpStatus).toBe(503);
  });

  it('gera IDs namespaced no CatalogProvider e filtra streams bloqueados em resolveSources', async () => {
    expect(normalizeAddonKind('novelas')).toBe('series');
    expect(normalizeAddonKind('anime')).toBe('anime');
    expect(normalizeAddonKind('tv')).toBe('live');

    const addon = makeInstalledAddon();
    const adapter = createStremioAddonAdapter({
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          makeJsonResponse({
            metas: [{ id: 'ex:movie-1', type: 'movie', name: 'Filme Exemplo' }],
          }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse({
            meta: {
              id: 'ex:series-1',
              type: 'series',
              name: 'Série Exemplo',
              videos: [{ id: 'ex:series-1:1:2', season: 1, episode: 2, title: 'Ep 2', runtime: '45 min' }],
            },
          }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse({
            meta: {
              id: 'ex:series-1',
              type: 'series',
              name: 'Série Exemplo',
              videos: [{ id: 'ex:series-1:1:2', season: 1, episode: 2, title: 'Ep 2', runtime: '45 min' }],
            },
          }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse({
            streams: [
              { name: 'Torrent', infoHash: 'abc123' },
              { name: 'MP4 Direto', url: 'https://cdn.example.org/ep2.mp4' },
            ],
          }),
        ),
    });

    const provider = createAddonCatalogProvider(addon, adapter);
    const items = await provider.listItems({ kind: 'movie' });
    expect(items[0]?.id).toBe('addon:org.example.ptbr-catalog:movie:ex:movie-1');

    const details = await provider.getDetails!(
      'addon:org.example.ptbr-catalog:series:ex:series-1',
    );
    expect(details?.episodes?.[0]?.id).toBe(
      'addon:org.example.ptbr-catalog:episode:ex:series-1:s1:e2',
    );
    expect(details?.episodes?.[0]?.runtimeMinutes).toBe(45);

    const sources = await provider.resolveSources!(
      'addon:org.example.ptbr-catalog:series:ex:series-1',
      'addon:org.example.ptbr-catalog:episode:ex:series-1:s1:e2',
    );
    expect(sources).toHaveLength(1);
    expect(sources[0]?.kind).toBe('direct-mp4');
    expect(sources[0]?.sourceType).toBe('addon_stream');

    const media = addonMetaToMediaItem(addon, { id: 'ex:1', type: 'movie', name: 'Teste' });
    expect(media.id).toBe('addon:org.example.ptbr-catalog:movie:ex:1');
    expect(
      addonStreamToPlaybackSource(
        addon,
        { id: 'blk', url: null, blockedReason: 'P2P_TORRENT_BLOCKED' },
        false,
      ),
    ).toBeNull();
  });
});

describe('sampleStremioFixture e createHybridStremioAdapter', () => {
  it('expõe filmes em domínio público, série Sinais do Sul (2T/4E) e anime Horizonte Ciano (1T/2E)', async () => {
    expect(SAMPLE_PUBLIC_DOMAIN_ADDON.isFixture).toBe(true);
    expect(SAMPLE_ADDON_CATALOG_ITEMS.filter((i) => i.type === 'movie').length).toBeGreaterThanOrEqual(
      3,
    );
    expect(SAMPLE_ADDON_META_MAP['vito-ser:sinais-do-sul']?.videos).toHaveLength(4);
    expect(SAMPLE_ADDON_META_MAP['vito-ani:horizonte-ciano']?.videos).toHaveLength(2);

    const fixture = createFixtureStremioAdapter();
    const searchPage = await fixture.getCatalog(SAMPLE_PUBLIC_DOMAIN_ADDON, {
      type: 'series',
      catalogId: 'vito-originals-series',
      search: 'Sinais',
    });
    expect(searchPage.metas.map((m) => m.name)).toEqual(['Sinais do Sul']);

    const provider = createAddonCatalogProvider(SAMPLE_PUBLIC_DOMAIN_ADDON, fixture);
    const details = await provider.getDetails!(
      'addon:br.vito.public-domain-fixture:series:vito-ser:sinais-do-sul',
    );
    expect(details?.episodes).toHaveLength(4);

    const epSources = await provider.resolveSources!(
      details!.id,
      details!.episodes![0]!.id,
    );
    expect(epSources[0]?.url).toBe('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
  });

  it('roteia fixture localmente e addons externos via rede no adaptador híbrido', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(makeJsonResponse(SAMPLE_MANIFEST));
    const hybrid = createHybridStremioAdapter({ fetchImpl });

    const fixtureManifest = await hybrid.fetchManifest(SAMPLE_PUBLIC_DOMAIN_ADDON.manifestUrl);
    expect(fixtureManifest.id).toBe(SAMPLE_PUBLIC_DOMAIN_ADDON.id);
    expect(fetchImpl).not.toHaveBeenCalled();

    const remoteManifest = await hybrid.fetchManifest('https://addon.example.org/manifest.json');
    expect(remoteManifest.id).toBe(SAMPLE_MANIFEST.id);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
