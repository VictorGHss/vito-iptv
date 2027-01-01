import { describe, expect, it } from 'vitest';
import catalogRaw from '../../../data/catalog.json';
import {
  buildApprovedOrigins,
  extractCategories,
  parseHttpsM3u,
  validateStreamUrl,
  type CatalogDocument,
} from '../src/index.js';

const catalog = catalogRaw as CatalogDocument;

describe('Vito IPTV Core R03 — Catálogo, Governança e Segurança', () => {
  it('mantém catálogo deduplicado e inclui apenas sinais authorized_direct na allowlist', () => {
    const ids = catalog.channels.map((c) => c.channelId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(catalog.channels.length).toBe(42);

    const allowlist = buildApprovedOrigins(catalog.channels);
    const directCount = catalog.channels.filter((c) => c.accessStatus === 'authorized_direct').length;
    expect(allowlist.length).toBe(directCount);
    expect(allowlist.some((a) => a.channelId === 'tv-camara')).toBe(true);
    expect(allowlist.some((a) => a.channelId === 'rpc-tv-curitiba')).toBe(false);
    expect(allowlist.some((a) => a.channelId === 'cazetv')).toBe(false);
  });

  it('bloqueia HTTP cleartext e origens fora da allowlist autorizada', () => {
    const allowlist = buildApprovedOrigins(catalog.channels);

    const ok = validateStreamUrl(
      'tv-camara',
      'https://stream3.camara.gov.br/tv1/manifest.m3u8',
      allowlist,
    );
    expect(ok.ok).toBe(true);

    const insecure = validateStreamUrl(
      'tv-camara',
      'http://stream3.camara.gov.br/tv1/manifest.m3u8',
      allowlist,
    );
    expect(insecure.ok).toBe(false);
    if (!insecure.ok) expect(insecure.error.code).toBe('CLEARTEXT_BLOCKED');

    const unapproved = validateStreamUrl(
      'tv-camara',
      'https://evil.example.com/fake.m3u8',
      allowlist,
    );
    expect(unapproved.ok).toBe(false);
    if (!unapproved.ok) expect(unapproved.error.code).toBe('UNAUTHORIZED_ORIGIN');
  });

  it('isola parser M3U do laboratório sem promover entradas para authorized_direct', () => {
    const sample = [
      '#EXTM3U',
      '#EXTINF:-1 group-title="Teste",Canal HTTPS',
      'https://example.org/live.m3u8',
      '#EXTINF:-1 group-title="Teste",Canal HTTP Inseguro',
      'http://insecure.example.org/live.m3u8',
      'url-invalida',
    ].join('\n');

    const parsed = parseHttpsM3u(sample, 'lab-test');
    expect(parsed.accepted.length).toBe(1);
    expect(parsed.accepted[0].accessStatus).toBe('official_site_only');
    expect(parsed.accepted[0].playbackMode).toBe('none');
    expect(parsed.rejectedInsecureCount).toBe(1);
    expect(parsed.rejectedInvalidCount).toBe(1);
    expect(buildApprovedOrigins(parsed.accepted)).toEqual([]);
  });

  it('extrai categorias normalizadas com Todos na primeira posição', () => {
    const cats = extractCategories(catalog.channels);
    expect(cats[0]).toBe('Todos');
    expect(cats).toContain('Paraná (Regional)');
    expect(cats).toContain('Legislativo & Público');
    expect(cats).toContain('Internacional & FAST');
  });
});
