import type {
  AddonManifest,
  AddonMetaDetail,
  AddonMetaPreview,
  AddonRequestOptions,
  AddonStreamCandidate,
  CatalogAddonPort,
  InstalledAddonRecord,
  SubtitleTrackRef,
} from '../../../platform-ports/src/index.js';
import {
  makeAddonMediaId,
  makeEpisodeEntityId,
  mediaItemToCatalogItem,
  parseEntityId,
  type CatalogItem,
  type CatalogProvider,
  type CatalogQuery,
  type MediaItem,
  type MediaKind,
  type PlaybackSource,
  type SeriesEpisode,
} from '../contracts.js';
import { normalizeAndValidateManifestUrl } from './addonSecurityPolicy.js';
import {
  createStremioAddonAdapter,
  hasResource,
  StremioAddonAdapterError,
} from './stremioAddonAdapter.js';

export { hasResource };

export interface InstallAddonOptions extends AddonRequestOptions {
  readonly userAuthorized: boolean;
  readonly adapter?: CatalogAddonPort;
  readonly nowIso?: string;
}

export interface RefreshAddonOptions extends AddonRequestOptions {
  readonly adapter?: CatalogAddonPort;
  readonly nowIso?: string;
}

/**
 * Converte tipos declarados pelo Stremio Addon Protocol para o domínio `MediaKind` do Vito IPTV.
 */
export function normalizeAddonKind(type: string): MediaKind {
  const normalized = type.trim().toLowerCase();
  if (normalized === 'anime' || normalized === 'animes') return 'anime';
  if (
    normalized === 'series' ||
    normalized === 'serie' ||
    normalized === 'séries' ||
    normalized === 'novela' ||
    normalized === 'novelas' ||
    normalized === 'telenovela' ||
    normalized === 'telenovelas' ||
    normalized === 'dorama' ||
    normalized === 'doramas' ||
    normalized === 'k-drama' ||
    normalized === 'kdrama' ||
    normalized === 'asian drama' ||
    normalized === 'asian-drama'
  ) {
    return 'series';
  }
  if (
    normalized === 'tv' ||
    normalized === 'channel' ||
    normalized === 'channels' ||
    normalized === 'live' ||
    normalized === 'canal' ||
    normalized === 'canais' ||
    normalized === 'ao vivo'
  ) {
    return 'live';
  }
  return 'movie';
}

/**
 * Instala um addon Stremio exigindo consentimento explícito do usuário (`userAuthorized: true`).
 * Valida URL (normalizando `stremio://` -> `https://`), HTTPS, anti-SSRF e schema do manifesto.
 */
export async function installStremioAddon(
  manifestUrl: string,
  options: InstallAddonOptions,
): Promise<InstalledAddonRecord> {
  if (!options?.userAuthorized) {
    throw new StremioAddonAdapterError({
      code: 'CONSENT_REQUIRED',
      message:
        'Autorização explícita do usuário é obrigatória antes de conectar um addon externo.',
      url: null,
    });
  }

  const normalized = normalizeAndValidateManifestUrl(manifestUrl, options);
  if (!normalized.ok) {
    throw new StremioAddonAdapterError(normalized.error);
  }

  const adapter = options.adapter ?? createStremioAddonAdapter(options);
  const manifest = await adapter.fetchManifest(normalized.manifestUrl, options);
  const nowIso = options.nowIso ?? new Date().toISOString();

  return {
    id: manifest.id,
    manifestUrl: normalized.manifestUrl,
    baseUrl: normalized.baseUrl,
    manifest,
    enabled: true,
    installedAt: nowIso,
    userAuthorizedAt: nowIso,
    lastCheckedAt: nowIso,
    lastError: null,
    isFixture: false,
  };
}

export function removeInstalledAddon(
  addons: readonly InstalledAddonRecord[],
  addonId: string,
): InstalledAddonRecord[] {
  return addons.filter((addon) => addon.id !== addonId);
}

export function toggleInstalledAddon(
  addons: readonly InstalledAddonRecord[],
  addonId: string,
  enabled?: boolean,
): InstalledAddonRecord[] {
  return addons.map((addon) =>
    addon.id === addonId
      ? { ...addon, enabled: enabled !== undefined ? enabled : !addon.enabled }
      : addon,
  );
}

/**
 * Revalida o manifesto de um addon instalado, preservando o estado anterior e
 * registrando `lastError` caso a atualização falhe.
 */
export async function refreshInstalledAddon(
  addon: InstalledAddonRecord,
  options: RefreshAddonOptions = {},
): Promise<InstalledAddonRecord> {
  const adapter = options.adapter ?? createStremioAddonAdapter(options);
  const nowIso = options.nowIso ?? new Date().toISOString();
  try {
    const manifest = await adapter.fetchManifest(addon.manifestUrl, options);
    return {
      ...addon,
      manifest,
      lastCheckedAt: nowIso,
      lastError: null,
    };
  } catch (error) {
    const lastError =
      error instanceof StremioAddonAdapterError
        ? { ...error.addonError, addonId: error.addonError.addonId ?? addon.id }
        : {
            code: 'NETWORK_ERROR' as const,
            message: error instanceof Error ? error.message : 'Falha ao atualizar addon.',
            addonId: addon.id,
            url: addon.manifestUrl,
          };
    return {
      ...addon,
      lastCheckedAt: nowIso,
      lastError,
    };
  }
}

function parseRuntimeMinutes(runtime: string | null | undefined): number | null {
  if (!runtime) return null;
  const match = runtime.match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function parseLanguages(language: string | null | undefined): string[] {
  if (!language) return [];
  return language
    .split(/[,;/|]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function mapDetailVideosToEpisodes(
  addonId: string,
  seriesEntityId: string,
  seriesRawId: string,
  meta: AddonMetaDetail,
): SeriesEpisode[] | undefined {
  if (!meta.videos || meta.videos.length === 0) return undefined;
  return meta.videos.map((video, index) => {
    const season = video.season ?? 1;
    const episode = video.episode ?? index + 1;
    return {
      id: makeEpisodeEntityId(addonId, seriesRawId, season, episode),
      videoId: video.id,
      seriesId: seriesEntityId,
      season,
      episode,
      title: video.title,
      overview: video.overview ?? null,
      thumbnailUrl: video.thumbnail ?? null,
      releasedAt: video.released ?? null,
      runtimeMinutes: parseRuntimeMinutes(video.runtime),
    };
  });
}

/**
 * Converte metadados Stremio (`meta`) em `MediaItem` canônico com ID namespaced.
 */
export function addonMetaToMediaItem(
  addon: InstalledAddonRecord,
  meta: AddonMetaPreview | AddonMetaDetail,
): MediaItem {
  const kind = normalizeAddonKind(meta.type);
  const id = makeAddonMediaId(addon.id, kind, meta.id);
  const detail = meta as AddonMetaDetail;
  const hasStreamResource = hasResource(addon.manifest, 'stream', meta.type, meta.id);
  const episodes = mapDetailVideosToEpisodes(addon.id, id, meta.id, detail);

  return {
    id,
    rawId: meta.id,
    kind,
    title: meta.name,
    description: meta.description ?? null,
    genres: meta.genres ? [...meta.genres] : [],
    languages: parseLanguages(detail.language),
    country: detail.country ?? null,
    year: meta.releaseInfo ?? null,
    rating: meta.imdbRating ?? null,
    runtime: meta.runtime ?? null,
    posterUrl: meta.poster ?? null,
    backdropUrl: meta.background ?? null,
    logoUrl: meta.logo ?? null,
    providerId: addon.id,
    providerName: addon.manifest.name,
    providerKind: 'addon',
    isPlayableInApp: hasStreamResource,
    accessStatus: hasStreamResource
      ? addon.isFixture
        ? 'approved_direct'
        : 'user_playlist'
      : 'official_link',
    ...(episodes ? { episodes } : {}),
  };
}

function extractStreamQualityTag(text: string): string | null {
  const match = text.match(/\b(4k|2160p|1440p|1080p|720p|480p|360p|fhd|uhd|hd)\b/i);
  if (!match?.[1]) return null;
  const raw = match[1].toUpperCase();
  if (raw === 'FHD') return '1080p';
  if (/^\d+P$/.test(raw)) return raw.toLowerCase();
  return raw;
}

function extractStreamAudioLanguages(text: string): string[] {
  const langs: string[] = [];
  const lower = text.toLowerCase();
  if (
    /\bpt[-_\s]?br\b/.test(lower) ||
    lower.includes('dublado') ||
    lower.includes('português') ||
    lower.includes('portugues') ||
    lower.includes('áudio br') ||
    lower.includes('audio br')
  ) {
    langs.push('pt-BR');
  }
  if (/\b(en|eng|english|inglês|ingles)\b/.test(lower)) {
    langs.push('en');
  }
  if (/\b(es|spa|spanish|espanhol|español)\b/.test(lower)) {
    langs.push('es');
  }
  if (/\b(ja|jpn|japanese|japonês|japones)\b/.test(lower)) {
    langs.push('ja');
  }
  return Array.from(new Set(langs));
}

/**
 * Converte um candidato seguro de stream em `PlaybackSource`.
 * Candidatos bloqueados pela política de segurança retornam `null`.
 */
export function addonStreamToPlaybackSource(
  addon: InstalledAddonRecord,
  candidate: AddonStreamCandidate,
  isLive: boolean,
): PlaybackSource | null {
  if (candidate.blockedReason) return null;

  const subtitles: SubtitleTrackRef[] = (candidate.subtitles ?? []).map((sub) => ({
    id: sub.id,
    lang: sub.lang,
    label: sub.label ?? sub.lang.toUpperCase(),
    url: sub.url,
  }));

  const sourceId = makeAddonMediaId(addon.id, 'stream', candidate.id);
  const fallbackLabel = candidate.name ?? candidate.description ?? addon.manifest.name;
  const combinedHint = [candidate.name, candidate.description].filter(Boolean).join(' ');
  const quality = combinedHint ? extractStreamQualityTag(combinedHint) : null;
  const audioLanguages = combinedHint ? extractStreamAudioLanguages(combinedHint) : [];

  if (candidate.url) {
    const isProgressive =
      candidate.mimeType === 'video/mp4' || candidate.mimeType === 'video/webm';
    return {
      id: sourceId,
      kind: isProgressive ? 'direct-mp4' : 'direct-hls',
      url: candidate.url,
      label: fallbackLabel,
      ...(quality ? { quality } : {}),
      mimeType: candidate.mimeType ?? null,
      sourceType: 'addon_stream',
      providerId: addon.id,
      providerName: addon.manifest.name,
      isLive,
      ...(subtitles.length > 0 ? { subtitles } : {}),
      ...(audioLanguages.length > 0 ? { audioLanguages } : {}),
      bingeGroup: candidate.bingeGroup ?? null,
      blockedReason: null,
    };
  }

  if (candidate.externalUrl) {
    return {
      id: sourceId,
      kind: 'external-link',
      url: candidate.externalUrl,
      label: candidate.name ?? 'Abrir link externo HTTPS',
      ...(quality ? { quality } : {}),
      mimeType: null,
      sourceType: 'addon_stream',
      providerId: addon.id,
      providerName: addon.manifest.name,
      isLive: false,
      ...(subtitles.length > 0 ? { subtitles } : {}),
      ...(audioLanguages.length > 0 ? { audioLanguages } : {}),
      bingeGroup: candidate.bingeGroup ?? null,
      blockedReason: null,
    };
  }

  if (candidate.ytId) {
    return {
      id: sourceId,
      kind: 'official-embed',
      url: `https://www.youtube-nocookie.com/embed/${candidate.ytId}`,
      label: candidate.name ?? 'Reprodução YouTube (embed)',
      ...(quality ? { quality } : {}),
      mimeType: null,
      sourceType: 'addon_stream',
      providerId: addon.id,
      providerName: addon.manifest.name,
      isLive: false,
      ...(subtitles.length > 0 ? { subtitles } : {}),
      ...(audioLanguages.length > 0 ? { audioLanguages } : {}),
      bingeGroup: candidate.bingeGroup ?? null,
      blockedReason: null,
    };
  }

  return null;
}

function getSupportedKinds(manifest: AddonManifest): MediaKind[] {
  const sourceTypes =
    manifest.types.length > 0
      ? manifest.types
      : manifest.catalogs.map((catalog) => catalog.type);
  const kinds = new Set<MediaKind>();
  for (const type of sourceTypes) {
    kinds.add(normalizeAddonKind(type));
  }
  return Array.from(kinds);
}

function catalogSupportsExtra(
  catalog: AddonManifest['catalogs'][number],
  extraName: string,
): boolean {
  if (catalog.extra?.some((entry) => entry.name === extraName)) return true;
  if (catalog.extraSupported?.includes(extraName)) return true;
  return false;
}

function resolveStremioTypeForKind(manifest: AddonManifest, kind: string): string {
  const normalizedTarget = normalizeAddonKind(kind);
  const exact = manifest.types.find((type) => type.toLowerCase() === kind.toLowerCase());
  if (exact) return exact;
  const matched = manifest.types.find((type) => normalizeAddonKind(type) === normalizedTarget);
  if (matched) return matched;
  const catalogMatch = manifest.catalogs.find(
    (catalog) => normalizeAddonKind(catalog.type) === normalizedTarget,
  );
  return catalogMatch?.type ?? kind;
}

/**
 * Adapta um addon instalado para a interface `CatalogProvider` do núcleo Vito IPTV,
 * garantindo IDs namespaced via `makeAddonMediaId` / `makeEpisodeEntityId`.
 */
export function createAddonCatalogProvider(
  addon: InstalledAddonRecord,
  adapter: CatalogAddonPort,
  options?: AddonRequestOptions,
): CatalogProvider {
  return {
    id: addon.id,
    name: addon.manifest.name,
    kind: 'addon',
    supportedKinds: getSupportedKinds(addon.manifest),

    async listItems(query?: CatalogQuery): Promise<readonly CatalogItem[]> {
      if (!addon.enabled) return [];

      let catalogs = addon.manifest.catalogs.filter((catalog) =>
        hasResource(addon.manifest, 'catalog', catalog.type),
      );

      if (query?.kind && query.kind !== 'all') {
        catalogs = catalogs.filter((catalog) => normalizeAddonKind(catalog.type) === query.kind);
      }

      if (query?.search?.trim()) {
        const searchCapable = catalogs.filter((catalog) => catalogSupportsExtra(catalog, 'search'));
        if (searchCapable.length > 0) catalogs = searchCapable;
      }

      if (query?.genre?.trim()) {
        const genreCapable = catalogs.filter((catalog) => catalogSupportsExtra(catalog, 'genre'));
        if (genreCapable.length > 0) catalogs = genreCapable;
      }

      const items: CatalogItem[] = [];
      const seen = new Set<string>();

      for (const catalog of catalogs) {
        const page = await adapter.getCatalog(
          addon,
          {
            type: catalog.type,
            catalogId: catalog.id,
            search: query?.search,
            genre: query?.genre,
            skip: query?.skip,
          },
          options,
        );

        for (const meta of page.metas) {
          const mediaItem = addonMetaToMediaItem(addon, meta);
          if (seen.has(mediaItem.id)) continue;
          seen.add(mediaItem.id);
          items.push(mediaItemToCatalogItem(mediaItem));
          if (query?.limit !== undefined && items.length >= query.limit) {
            return items;
          }
        }
      }

      return items;
    },

    async getDetails(id: string): Promise<MediaItem | null> {
      const parsed = parseEntityId(id);
      if (parsed.namespace === 'addon' && parsed.providerId !== addon.id.toLowerCase()) {
        return null;
      }
      const stremioType = resolveStremioTypeForKind(addon.manifest, parsed.kind);
      const detail = await adapter.getMeta(addon, stremioType, parsed.rawId, options);
      return detail ? addonMetaToMediaItem(addon, detail) : null;
    },

    async resolveSources(id: string, episodeId?: string): Promise<readonly PlaybackSource[]> {
      const parsed = parseEntityId(id);
      const stremioType = resolveStremioTypeForKind(addon.manifest, parsed.kind);
      let targetRawId = parsed.rawId;

      if (episodeId) {
        const parsedEp = parseEntityId(episodeId);
        if (parsedEp.namespace === 'addon' && parsedEp.kind === 'episode') {
          let resolvedVideoId: string | null = null;
          if (hasResource(addon.manifest, 'meta', stremioType, parsed.rawId)) {
            const detail = await adapter.getMeta(addon, stremioType, parsed.rawId, options);
            const media = detail ? addonMetaToMediaItem(addon, detail) : null;
            const match = media?.episodes?.find((ep) => ep.id === episodeId);
            resolvedVideoId = match?.videoId ?? null;
          }
          if (!resolvedVideoId) {
            const epMatch = episodeId.match(/:s(\d+):e(\d+)$/);
            resolvedVideoId = epMatch ? `${parsed.rawId}:${epMatch[1]}:${epMatch[2]}` : parsedEp.rawId;
          }
          targetRawId = resolvedVideoId;
        } else {
          targetRawId = episodeId;
        }
      }

      const candidates = await adapter.getStreams(addon, stremioType, targetRawId, options);
      const isLive = normalizeAddonKind(stremioType) === 'live';

      return candidates
        .map((candidate) => addonStreamToPlaybackSource(addon, candidate, isLive))
        .filter((source): source is PlaybackSource => source !== null);
    },
  };
}
