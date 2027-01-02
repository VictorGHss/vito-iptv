import { describe, expect, it } from 'vitest';
import curated from '../../../data/catalog.metadata.json';
import playback from '../../../data/playback.approved.json';
import restricted from '../../../data/catalog.restricted.json';
import epg from '../../../data/epg.br.json';
import extended from '../../../apps/web/public/data/catalog.metadata.extended.json';

const REQUIRED_COMMERCIAL_BRAND_IDS = [
  'cartoon-network',
  'tooncast',
  'hbo',
  'hbo-family',
  'tnt',
  'warner-channel',
  'discovery-channel',
  'animal-planet',
  'national-geographic',
  'espn-brasil',
  'sportv',
  'telecine-premium',
  'nickelodeon',
  'cartoonito',
  'axn',
  'sony-channel',
];

describe('expanded entertainment & commercial metadata catalog (R07 baseline + R08 + R09 expansion)', () => {
  it('keeps broad metadata separate from curated playback allowlist with zero duplicates', () => {
    const ids = [...curated.channels, ...extended.channels].map((channel) => channel.channelId);
    expect(curated.channels).toHaveLength(303);
    expect(extended.channels).toHaveLength(9620);
    expect(new Set(ids).size).toBe(ids.length);
    expect(
      extended.channels.every(
        (channel) => channel.accessStatus === 'official_link' && !('streamUrl' in channel),
      ),
    ).toBe(true);
  });

  it('expands deep-verified playable entertainment channels across all priority categories', () => {
    expect(playback.approved).toHaveLength(257);
    expect(playback.approved.filter((p) => p.mode === 'direct-hls')).toHaveLength(256);
    expect(playback.approved.filter((p) => p.mode === 'official-embed')).toHaveLength(1);
    expect(playback.approved.every((p) => p.validatedUrl.startsWith('https://'))).toBe(true);

    const playableIds = new Set(playback.approved.map((p) => p.channelId));
    const playableMeta = curated.channels.filter((c) => playableIds.has(c.channelId));
    const categories = new Set(playableMeta.map((c) => c.category));

    for (const requiredCat of [
      'Infantil',
      'Anime',
      'Filmes',
      'Séries',
      'Esportes',
      'Documentários',
      'Música',
      'Entretenimento',
      'Paraná Regional',
      'Regional Brasil',
    ]) {
      expect(categories.has(requiredCat)).toBe(true);
    }

    const r07SegmentVerified = playback.approved.filter(
      (p) => (p.technicalValidation as { segmentVerified?: boolean })?.segmentVerified === true,
    );
    expect(r07SegmentVerified.length).toBeGreaterThanOrEqual(171);
  });

  it('catalogs all 16 required commercial pay-TV brands with official portals and zero unauthorized streams', () => {
    const curatedById = new Map(curated.channels.map((c) => [c.channelId, c]));
    const restrictedById = new Map(restricted.restricted.map((r) => [r.channelId, r]));

    for (const brandId of REQUIRED_COMMERCIAL_BRAND_IDS) {
      const meta = curatedById.get(brandId);
      const rest = restrictedById.get(brandId);
      expect(meta, `Missing curated metadata for ${brandId}`).toBeDefined();
      expect(meta?.accessStatus).toBe('subscription_required');
      expect(rest, `Missing restricted entry for ${brandId}`).toBeDefined();
      expect(rest?.accessStatus).toBe('subscription_required');
      expect(rest?.officialReference.startsWith('https://')).toBe(true);
      expect(rest?.officialReference.includes('.m3u8')).toBe(false);
    }

    expect(
      restricted.restricted.every((r) => !r.officialReference.toLowerCase().includes('.m3u8')),
    ).toBe(true);
    expect(epg.entries).toHaveLength(201);
  });
});
