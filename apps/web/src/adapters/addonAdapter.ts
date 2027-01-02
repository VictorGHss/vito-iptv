import {
  AUTHORIZED_MEDIA_SOURCES_SUMMARY,
  INSTALLED_ADDONS_STORAGE_KEY,
  OFFICIAL_ADDON_PRESETS,
  SAMPLE_PUBLIC_DOMAIN_ADDON,
  THIRD_PARTY_PROTOCOL_REFERENCES,
  addonMetaToMediaItem,
  addonStreamToPlaybackSource,
  createHybridStremioAdapter,
  loadInstalledAddons,
  normalizeAndValidateManifestUrl,
  saveInstalledAddons,
  type AuthorizedMediaSourceInfo,
  type MediaItem,
  type OfficialAddonPreset,
  type PlaybackSource,
  type ProtocolReferenceAddonEvaluation,
} from '../../../../packages/core/src/index.js';
import {
  AUTHORIZED_VOD_PROVIDER_ID,
  getAuthorizedVodEpisodePlaybackSources,
  resolveInternetArchiveItem,
  searchInternetArchiveVod,
  type InternetArchiveRequestOptions,
  type InternetArchiveResolveResult,
  type InternetArchiveSearchResult,
} from '../../../../packages/core/src/vod/index.js';
import type {
  AddonError,
  AddonMetaDetail,
  AddonMetaPreview,
  AddonStreamCandidate,
  CatalogAddonPort,
  InstalledAddonRecord,
} from '../../../../packages/platform-ports/src/index.js';

export const STREMIO_ADDONS_STORAGE_KEY = INSTALLED_ADDONS_STORAGE_KEY;
export const STREMIO_FIXTURE_ENABLED_KEY = 'vito_iptv_stremio_fixture_enabled_v1';
export const FIXTURE_ADDON_ID = SAMPLE_PUBLIC_DOMAIN_ADDON.id;
export { AUTHORIZED_VOD_PROVIDER_ID };

export interface NormalizedManifestUrlResult {
  readonly ok: true;
  readonly manifestUrl: string;
  readonly baseUrl: string;
}

export interface NormalizedManifestUrlError {
  readonly ok: false;
  readonly error: AddonError;
}

export interface SafeResolvedSources {
  readonly playable: readonly PlaybackSource[];
  readonly external: readonly PlaybackSource[];
  readonly blocked: readonly { readonly label: string; readonly reason: string }[];
}

export interface AddonAdapterBundle {
  readonly storageKey: string;
  readonly port: CatalogAddonPort;
  readonly officialPresets: readonly OfficialAddonPreset[];
  readonly authorizedSources: readonly AuthorizedMediaSourceInfo[];
  readonly protocolReferences: readonly ProtocolReferenceAddonEvaluation[];
  normalizeManifestUrl(input: string): NormalizedManifestUrlResult | NormalizedManifestUrlError;
  loadInstalledAddons(): InstalledAddonRecord[];
  saveInstalledAddons(addons: readonly InstalledAddonRecord[]): boolean;
  loadFixtureEnabled(): boolean;
  saveFixtureEnabled(enabled: boolean): boolean;
  createFixtureAddon(enabled?: boolean): InstalledAddonRecord;
  addonMetaToMediaItem(addon: InstalledAddonRecord, meta: AddonMetaPreview | AddonMetaDetail): MediaItem;
  resolveSafeStreamCandidates(
    candidates: readonly AddonStreamCandidate[],
    addon: InstalledAddonRecord,
    isLive: boolean,
  ): SafeResolvedSources;
  getAuthorizedVodEpisodeSources(itemId: string, episodeId: string): PlaybackSource[];
  searchInternetArchive(
    query: string,
    options?: InternetArchiveRequestOptions,
  ): Promise<InternetArchiveSearchResult>;
  resolveInternetArchive(
    identifier: string,
    options?: InternetArchiveRequestOptions,
  ): Promise<InternetArchiveResolveResult>;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage indisponível (SSR ou modo privado restrito)
  }
  return null;
}

function normalizeManifestUrl(input: string): NormalizedManifestUrlResult | NormalizedManifestUrlError {
  const result = normalizeAndValidateManifestUrl(input);
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  return {
    ok: true,
    manifestUrl: result.manifestUrl,
    baseUrl: result.baseUrl,
  };
}

function loadFixtureEnabled(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    return storage.getItem(STREMIO_FIXTURE_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveFixtureEnabled(enabled: boolean): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(STREMIO_FIXTURE_ENABLED_KEY, enabled ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}

function createFixtureAddon(enabled = true): InstalledAddonRecord {
  return {
    ...SAMPLE_PUBLIC_DOMAIN_ADDON,
    enabled,
  };
}

function resolveSafeStreamCandidates(
  candidates: readonly AddonStreamCandidate[],
  addon: InstalledAddonRecord,
  isLive: boolean,
): SafeResolvedSources {
  const playable: PlaybackSource[] = [];
  const external: PlaybackSource[] = [];
  const blocked: { label: string; reason: string }[] = [];

  for (const candidate of candidates) {
    const label = candidate.name ?? candidate.description ?? `Fonte ${candidate.id}`;
    if (candidate.blockedReason) {
      blocked.push({ label, reason: candidate.blockedReason });
      continue;
    }

    const source = addonStreamToPlaybackSource(addon, candidate, isLive);
    if (!source) {
      blocked.push({ label, reason: 'EMPTY_STREAM' });
      continue;
    }

    if (source.kind === 'direct-hls' || source.kind === 'direct-mp4') {
      playable.push(source);
    } else if (source.kind === 'external-link' || source.kind === 'official-embed') {
      external.push(source);
    }
  }

  return { playable, external, blocked };
}

let cachedBundle: AddonAdapterBundle | null = null;

/**
 * Ponto único de integração entre a UI Web/TV, o motor Stremio Addon
 * (`packages/core/src/addons/`) e o provedor VOD autorizado (`packages/core/src/vod/`).
 */
export function getAddonAdapterBundle(): AddonAdapterBundle {
  if (cachedBundle) return cachedBundle;
  cachedBundle = {
    storageKey: STREMIO_ADDONS_STORAGE_KEY,
    port: createHybridStremioAdapter(),
    officialPresets: OFFICIAL_ADDON_PRESETS,
    authorizedSources: AUTHORIZED_MEDIA_SOURCES_SUMMARY,
    protocolReferences: THIRD_PARTY_PROTOCOL_REFERENCES,
    normalizeManifestUrl,
    loadInstalledAddons: () => loadInstalledAddons(),
    saveInstalledAddons: (addons) => saveInstalledAddons(addons),
    loadFixtureEnabled,
    saveFixtureEnabled,
    createFixtureAddon,
    addonMetaToMediaItem,
    resolveSafeStreamCandidates,
    getAuthorizedVodEpisodeSources: getAuthorizedVodEpisodePlaybackSources,
    searchInternetArchive: searchInternetArchiveVod,
    resolveInternetArchive: resolveInternetArchiveItem,
  };
  return cachedBundle;
}
