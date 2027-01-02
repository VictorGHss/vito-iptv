import type { InstalledAddonRecord } from '../../../platform-ports/src/index.js';

export const INSTALLED_ADDONS_STORAGE_KEY = 'vito_iptv_stremio_addons_v1';

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage indisponível (modo privado restrito ou ambiente SSR/teste)
  }
  return null;
}

function isValidAddonRecord(value: unknown): value is InstalledAddonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    typeof record.manifestUrl !== 'string' ||
    typeof record.baseUrl !== 'string' ||
    typeof record.enabled !== 'boolean' ||
    typeof record.installedAt !== 'string' ||
    typeof record.userAuthorizedAt !== 'string'
  ) {
    return false;
  }
  if (!record.manifest || typeof record.manifest !== 'object' || Array.isArray(record.manifest)) {
    return false;
  }
  const manifest = record.manifest as Record<string, unknown>;
  return (
    typeof manifest.id === 'string' &&
    typeof manifest.name === 'string' &&
    typeof manifest.version === 'string' &&
    Array.isArray(manifest.types) &&
    Array.isArray(manifest.resources) &&
    Array.isArray(manifest.catalogs)
  );
}

export function loadInstalledAddons(
  storage: Storage | null = getStorage(),
): InstalledAddonRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(INSTALLED_ADDONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidAddonRecord);
  } catch {
    return [];
  }
}

export function saveInstalledAddons(
  addons: readonly InstalledAddonRecord[],
  storage: Storage | null = getStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(INSTALLED_ADDONS_STORAGE_KEY, JSON.stringify(addons));
    return true;
  } catch {
    return false;
  }
}
