import { describe, expect, it } from 'vitest';
import metaRaw from '../../../data/catalog.metadata.json';
import playbackRaw from '../../../data/playback.approved.json';
import restrictedRaw from '../../../data/catalog.restricted.json';
import epgRaw from '../../../data/epg.br.json';
import {
  buildApprovedOrigins,
  composeCatalog,
  extractCategories,
  parseHttpsM3u,
  validateStreamUrl,
  type EpgDocument,
  type MetadataDocument,
  type PlaybackApprovedDocument,
  type RestrictedDocument,
} from '../src/index.js';

const channels = composeCatalog(
  metaRaw as MetadataDocument,
  playbackRaw as PlaybackApprovedDocument,
  restrictedRaw as RestrictedDocument,
  epgRaw as EpgDocument,
);

describe('Vito IPTV Core R03 — Contrato em 4 Arquivos e 6 Estados', () => {
  it('compõe o catálogo expandido deduplicados e restringe allowlist a playback.approved.json', () => {
    const ids = channels.map((c) => c.channelId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(channels.length).toBe(55);

    const allowlist = buildApprovedOrigins(channels);
    expect(allowlist.length).toBe(2);
    expect(allowlist.some((a) => a.channelId === 'tv-camara')).toBe(true);
    expect(allowlist.some((a) => a.channelId === 'mux-qa-reference')).toBe(true);

    // Canais por assinatura ficam visíveis no catálogo, mas nunca na allowlist nem com streamUrl
    const sportv = channels.find((c) => c.channelId === 'sportv');
    expect(sportv?.accessStatus).toBe('subscription_required');
    expect(sportv?.streamUrl).toBeNull();
    expect(sportv?.officialWebsite).toContain('globoplay.globo.com');
    expect(allowlist.some((a) => a.channelId === 'sportv')).toBe(false);
  });

  it('garante ausência de URLs de transmissão em catalog.restricted.json', () => {
    const rawStr = JSON.stringify(restrictedRaw);
    expect(rawStr.includes('.m3u8')).toBe(false);
  });

  it('bloqueia HTTP cleartext e origens não aprovadas', () => {
    const allowlist = buildApprovedOrigins(channels);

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
      'sportv',
      'https://unauthorized.example.com/sportv.m3u8',
      allowlist,
    );
    expect(unapproved.ok).toBe(false);
    if (!unapproved.ok) expect(unapproved.error.code).toBe('UNAUTHORIZED_ORIGIN');
  });

  it('isola parser M3U do laboratório sem promover entradas para approved_direct', () => {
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
    expect(parsed.accepted[0].accessStatus).toBe('pending_review');
    expect(parsed.rejectedInsecureCount).toBe(1);
    expect(parsed.rejectedInvalidCount).toBe(1);
    expect(buildApprovedOrigins(parsed.accepted)).toEqual([]);
  });

  it('extrai categorias incluindo Paraná e TV por Assinatura', () => {
    const cats = extractCategories(channels);
    expect(cats[0]).toBe('Todos');
    expect(cats).toContain('Paraná (Regional)');
    expect(cats).toContain('TV por Assinatura');
    expect(cats).toContain('Legislativo & Público');
  });
});
