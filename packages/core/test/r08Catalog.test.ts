import { describe, expect, it } from 'vitest';
import curated from '../../../data/catalog.metadata.json';
import playback from '../../../data/playback.approved.json';
import restricted from '../../../data/catalog.restricted.json';
import epg from '../../../data/epg.br.json';
import extended from '../../../apps/web/public/data/catalog.metadata.extended.json';
import {
  composeCatalog,
  isPlayableInApp,
  type EpgDocument,
  type MetadataDocument,
  type PlaybackApprovedDocument,
  type RestrictedDocument,
} from '../src/index.js';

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

const CRITICAL_R07_CHANNELS = [
  'tv-camara',
  'mux-qa-reference',
  'rpc-tv-curitiba',
  'bloomberg-tv',
  'sportv',
  'tv-senado',
];

function isPublicHttpsUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.home.arpa')
  ) {
    return false;
  }
  // Reject IPv4 loopback, private, link-local, unspecified, multicast, CGNAT
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const octets = ipv4.slice(1).map((n) => Number(n));
    if (octets.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return false;
    }
  }
  // Reject IPv6 loopback/ULA/link-local
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:')
    ) {
      return false;
    }
  }
  return host.includes('.') || host.includes(':');
}

describe('R08 catalog expansion, HTTPS logo enrichment, EPG, and rights hygiene', () => {
  const composed = composeCatalog(
    curated as MetadataDocument,
    playback as PlaybackApprovedDocument,
    restricted as RestrictedDocument,
    epg as EpgDocument,
  );

  it('expands playable-in-app channels strictly beyond the R07 baseline (150) using public HTTPS only', () => {
    const playable = composed.filter((c) => isPlayableInApp(c));
    expect(playback.approved.length).toBeGreaterThan(150);
    expect(playable.length).toBeGreaterThan(150);
    expect(playable.length).toBe(playback.approved.length);

    for (const entry of playback.approved) {
      expect(isPublicHttpsUrl(entry.validatedUrl), `Invalid validatedUrl for ${entry.channelId}: ${entry.validatedUrl}`).toBe(true);
      expect(isPublicHttpsUrl(entry.authorizedOrigin), `Invalid authorizedOrigin for ${entry.channelId}: ${entry.authorizedOrigin}`).toBe(true);
    }

    const r08Added = playback.approved.filter((p) => p.verifiedAt === '2027-01-02');
    expect(r08Added.length).toBeGreaterThanOrEqual(30);
    for (const entry of r08Added) {
      expect(entry.mode).toBe('direct-hls');
      expect((entry.technicalValidation as { segmentVerified?: boolean })?.segmentVerified).toBe(true);
    }
  });

  it('keeps curated and extended metadata deduplicated with zero unauthorized streams', () => {
    const allIds = [...curated.channels, ...extended.channels].map((c) => c.channelId);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(
      extended.channels.every(
        (c) => c.accessStatus === 'official_link' && !('streamUrl' in c),
      ),
    ).toBe(true);
  });

  it('expands EPG mappings strictly beyond the R07 baseline (144)', () => {
    expect(epg.entries.length).toBeGreaterThan(144);
    const epgIds = epg.entries.map((e) => e.channelId);
    expect(new Set(epgIds).size).toBe(epgIds.length);
  });

  it('populates >= 50% curated HTTPS logos with zero HTTP, private hosts, or credentials', () => {
    const withLogo = curated.channels.filter((c) => Boolean((c as { logoUrl?: string | null }).logoUrl));
    expect(withLogo.length / curated.channels.length).toBeGreaterThanOrEqual(0.5);

    for (const ch of withLogo) {
      const url = (ch as { logoUrl: string }).logoUrl;
      expect(isPublicHttpsUrl(url), `Invalid curated logoUrl for ${ch.channelId}: ${url}`).toBe(true);
    }

    const extWithLogo = extended.channels.filter((c) => Boolean((c as { logoUrl?: string | null }).logoUrl));
    expect(extWithLogo.length).toBeGreaterThan(0);
    for (const ch of extWithLogo) {
      const url = (ch as { logoUrl: string }).logoUrl;
      expect(isPublicHttpsUrl(url), `Invalid extended logoUrl for ${ch.channelId}: ${url}`).toBe(true);
    }
  });

  it('preserves all 16 commercial pay-TV brands as subscription_required with zero .m3u8 in restricted catalog', () => {
    expect(JSON.stringify(restricted).toLowerCase()).not.toContain('.m3u8');
    const byId = new Map(composed.map((c) => [c.channelId, c]));
    const restrictedById = new Map(restricted.restricted.map((r) => [r.channelId, r]));

    for (const brandId of REQUIRED_COMMERCIAL_BRAND_IDS) {
      const ch = byId.get(brandId);
      const rest = restrictedById.get(brandId);
      expect(ch, `Missing composed channel for ${brandId}`).toBeDefined();
      expect(ch?.accessStatus).toBe('subscription_required');
      expect(ch?.authStatus).toBe('subscription_required');
      expect(isPlayableInApp(ch!)).toBe(false);
      expect(rest, `Missing restricted entry for ${brandId}`).toBeDefined();
      expect(rest?.accessStatus).toBe('subscription_required');
      expect(isPublicHttpsUrl(rest!.officialReference)).toBe(true);
    }
  });

  it('preserves all critical R07 test channels', () => {
    const byId = new Map(composed.map((c) => [c.channelId, c]));
    for (const cid of CRITICAL_R07_CHANNELS) {
      expect(byId.get(cid), `Missing critical channel ${cid}`).toBeDefined();
    }
    expect(isPlayableInApp(byId.get('tv-camara')!)).toBe(true);
    expect(isPlayableInApp(byId.get('mux-qa-reference')!)).toBe(true);
    expect(isPlayableInApp(byId.get('bloomberg-tv')!)).toBe(true);
    expect(byId.get('tv-senado')?.embedUrl).toBeTruthy();
    expect(byId.get('sportv')?.accessStatus).toBe('subscription_required');
    expect(byId.get('rpc-tv-curitiba')?.accessStatus).toBe('official_link');
  });

  it('contains zero utfpr references across all curated data files', () => {
    expect(JSON.stringify(curated).toLowerCase()).not.toContain('utfpr');
    expect(JSON.stringify(playback).toLowerCase()).not.toContain('utfpr');
    expect(JSON.stringify(restricted).toLowerCase()).not.toContain('utfpr');
    expect(JSON.stringify(epg).toLowerCase()).not.toContain('utfpr');
  });
});
