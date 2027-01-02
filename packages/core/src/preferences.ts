import type { ChannelHealthStatus } from './catalog.js';
import type { CatalogItem } from './contracts.js';

export const REGION_PREFERENCE_STORAGE_KEY = 'vito_iptv_region_pref_v1';

export type CatalogRegionScope = 'br_pt' | 'international' | 'all';

export interface RegionPreference {
  readonly scope: CatalogRegionScope;
  readonly preferBrazil: boolean;
  readonly preferPortuguese: boolean;
}

export const DEFAULT_REGION_PREFERENCE: RegionPreference = {
  scope: 'br_pt',
  preferBrazil: true,
  preferPortuguese: true,
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Storage indisponível (SSR ou modo privado restrito)
  }
  return null;
}

export function loadRegionPreference(): RegionPreference {
  const storage = getSafeStorage();
  if (!storage) return DEFAULT_REGION_PREFERENCE;
  try {
    const raw = storage.getItem(REGION_PREFERENCE_STORAGE_KEY);
    if (!raw) return DEFAULT_REGION_PREFERENCE;
    const parsed = JSON.parse(raw) as Partial<RegionPreference> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_REGION_PREFERENCE;
    }
    const scope: CatalogRegionScope =
      parsed.scope === 'br_pt' || parsed.scope === 'international' || parsed.scope === 'all'
        ? parsed.scope
        : DEFAULT_REGION_PREFERENCE.scope;
    return {
      scope,
      preferBrazil: typeof parsed.preferBrazil === 'boolean' ? parsed.preferBrazil : true,
      preferPortuguese: typeof parsed.preferPortuguese === 'boolean' ? parsed.preferPortuguese : true,
    };
  } catch {
    return DEFAULT_REGION_PREFERENCE;
  }
}

export function saveRegionPreference(pref: RegionPreference): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    storage.setItem(REGION_PREFERENCE_STORAGE_KEY, JSON.stringify(pref));
    return true;
  } catch {
    return false;
  }
}

function stripDiacritics(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

const BRAZIL_COUNTRY_CODES = new Set(['BR', 'BRA', 'BRASIL', 'BRAZIL']);
const PORTUGUESE_COUNTRY_CODES = new Set(['PT', 'PRT', 'PORTUGAL']);
const PORTUGUESE_LANG_RE = /^(por|pt|pt[-_]br|pt[-_]pt|ptbr|ptpt)$|portugu/;
const BRAZIL_CATEGORY_RE = /\b(tv aberta brasil|regional brasil|parana regional|parana \(regional\)|brasil)\b/;
const BRAZIL_UF_REGION_RE = /^br\s*[•\-/]\s*(ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)\b/;

export type RegionInspectableItem = Pick<CatalogItem, 'country' | 'languages'> &
  Partial<Pick<CatalogItem, 'category' | 'subtitle'>> & {
    readonly region?: string | null;
  };

function isBrazilCountry(country?: string | null): boolean {
  const norm = (country ?? '').trim().toUpperCase();
  return BRAZIL_COUNTRY_CODES.has(norm);
}

function hasPortugueseLanguage(languages: readonly string[] | undefined | null): boolean {
  if (!Array.isArray(languages)) return false;
  return languages.some((lang) => {
    if (typeof lang !== 'string') return false;
    return PORTUGUESE_LANG_RE.test(stripDiacritics(lang));
  });
}

function hasBrazilCategoryOrRegion(item: RegionInspectableItem): boolean {
  if (item.category) {
    const normCat = stripDiacritics(item.category);
    if (BRAZIL_CATEGORY_RE.test(normCat)) return true;
  }
  if (item.region) {
    const normReg = stripDiacritics(item.region);
    if (BRAZIL_UF_REGION_RE.test(normReg) || normReg === 'br' || normReg.startsWith('brasil')) {
      return true;
    }
  }
  if (item.subtitle) {
    const normSub = stripDiacritics(item.subtitle);
    if (/\bbrasil\b/.test(normSub) || /•\s*br$/.test(normSub)) return true;
  }
  return false;
}

export function isBrazilOrPortugueseItem(item: RegionInspectableItem): boolean {
  const countryUpper = (item.country ?? '').trim().toUpperCase();
  if (BRAZIL_COUNTRY_CODES.has(countryUpper) || PORTUGUESE_COUNTRY_CODES.has(countryUpper)) {
    return true;
  }
  if (hasPortugueseLanguage(item.languages)) return true;
  return hasBrazilCategoryOrRegion(item);
}

const HEALTH_RANK: Record<ChannelHealthStatus, number> = {
  verified_playback: 7,
  source_available: 4,
  unconfirmed_compat: 3,
  access_denied: 1,
  unavailable: 0,
};

function computePlayabilityRank(item: CatalogItem): number {
  const health = item.healthStatus;
  if (health === 'verified_playback') return HEALTH_RANK.verified_playback;
  if (health === 'unavailable') return HEALTH_RANK.unavailable;
  if (health === 'access_denied') return HEALTH_RANK.access_denied;

  if (item.accessStatus === 'approved_embed' && item.isPlayableInApp !== false) return 6;
  if (item.accessStatus === 'user_playlist' || item.providerKind === 'user_playlist') return 5;
  if (health === 'source_available') return HEALTH_RANK.source_available;
  if (health === 'unconfirmed_compat') return HEALTH_RANK.unconfirmed_compat;

  if (item.accessStatus === 'approved_direct' && item.isPlayableInApp) return HEALTH_RANK.source_available;
  if (item.providerKind === 'addon' && item.isPlayableInApp) return HEALTH_RANK.source_available;
  if (
    item.accessStatus === 'official_link' ||
    item.accessStatus === 'subscription_required' ||
    item.accessStatus === 'pending_review'
  ) {
    return 1;
  }
  return 0;
}

function isUserPlaylistItem(item: CatalogItem): boolean {
  return item.providerKind === 'user_playlist' || item.accessStatus === 'user_playlist';
}

export function filterItemsByRegionScope(
  items: readonly CatalogItem[],
  scope: CatalogRegionScope,
): CatalogItem[] {
  if (scope === 'all') return [...items];
  if (scope === 'br_pt') {
    return items.filter((item) => isUserPlaylistItem(item) || isBrazilOrPortugueseItem(item));
  }
  return items.filter((item) => !isUserPlaylistItem(item) && !isBrazilOrPortugueseItem(item));
}

function computeRegionScore(item: CatalogItem, pref: RegionPreference): number {
  let score = 0;
  if (pref.preferBrazil && (isBrazilCountry(item.country) || hasBrazilCategoryOrRegion(item))) {
    score += 2;
  }
  if (pref.preferPortuguese && isBrazilOrPortugueseItem(item)) {
    score += 1;
  }
  return score;
}

export function sortItemsBrazilAndHealthFirst(
  items: readonly CatalogItem[],
  pref: RegionPreference = DEFAULT_REGION_PREFERENCE,
): CatalogItem[] {
  return [...items].sort((a, b) => {
    const healthDiff = computePlayabilityRank(b) - computePlayabilityRank(a);
    if (healthDiff !== 0) return healthDiff;
    if (pref.preferBrazil || pref.preferPortuguese) {
      const regionDiff = computeRegionScore(b, pref) - computeRegionScore(a, pref);
      if (regionDiff !== 0) return regionDiff;
    }
    return 0;
  });
}
