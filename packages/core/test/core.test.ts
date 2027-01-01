import { describe, expect, it } from 'vitest';
import metaRaw from '../../../data/catalog.metadata.json';
import playbackRaw from '../../../data/playback.approved.json';
import restrictedRaw from '../../../data/catalog.restricted.json';
import epgRaw from '../../../data/epg.br.json';
import {
  buildApprovedOrigins,
  composeCatalog,
  extractCountries,
  extractLanguages,
  parseHttpsM3u,
  parseUserM3uPlaylist,
  validateStreamUrl,
  type EpgDocument,
  type MetadataDocument,
  type PlaybackApprovedDocument,
  type RestrictedDocument,
} from '../src/index.js';

describe('Vito IPTV Core R04 — Catálogo Separado, Playlists Particulares e Segurança', () => {
  const catalog = composeCatalog(
    metaRaw as MetadataDocument,
    playbackRaw as PlaybackApprovedDocument,
    restrictedRaw as RestrictedDocument,
    epgRaw as EpgDocument,
  );
  const allowlist = buildApprovedOrigins(catalog);

  it('compõe catálogo integrado com 3 eixos de status e permite extração por país e idioma', () => {
    expect(catalog.length).toBeGreaterThanOrEqual(40);
    expect(allowlist.length).toBeGreaterThanOrEqual(2);
    expect(extractCountries(catalog)).toContain('BR');
    expect(extractLanguages(catalog)).toContain('por');
    const sportv = catalog.find((c) => c.channelId === 'sportv');
    expect(sportv?.authStatus).toBe('subscription_required');
  });

  it('garante ausência de URLs .m3u8 em catalog.restricted.json', () => {
    expect(JSON.stringify(restrictedRaw).includes('.m3u8')).toBe(false);
  });

  it('bloqueia HTTP, hosts privados/SSRF e origens fora da allowlist no catálogo integrado', () => {
    const httpRes = validateStreamUrl('tv-camara', 'http://stream3.camara.gov.br/tv1/manifest.m3u8', allowlist, 'builtin_catalog');
    expect(httpRes.ok).toBe(false);
    if (!httpRes.ok) expect(httpRes.error.code).toBe('CLEARTEXT_BLOCKED');

    const ssrfRes = validateStreamUrl('pl-1', 'https://192.168.0.10/live.m3u8', allowlist, 'user_playlist');
    expect(ssrfRes.ok).toBe(false);
    if (!ssrfRes.ok) expect(ssrfRes.error.code).toBe('PRIVATE_NETWORK_BLOCKED');

    const unauthRes = validateStreamUrl('tv-camara', 'https://evil.example/live.m3u8', allowlist, 'builtin_catalog');
    expect(unauthRes.ok).toBe(false);
    if (!unauthRes.ok) expect(unauthRes.error.code).toBe('UNAUTHORIZED_ORIGIN');

    const userOk = validateStreamUrl('pl-1', 'https://cdn.operadora.example/live.m3u8', allowlist, 'user_playlist');
    expect(userOk.ok).toBe(true);
  });

  it('importa playlist particular M3U/M3U8 preservando metadados e descartando HTTP/SSRF/#EXTVLCOPT', () => {
    const raw = [
      '#EXTM3U',
      '#EXTINF:-1 tvg-id="Canal1" tvg-country="BR" tvg-language="por" group-title="Notícias",Canal Seguro',
      '#EXTVLCOPT:http-user-agent=CustomUA',
      'https://cdn.exemplo.com/live/index.m3u8',
      '#EXTINF:-1 group-title="Inseguro",Canal HTTP',
      'http://inseguro.exemplo.com/live.m3u8',
      '#EXTINF:-1 group-title="Local",Canal Loopback',
      'https://127.0.0.1/live.m3u8',
    ].join('\n');

    const parsed = parseUserM3uPlaylist(raw, 'minha-lista', 'Minha Operadora');
    expect(parsed.accepted.length).toBe(1);
    expect(parsed.accepted[0]?.sourceType).toBe('user_playlist');
    expect(parsed.accepted[0]?.category).toBe('Notícias');
    expect(parsed.accepted[0]?.country).toBe('BR');
    expect(parsed.rejectedInsecureCount).toBe(1);
    expect(parsed.rejectedPrivateHostCount).toBe(1);
    expect(parsed.ignoredHeaderDirectivesCount).toBe(1);
    const duplicates = parseUserM3uPlaylist('#EXTM3U\n#EXTINF:-1,Same\nhttps://cdn.example/same.m3u8\n#EXTINF:-1,Same again\nhttps://cdn.example/same.m3u8', 'dup', 'Duplicates');
    expect(duplicates.accepted).toHaveLength(1);
    expect(duplicates.duplicateCount).toBe(1);
    expect(() => parseUserM3uPlaylist('x'.repeat(2_000_001), 'large', 'Large')).toThrow();

    const labParsed = parseHttpsM3u(raw, 'lab');
    expect(labParsed.accepted[0]?.streamUrl).toBeNull();
  });
});
