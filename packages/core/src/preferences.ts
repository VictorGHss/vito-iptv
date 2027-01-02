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
    const parsed = JSON.parse(raw) as Partial<RegionPreference>;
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

export function isBrazilOrPortugueseItem(item: Pick<CatalogItem, 'country' | 'languages'>): boolean {
  const country = (item.country ?? '').trim().toUpperCase();
  if (country === 'BR' || country === 'PT' || country === 'BRA') return true;
  return item.languages.some((l) => {
    const norm = l.trim().toLowerCase();
    return norm === 'por' || norm === 'pt' || norm === 'pt-br' || norm === 'pt-pt' || norm.includes('portugu');
  });
}

const HEALTH_RANK: Record<ChannelHealthStatus, number> = {
  verified_playback: 5,
  source_available: 3,
  unconfirmed_compat: 2,
  access_denied: 1,
  unavailable: 0,
};

function computePlayabilityRank(item: CatalogItem): number {
  if (item.healthStatus) {
    if (item.healthStatus === 'verified_playback') return 6;
    if (item.accessStatus === 'approved_embed') return 5;
    if (item.accessStatus === 'user_playlist') return 4;
    if (item.healthStatus === 'source_available') return 3;
    if (item.healthStatus === 'unconfirmed_compat') return 2;
    return HEALTH_RANK[item.healthStatus];
  }
  if (item.accessStatus === 'approved_direct' && item.isPlayableInApp) return 4;
  if (item.accessStatus === 'approved_embed' && item.isPlayableInApp) return 5;
  if (item.accessStatus === 'user_playlist') return 4;
  if (item.providerKind === 'addon' && item.isPlayableInApp) return 4;
  if (item.accessStatus === 'official_link') return 1;
  return 0;
}

export function filterItemsByRegionScope(
  items: readonly CatalogItem[],
  scope: CatalogRegionScope,
): CatalogItem[] {
  if (scope === 'all') return [...items];
  if (scope === 'br_pt') {
    return items.filter((item) => item.providerKind === 'user_playlist' || isBrazilOrPortugueseItem(item));
  }
  return items.filter((item) => item.providerKind !== 'user_playlist' && !isBrazilOrPortugueseItem(item));
}

export function sortItemsBrazilAndHealthFirst(
  items: readonly CatalogItem[],
  pref: RegionPreference = DEFAULT_REGION_PREFERENCE,
): CatalogItem[] {
  return [...items].sort((a, b) => {
    const healthDiff = computePlayabilityRank(b) - computePlayabilityRank(a);
    if (healthDiff !== 0) return healthDiff;
    if (pref.preferBrazil || pref.preferPortuguese) {
      const aBr = (pref.preferBrazil && (a.country ?? '').toUpperCase() === 'BR') ||
        (pref.preferPortuguese && isBrazilOrPortugueseItem(a));
      const bBr = (pref.preferBrazil && (b.country ?? '').toUpperCase() === 'BR') ||
        (pref.preferPortuguese && isBrazilOrPortugueseItem(b));
      if (aBr !== bBr) return aBr ? -1 : 1;
    }
    return 0;
  });
}
