import { describe, expect, it, vi } from 'vitest';
import vodCatalogRaw from '../../../data/vod.authorized.json';
import {
  AUTHORIZED_MEDIA_SOURCES_SUMMARY,
  FENIXFLIX_PROTOCOL_EVALUATION,
  OFFICIAL_ADDON_PRESETS,
  addonStreamToPlaybackSource,
  classifyStremioStream,
  normalizeAndValidateManifestUrl,
  normalizeAddonKind,
  BLOCKED_STREAM_REASONS,
} from '../src/addons/index.js';
import {
  ALLOWED_IA_COLLECTIONS,
  AUTHORIZED_VOD_PROVIDER_ID,
  authorizedVodToCatalogItem,
  authorizedVodToMediaItem,
  buildAuthorizedVodApprovedOrigins,
  buildAuthorizedVodItemFromIaMetadata,
  buildInternetArchiveSearchUrl,
  extractInternetArchiveMp4Sources,
  extractInternetArchiveSubtitles,
  getAuthorizedVodCatalogItems,
  getAuthorizedVodEpisodePlaybackSources,
  getAuthorizedVodMediaItems,
  isSafeArchiveHttpsUrl,
  isSafePublicVodHttpsUrl,
  loadAuthorizedVodCatalog,
  resolveInternetArchiveItem,
  searchInternetArchiveVod,
  type AuthorizedVodCatalogDocument,
} from '../src/vod/index.js';

function makeJsonResponse(body: unknown, status = 200, url = ''): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    json: async () => body,
  } as unknown as Response;
}

describe('data/vod.authorized.json e authorizedVodCatalog', () => {
  const doc = vodCatalogRaw as unknown as AuthorizedVodCatalogDocument;
  const items = loadAuthorizedVodCatalog(doc);

  it('atende ao schema R09 com filmes, filmes abertos, documentários, séries e animações reais', () => {
    expect(doc.schemaVersion).toBe('1.0.0');
    expect(items.length).toBeGreaterThanOrEqual(16);

    const featureAndOpenMovies = items.filter(
      (i) => i.kind === 'movie' && (i.contentCategory === 'feature_film' || i.contentCategory === 'open_movie'),
    );
    const docs = items.filter((i) => i.contentCategory === 'documentary');
    const series = items.filter((i) => i.kind === 'series');
    const animations = items.filter((i) => i.kind === 'anime');

    expect(featureAndOpenMovies.length).toBeGreaterThanOrEqual(8);
    expect(docs.length).toBeGreaterThanOrEqual(2);
    expect(series.length).toBeGreaterThanOrEqual(2);
    expect(animations.length).toBeGreaterThanOrEqual(2);

    const totalEpisodes = items.reduce((acc, item) => acc + item.episodes.length, 0);
    expect(totalEpisodes).toBeGreaterThanOrEqual(12);
  });

  it('contém exclusivamente URLs HTTPS públicas, sem P2P/HTTP/SSRF nem addons não autorizados', () => {
    const serialized = JSON.stringify(doc).toLowerCase();
    expect(serialized).not.toContain('fenixflix');
    expect(serialized).not.toContain('magnet:');
    expect(serialized).not.toContain('acestream:');
    expect(serialized).not.toContain('infohash');

    const ids = new Set<string>();
    for (const item of items) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(item.description?.trim().length).toBeGreaterThan(20);
      expect(item.genres.length).toBeGreaterThan(0);
      expect(item.license.trim().length).toBeGreaterThan(0);
      expect(item.authorizationNote.trim().length).toBeGreaterThan(10);
      expect(isSafePublicVodHttpsUrl(item.posterUrl)).toBe(true);

      for (const src of item.sources) {
        expect(isSafePublicVodHttpsUrl(src.url)).toBe(true);
        expect(src.kind === 'direct-mp4' || src.kind === 'direct-hls').toBe(true);
      }
      for (const sub of item.subtitles) {
        expect(isSafePublicVodHttpsUrl(sub.url)).toBe(true);
      }
      for (const ep of item.episodes) {
        expect(ids.has(ep.id)).toBe(false);
        ids.add(ep.id);
        expect(ep.sources.length).toBeGreaterThan(0);
        if (ep.thumbnailUrl) expect(isSafePublicVodHttpsUrl(ep.thumbnailUrl)).toBe(true);
        for (const src of ep.sources) {
          expect(isSafePublicVodHttpsUrl(src.url)).toBe(true);
        }
        for (const sub of ep.subtitles ?? []) {
          expect(isSafePublicVodHttpsUrl(sub.url)).toBe(true);
        }
      }
    }
  });

  it('converte para MediaItem, CatalogItem e PlaybackSource preservando licença, áudio e legendas', () => {
    const withSubtitles = items.find((i) => i.kind === 'movie' && i.subtitles.length > 0);
    expect(withSubtitles).toBeDefined();

    const media = authorizedVodToMediaItem(withSubtitles!);
    expect(media.isPlayableInApp).toBe(true);
    expect(media.providerKind).toBe('builtin_catalog');
    expect(media.accessStatus).toBe('approved_direct');
    expect(media.license).toBe(withSubtitles!.license);
    expect(media.authorizationNote).toBe(withSubtitles!.authorizationNote);
    expect(media.subtitles?.length).toBeGreaterThan(0);
    expect(media.playbackSources?.[0]?.sourceType).toBe('addon_stream');
    expect(media.playbackSources?.[0]?.subtitles?.length).toBeGreaterThan(0);

    const catalogItem = authorizedVodToCatalogItem(withSubtitles!);
    expect(catalogItem.healthStatus).toBe('verified_playback');
    expect(catalogItem.posterUrl).toBe(withSubtitles!.posterUrl);

    const firstSeries = items.find((i) => i.episodes.length > 0)!;
    const epSources = getAuthorizedVodEpisodePlaybackSources(firstSeries, firstSeries.episodes[0]!.id);
    expect(epSources.length).toBeGreaterThan(0);
    expect(epSources[0]?.license).toBe(firstSeries.license);
    expect(epSources[0]?.sourceType).toBe('addon_stream');

    expect(getAuthorizedVodCatalogItems('series').length).toBeGreaterThanOrEqual(2);
    expect(getAuthorizedVodMediaItems('anime').length).toBeGreaterThanOrEqual(2);

    const origins = buildAuthorizedVodApprovedOrigins(items);
    expect(origins.length).toBeGreaterThanOrEqual(items.length);
    for (const o of origins) {
      expect(o.allowedOrigins.every((origin) => origin.startsWith('https://'))).toBe(true);
    }
  });
});

describe('internetArchiveProvider', () => {
  it('restringe a busca às coleções abertas aprovadas e valida apenas hosts HTTPS archive.org', () => {
    const url = buildInternetArchiveSearchUrl('sherlock (holmes) "1954"', { rows: 10 });
    expect(url).toBeTruthy();
    const parsed = new URL(url!);
    expect(parsed.origin).toBe('https://archive.org');
    const q = parsed.searchParams.get('q') ?? '';
    expect(q).toContain('mediatype:movies');
    for (const col of ALLOWED_IA_COLLECTIONS) {
      expect(q).toContain(col);
    }
    expect(q).not.toContain('"');

    expect(isSafeArchiveHttpsUrl('https://archive.org/metadata/Sintel')).toBe(true);
    expect(isSafeArchiveHttpsUrl('https://dn720709.ca.archive.org/0/items/Sintel/sintel.mp4')).toBe(true);
    expect(isSafeArchiveHttpsUrl('http://archive.org/metadata/Sintel')).toBe(false);
    expect(isSafeArchiveHttpsUrl('https://archive.org.evil.example/metadata/Sintel')).toBe(false);
    expect(isSafeArchiveHttpsUrl('https://127.0.0.1/metadata/Sintel')).toBe(false);
    expect(isSafeArchiveHttpsUrl('https://192.168.1.5/metadata/Sintel')).toBe(false);
    expect(isSafeArchiveHttpsUrl('https://user:pass@archive.org/metadata/Sintel')).toBe(false);
  });

  it('seleciona MP4 H.264 / .ia.mp4 e ordena legendas priorizando PT-BR antes de EN', () => {
    const files = [
      { name: 'movie_sample.mp4', format: 'MPEG4', height: 720, size: 10_000_000 },
      { name: 'movie_512kb.mp4', format: '512Kb MPEG4', height: 240, size: 100_000_000 },
      { name: 'movie.ia.mp4', format: 'h.264 IA', height: 720, size: 400_000_000 },
      { name: 'movie.fr.srt', format: 'SubRip' },
      { name: 'movie.en.vtt', format: 'Web Video Text Tracks' },
      { name: 'movie.en.srt', format: 'SubRip' },
      { name: 'movie.pt-BR.srt', format: 'SubRip' },
      { name: 'movie.pt.vtt', format: 'Web Video Text Tracks' },
    ];

    const mp4s = extractInternetArchiveMp4Sources('demo_item', files, ['en']);
    expect(mp4s[0]?.url).toContain('movie.ia.mp4');
    expect(mp4s.some((m) => m.url.includes('sample'))).toBe(false);

    const subs = extractInternetArchiveSubtitles('demo_item', files);
    expect(subs.map((s) => `${s.lang}:${s.label}`)).toEqual([
      'pt-BR:Português (WebVTT)',
      'pt-BR:Português (SRT)',
      'en:Inglês (WebVTT)',
      'en:Inglês (SRT)',
      'fr:Francês (SRT)',
    ]);
  });

  it('faz busca e resolução ao vivo com mock de fetch e fallback gracioso offline', async () => {
    const searchFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        response: {
          numFound: 1,
          docs: [
            {
              identifier: 'Sintel',
              title: 'Sintel',
              description: '<p>Curta aberto da Blender Foundation.</p>',
              year: '2010',
              collection: ['opensource_movies'],
              licenseurl: 'https://creativecommons.org/licenses/by/3.0/',
              language: 'eng',
            },
          ],
        },
      }),
    );

    const searchRes = await searchInternetArchiveVod('Sintel', { fetchImpl: searchFetch });
    expect(searchRes.ok).toBe(true);
    expect(searchRes.items[0]?.providerId).toBe(AUTHORIZED_VOD_PROVIDER_ID);
    expect(searchRes.items[0]?.license).toBe('CC-BY 3.0');
    expect(searchRes.items[0]?.description).toBe('Curta aberto da Blender Foundation.');

    const metaFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        metadata: {
          title: 'Sintel',
          year: '2010',
          licenseurl: 'https://creativecommons.org/licenses/by/3.0/',
          collection: ['opensource_movies'],
          language: 'eng',
        },
        files: [
          { name: 'sintel.mp4', format: 'h.264', height: 720, size: 120_000_000 },
          { name: 'sintel.pt.vtt', format: 'Web Video Text Tracks' },
        ],
      }),
    );

    const resolved = await resolveInternetArchiveItem('Sintel', { fetchImpl: metaFetch });
    expect(resolved.ok).toBe(true);
    expect(resolved.sources[0]?.url).toBe('https://archive.org/download/Sintel/sintel.mp4');
    expect(resolved.subtitles[0]?.lang).toBe('pt-BR');
    expect(resolved.posterUrl).toBe('https://archive.org/services/img/Sintel');

    // Offline graceful fallback
    const offlineFetch = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('offline'));
    const offlineRes = await searchInternetArchiveVod('Charade', { fetchImpl: offlineFetch });
    expect(offlineRes.ok).toBe(false);
    expect(offlineRes.offline).toBe(true);
    expect(offlineRes.items).toEqual([]);

    // Bloqueia path traversal em identificador
    const invalidIdRes = await resolveInternetArchiveItem('../etc/passwd');
    expect(invalidIdRes.ok).toBe(false);
    expect(invalidIdRes.errorCode).toBe('INVALID_IDENTIFIER');

    // Bloqueia redirecionamento fora de archive.org
    const badRedirectFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(makeJsonResponse({}, 200, 'https://evil.example/metadata/Sintel'));
    const badRedirectRes = await resolveInternetArchiveItem('Sintel', { fetchImpl: badRedirectFetch });
    expect(badRedirectRes.ok).toBe(false);
    expect(badRedirectRes.errorCode).toBe('INVALID_URL');

    expect(buildAuthorizedVodItemFromIaMetadata('bad/id', {})).toBeNull();
  });
});

describe('Presets oficiais e compatibilidade estrutural FenixFlix', () => {
  it('mantém apenas presets oficiais sem streams e sem embutir FenixFlix', () => {
    expect(OFFICIAL_ADDON_PRESETS.some((p) => p.id === 'com.linvo.cinemeta')).toBe(true);
    for (const preset of OFFICIAL_ADDON_PRESETS) {
      expect(preset.providesStreams).toBe(false);
      expect(preset.consentRequired).toBe(true);
      expect(preset.manifestUrl.startsWith('https://')).toBe(true);
      expect(preset.manifestUrl.toLowerCase()).not.toContain('fenixflix');
    }

    expect(AUTHORIZED_MEDIA_SOURCES_SUMMARY.length).toBeGreaterThanOrEqual(5);
    expect(FENIXFLIX_PROTOCOL_EVALUATION.embedded).toBe(false);
    expect(FENIXFLIX_PROTOCOL_EVALUATION.recommended).toBe(false);
    expect(FENIXFLIX_PROTOCOL_EVALUATION.distributionAuthorized).toBe(false);
    expect(FENIXFLIX_PROTOCOL_EVALUATION.classification).toBe('structural_protocol_reference_only');
  });

  it('normaliza tipos PT-BR (novelas, doramas, anime) e mantém segurança contra proxyHeaders/P2P', () => {
    expect(normalizeAddonKind('novelas')).toBe('series');
    expect(normalizeAddonKind('novela')).toBe('series');
    expect(normalizeAddonKind('telenovelas')).toBe('series');
    expect(normalizeAddonKind('dorama')).toBe('series');
    expect(normalizeAddonKind('doramas')).toBe('series');
    expect(normalizeAddonKind('asian drama')).toBe('series');
    expect(normalizeAddonKind('k-drama')).toBe('series');
    expect(normalizeAddonKind('animes')).toBe('anime');
    expect(normalizeAddonKind('canais')).toBe('live');

    const cfgManifest = normalizeAndValidateManifestUrl(
      'stremio://structural-test.example.org/ptbr-1080p-dub/manifest.json',
    );
    expect(cfgManifest.ok).toBe(true);
    if (cfgManifest.ok) {
      expect(cfgManifest.baseUrl).toBe('https://structural-test.example.org/ptbr-1080p-dub');
    }

    const candidate = classifyStremioStream(
      {
        name: 'Fenix Structural Test • 1080p PT-BR Dublado',
        url: 'https://cdn.example.org/novela/ep1.m3u8',
        behaviorHints: {
          proxyHeaders: {
            request: {
              Cookie: 'sid=secret',
              Referer: 'https://other.example',
              Authorization: 'Bearer token',
            },
          },
        },
        subtitles: [
          { id: 'pt', lang: 'pt-BR', label: 'Português', url: 'https://cdn.example.org/pt.vtt' },
          { id: 'bad', lang: 'en', url: 'http://insecure.example/en.vtt' },
        ],
      },
      0,
    );
    expect(candidate.blockedReason).toBeNull();
    expect(candidate.ignoredProxyHeaders).toBe(true);
    expect(candidate.subtitles).toHaveLength(1);

    const playbackSource = addonStreamToPlaybackSource(
      {
        id: 'org.example.structural',
        manifestUrl: 'https://structural-test.example.org/manifest.json',
        baseUrl: 'https://structural-test.example.org',
        manifest: {
          id: 'org.example.structural',
          version: '1.0.0',
          name: 'Structural Test',
          types: ['movie', 'series', 'anime', 'novelas', 'doramas'],
          resources: ['catalog', 'meta', 'stream'],
          catalogs: [],
        },
        enabled: true,
        installedAt: '2027-01-02T00:00:00.000Z',
        userAuthorizedAt: '2027-01-02T00:00:00.000Z',
      },
      candidate,
      false,
    );
    expect(playbackSource?.quality).toBe('1080p');
    expect(playbackSource?.audioLanguages).toContain('pt-BR');
    expect(playbackSource?.subtitles).toHaveLength(1);

    const blockedP2p = classifyStremioStream({ infoHash: '0123456789abcdef' }, 1);
    expect(blockedP2p.blockedReason).toBe(BLOCKED_STREAM_REASONS.P2P_TORRENT_BLOCKED);
    const blockedHttp = classifyStremioStream({ url: 'http://cdn.example.org/ep1.mp4' }, 2);
    expect(blockedHttp.blockedReason).toBe(BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL);
  });
});
