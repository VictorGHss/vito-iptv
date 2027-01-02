import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import brasilCatalog from '../../../data/catalog.brasil.r09.json';
import restricted from '../../../data/catalog.restricted.json';
import {
  DEFAULT_REGION_PREFERENCE,
  REGION_PREFERENCE_STORAGE_KEY,
  filterItemsByRegionScope,
  isBrazilOrPortugueseItem,
  loadRegionPreference,
  saveRegionPreference,
  sortItemsBrazilAndHealthFirst,
  type CatalogItem,
  type ChannelHealthStatus,
  type RegionPreference,
} from '../src/index.js';

const VALID_PT_CATEGORIES = new Set([
  'TV Aberta Brasil',
  'Regional Brasil',
  'Notícias',
  'Esportes',
  'Infantil',
  'Filmes & Séries FAST',
  'Música',
  'Entretenimento',
  'Documentários',
  'Educação & Cultura',
  'Legislativo & Público',
]);

const VALID_REJECTED_HEALTH_STATUSES = new Set<ChannelHealthStatus>([
  'source_available',
  'access_denied',
  'unavailable',
  'unconfirmed_compat',
]);

const FORBIDDEN_PAYTV_BRAND_PATTERNS = [
  /\bespn\b/i,
  /\bsportv\b/i,
  /\bhbo\b/i,
  /\btelecine\b/i,
  /\btnt\b/i,
  /\bwarner\b/i,
  /\bcartoon network\b/i,
  /\btooncast\b/i,
  /\bcartoonito\b/i,
  /\bnickelodeon\b/i,
  /\bnickonline\b/i,
  /\bdiscovery\b/i,
  /\banimal planet\b/i,
  /\bnational geographic\b/i,
  /\baxn\b/i,
  /\bsony channel\b/i,
  /\bpremiere clubes\b/i,
  /\bcombate\b/i,
  /\bglobonews\b/i,
  /\bmultishow\b/i,
  /\bgloob\b/i,
  /\bbandsports\b/i,
  /\btv globo\b/i,
  /\brede globo\b/i,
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
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const octets = ipv4.slice(1).map(Number);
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
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
      return false;
    }
  }
  return host.includes('.') || host.includes(':');
}

function makeItem(overrides: Partial<CatalogItem>): CatalogItem {
  return {
    id: 'live:vito:sample',
    kind: 'live',
    title: 'Sample Channel',
    category: 'Entretenimento',
    genres: ['Entretenimento'],
    languages: ['eng'],
    country: 'US',
    providerId: 'vito',
    providerName: 'Vito IPTV',
    providerKind: 'builtin_catalog',
    isPlayableInApp: true,
    accessStatus: 'approved_direct',
    ...overrides,
  };
}

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('R09 region preferences persistence, filtering, and sorting', () => {
  const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    });
  });

  afterEach(() => {
    if (originalLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  it('uses br_pt as default and persists updates under vito_iptv_region_pref_v1', () => {
    expect(REGION_PREFERENCE_STORAGE_KEY).toBe('vito_iptv_region_pref_v1');
    expect(DEFAULT_REGION_PREFERENCE).toEqual({
      scope: 'br_pt',
      preferBrazil: true,
      preferPortuguese: true,
    });
    expect(loadRegionPreference()).toEqual(DEFAULT_REGION_PREFERENCE);

    const updated: RegionPreference = {
      scope: 'all',
      preferBrazil: false,
      preferPortuguese: true,
    };
    expect(saveRegionPreference(updated)).toBe(true);
    expect(loadRegionPreference()).toEqual(updated);
    expect(globalThis.localStorage.getItem(REGION_PREFERENCE_STORAGE_KEY)).toBe(JSON.stringify(updated));
  });

  it('falls back to DEFAULT_REGION_PREFERENCE on corrupted, null, array, or invalid storage', () => {
    for (const bad of ['{broken', 'null', '[]', '"str"', '42']) {
      globalThis.localStorage.setItem(REGION_PREFERENCE_STORAGE_KEY, bad);
      expect(loadRegionPreference()).toEqual(DEFAULT_REGION_PREFERENCE);
    }

    globalThis.localStorage.setItem(
      REGION_PREFERENCE_STORAGE_KEY,
      JSON.stringify({ scope: 'mars_only', preferBrazil: 'yes', preferPortuguese: false }),
    );
    expect(loadRegionPreference()).toEqual({
      scope: 'br_pt',
      preferBrazil: true,
      preferPortuguese: false,
    });
  });

  it('handles storage exceptions gracefully', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem() {
          throw new Error('denied');
        },
        setItem() {
          throw new Error('quota');
        },
      },
    });
    expect(loadRegionPreference()).toEqual(DEFAULT_REGION_PREFERENCE);
    expect(saveRegionPreference(DEFAULT_REGION_PREFERENCE)).toBe(false);
  });

  it('recognizes Brazilian/Portuguese aliases, diacritics, states, and categories without false positives', () => {
    expect(isBrazilOrPortugueseItem({ country: 'BR', languages: [] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'bra', languages: ['eng'] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'Brasil', languages: [] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'PT', languages: [] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['por'] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['PT-BR'] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['pt_br'] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['Português'] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['Brazilian Portuguese'] })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: null, languages: [], category: 'Regional Brasil' })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: null, languages: [], category: 'Paraná Regional' })).toBe(true);
    expect(isBrazilOrPortugueseItem({ country: null, languages: [], region: 'BR • PR • Curitiba' })).toBe(true);

    // Non-BR/PT items must not false-positive
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['eng'], category: 'Entertainment' })).toBe(false);
    expect(isBrazilOrPortugueseItem({ country: 'US', languages: ['eng'], category: 'Alabama News' })).toBe(false);
    expect(isBrazilOrPortugueseItem({ country: 'FR', languages: ['fra'], category: 'Musique' })).toBe(false);
  });

  it('filters scopes accurately while always keeping user_playlist visible in br_pt', () => {
    const items = [
      makeItem({ id: 'br', country: 'BR', languages: ['por'] }),
      makeItem({ id: 'pt', country: 'PT', languages: ['por'] }),
      makeItem({ id: 'us', country: 'US', languages: ['eng'] }),
      makeItem({
        id: 'm3u',
        country: 'US',
        languages: ['eng'],
        providerKind: 'user_playlist',
        accessStatus: 'user_playlist',
      }),
    ];

    expect(filterItemsByRegionScope(items, 'br_pt').map((i) => i.id)).toEqual(['br', 'pt', 'm3u']);
    expect(filterItemsByRegionScope(items, 'international').map((i) => i.id)).toEqual(['us']);
    expect(filterItemsByRegionScope(items, 'all').map((i) => i.id)).toEqual(['br', 'pt', 'us', 'm3u']);
  });

  it('sorts strictly by playability rank then BR/PT preference without mutating input', () => {
    const items = [
      makeItem({ id: 'unavail', healthStatus: 'unavailable', country: 'BR', languages: ['por'] }),
      makeItem({ id: 'unavail-embed', accessStatus: 'approved_embed', healthStatus: 'unavailable', country: 'BR', languages: ['por'] }),
      makeItem({ id: 'sub', accessStatus: 'subscription_required', isPlayableInApp: false, country: 'BR', languages: ['por'] }),
      makeItem({ id: 'link', accessStatus: 'official_link', isPlayableInApp: false, country: 'BR', languages: ['por'] }),
      makeItem({ id: 'unconf', healthStatus: 'unconfirmed_compat', country: 'BR', languages: ['por'] }),
      makeItem({ id: 'src-us', healthStatus: 'source_available', country: 'US', languages: ['eng'] }),
      makeItem({ id: 'src-pt', healthStatus: 'source_available', country: 'PT', languages: ['por'] }),
      makeItem({ id: 'src-br', healthStatus: 'source_available', country: 'BR', languages: ['por'] }),
      makeItem({ id: 'm3u', providerKind: 'user_playlist', accessStatus: 'user_playlist', country: 'US', languages: ['eng'] }),
      makeItem({ id: 'embed', accessStatus: 'approved_embed', isPlayableInApp: true, country: 'BR', languages: ['por'] }),
      makeItem({ id: 'ver-us', healthStatus: 'verified_playback', country: 'US', languages: ['eng'] }),
      makeItem({ id: 'ver-pt', healthStatus: 'verified_playback', country: 'PT', languages: ['por'] }),
      makeItem({ id: 'ver-br', healthStatus: 'verified_playback', country: 'BR', languages: ['por'] }),
    ];
    const snapshot = items.map((i) => i.id);

    const sorted = sortItemsBrazilAndHealthFirst(items, DEFAULT_REGION_PREFERENCE);
    expect(items.map((i) => i.id)).toEqual(snapshot);
    expect(sorted.slice(0, 3).map((i) => i.id)).toEqual(['ver-br', 'ver-pt', 'ver-us']);
    expect(sorted[3].id).toBe('embed');
    expect(sorted[4].id).toBe('m3u');
    expect(sorted.slice(5, 8).map((i) => i.id)).toEqual(['src-br', 'src-pt', 'src-us']);
    expect(sorted[8].id).toBe('unconf');
    expect(sorted.slice(9, 11).map((i) => i.id)).toEqual(['sub', 'link']);
    expect(sorted.slice(11).map((i) => i.id)).toEqual(['unavail', 'unavail-embed']);

    const ptOnly = sortItemsBrazilAndHealthFirst(
      [
        makeItem({ id: 'us', healthStatus: 'verified_playback', country: 'US', languages: ['eng'] }),
        makeItem({ id: 'pt', healthStatus: 'verified_playback', country: 'PT', languages: ['por'] }),
        makeItem({ id: 'br', healthStatus: 'verified_playback', country: 'BR', languages: ['por'] }),
      ],
      { scope: 'all', preferBrazil: false, preferPortuguese: true },
    );
    expect(ptOnly.map((i) => i.id)).toEqual(['pt', 'br', 'us']);

    const noPref = sortItemsBrazilAndHealthFirst(
      [
        makeItem({ id: 'us', healthStatus: 'verified_playback', country: 'US', languages: ['eng'] }),
        makeItem({ id: 'br', healthStatus: 'verified_playback', country: 'BR', languages: ['por'] }),
      ],
      { scope: 'all', preferBrazil: false, preferPortuguese: false },
    );
    expect(noPref.map((i) => i.id)).toEqual(['us', 'br']);
  });
});

describe('R09 Brasil First catalog artifact (data/catalog.brasil.r09.json)', () => {
  const doc = brasilCatalog as {
    schemaVersion: string;
    version: string;
    generatedAt: string;
    channels: Array<{
      channelId: string;
      feedId: string;
      iptvOrgId?: string | null;
      name: string;
      country: string;
      category: string;
      languages: string[];
      website?: string | null;
      logoUrl?: string | null;
      accessStatus: string;
      updatedAt: string;
    }>;
    approved: Array<{
      channelId: string;
      mode: 'direct-hls' | 'official-embed';
      authorizedOrigin: string;
      validatedUrl: string;
      evidence: string;
      licenseOrTerms: string;
      verifiedAt: string;
      territorialRestrictions: string;
      healthStatus: string;
      healthVerifiedAt: string;
      healthDetails: {
        videoWidth: number | null;
        videoHeight: number | null;
        readyState: number | null;
        durationVerifiedSec: number | null;
        startupMs: number | null;
        engine: string | null;
        checkedAt: string | null;
      };
    }>;
    rejectedOrUnavailable: Array<{
      channelId: string;
      healthStatus: ChannelHealthStatus;
      reason: string;
    }>;
  };

  it('has valid schema, unique IDs, and standardized Portuguese categories', () => {
    expect(doc.schemaVersion).toBe('3.0.0');
    expect(Array.isArray(doc.channels)).toBe(true);
    expect(Array.isArray(doc.approved)).toBe(true);
    expect(Array.isArray(doc.rejectedOrUnavailable)).toBe(true);
    expect(doc.approved.length).toBeGreaterThan(0);
    expect(doc.channels.length).toBe(doc.approved.length);

    const chIds = doc.channels.map((c) => c.channelId);
    const apIds = doc.approved.map((a) => a.channelId);
    expect(new Set(chIds).size).toBe(chIds.length);
    expect(new Set(apIds).size).toBe(apIds.length);
    expect(new Set(chIds)).toEqual(new Set(apIds));

    for (const ch of doc.channels) {
      expect(VALID_PT_CATEGORIES.has(ch.category), `Unexpected category for ${ch.channelId}: ${ch.category}`).toBe(true);
      expect(isBrazilOrPortugueseItem(ch), `Non-BR/PT channel in BR catalog: ${ch.channelId}`).toBe(true);
    }
  });

  it('only approves 100% public HTTPS streams with real verified_playback metrics (>= 11s) or verified official-embed', () => {
    const chMap = new Map(doc.channels.map((c) => [c.channelId, c]));

    for (const ap of doc.approved) {
      const ch = chMap.get(ap.channelId)!;
      expect(ap.healthStatus).toBe('verified_playback');
      expect(ap.healthVerifiedAt).toBeTruthy();
      expect(ap.licenseOrTerms.length).toBeGreaterThan(10);
      expect(ap.evidence.length).toBeGreaterThan(10);
      expect(ap.territorialRestrictions.length).toBeGreaterThan(5);

      expect(isPublicHttpsUrl(ap.validatedUrl), `Unsafe validatedUrl for ${ap.channelId}: ${ap.validatedUrl}`).toBe(true);
      expect(isPublicHttpsUrl(ap.authorizedOrigin), `Unsafe authorizedOrigin for ${ap.channelId}: ${ap.authorizedOrigin}`).toBe(true);
      expect(ap.validatedUrl.toLowerCase()).not.toContain('jmp2.uk');
      expect(ap.validatedUrl.toLowerCase()).not.toContain('jwt=');
      expect(ap.validatedUrl.toLowerCase()).not.toContain('token=');

      const hd = ap.healthDetails;
      expect(hd.engine).toBeTruthy();
      expect(hd.checkedAt).toBeTruthy();

      if (ap.mode === 'direct-hls') {
        expect(ch.accessStatus).toBe('approved_direct');
        expect(hd.videoWidth).toBeGreaterThan(0);
        expect(hd.videoHeight).toBeGreaterThan(0);
        expect(hd.readyState).toBeGreaterThanOrEqual(2);
        expect(hd.durationVerifiedSec).toBeGreaterThanOrEqual(11);
      } else {
        expect(ap.mode).toBe('official-embed');
        expect(ch.accessStatus).toBe('approved_embed');
        expect(ap.validatedUrl).toContain('https://www.youtube.com/embed/');
      }

      if (ch.logoUrl) {
        expect(isPublicHttpsUrl(ch.logoUrl), `Unsafe logoUrl for ${ch.channelId}: ${ch.logoUrl}`).toBe(true);
      }
      if (ch.website) {
        expect(isPublicHttpsUrl(ch.website), `Unsafe website for ${ch.channelId}: ${ch.website}`).toBe(true);
      }
    }
  });

  it('contains zero pay-TV leakage, zero overlap with subscription_required restricted channels, and zero utfpr references', () => {
    const serialized = JSON.stringify(doc).toLowerCase();
    expect(serialized).not.toContain('utfpr');

    const restrictedSubIds = new Set(
      restricted.restricted
        .filter((r) => r.accessStatus === 'subscription_required')
        .map((r) => r.channelId),
    );
    const restrictedSubIptvIds = new Set(
      restricted.restricted
        .filter((r) => r.accessStatus === 'subscription_required' && r.iptvOrgId)
        .map((r) => r.iptvOrgId),
    );

    for (const ch of doc.channels) {
      expect(restrictedSubIds.has(ch.channelId), `Pay-TV channelId leaked: ${ch.channelId}`).toBe(false);
      if (ch.iptvOrgId) {
        expect(restrictedSubIptvIds.has(ch.iptvOrgId), `Pay-TV iptvOrgId leaked: ${ch.iptvOrgId}`).toBe(false);
      }
      for (const pat of FORBIDDEN_PAYTV_BRAND_PATTERNS) {
        expect(pat.test(ch.name), `Pay-TV brand matched in approved channel name "${ch.name}" (${pat})`).toBe(false);
      }
    }
  });

  it('documents rejected/unavailable candidates with valid healthStatus and reasons', () => {
    expect(doc.rejectedOrUnavailable.length).toBeGreaterThan(0);
    for (const rej of doc.rejectedOrUnavailable) {
      expect(
        VALID_REJECTED_HEALTH_STATUSES.has(rej.healthStatus),
        `Invalid rejected healthStatus for ${rej.channelId}: ${rej.healthStatus}`,
      ).toBe(true);
      expect(rej.reason.trim().length).toBeGreaterThan(5);
    }
  });
});
