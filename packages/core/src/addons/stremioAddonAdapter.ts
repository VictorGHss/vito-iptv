import type {
  AddonCatalogDescriptor,
  AddonCatalogPage,
  AddonCatalogQuery,
  AddonContentType,
  AddonError,
  AddonErrorCode,
  AddonExtraDescriptor,
  AddonManifest,
  AddonMetaDetail,
  AddonMetaPreview,
  AddonRequestOptions,
  AddonResourceDescriptor,
  AddonStreamCandidate,
  AddonVideoEpisode,
  CatalogAddonPort,
  InstalledAddonRecord,
} from '../../../platform-ports/src/index.js';
import {
  classifyStremioStream,
  normalizeAndValidateManifestUrl,
  validateAddonAssetUrl,
  validateAddonUrl,
} from './addonSecurityPolicy.js';

export const DEFAULT_ADDON_TIMEOUT_MS = 12_000;
const CATALOG_HAS_MORE_THRESHOLD = 20;

export interface StremioAddonAdapterOptions extends AddonRequestOptions {
  readonly fetchImpl?: typeof fetch;
}

export class StremioAddonAdapterError extends Error {
  readonly addonError: AddonError;
  readonly code: AddonErrorCode;
  readonly httpStatus?: number | null;
  readonly addonId?: string | null;
  readonly url?: string | null;

  constructor(addonError: AddonError) {
    super(addonError.message);
    this.name = 'StremioAddonAdapterError';
    this.addonError = addonError;
    this.code = addonError.code;
    this.httpStatus = addonError.httpStatus ?? null;
    this.addonId = addonError.addonId ?? null;
    this.url = addonError.url ?? null;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function readOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

function readNullableString(value: unknown): string | null {
  return readOptionalString(value) ?? null;
}

/**
 * Verifica se o manifesto do addon suporta um recurso (string ou objeto descritor),
 * validando opcionalmente `type` e prefixo de `id` (`idPrefixes`).
 */
export function hasResource(
  manifest: AddonManifest,
  resourceName: string,
  type?: string,
  idPrefix?: string,
): boolean {
  const targetResource = resourceName.trim().toLowerCase();
  const targetType = type?.trim();
  const targetId = idPrefix?.trim();

  for (const entry of manifest.resources) {
    if (typeof entry === 'string') {
      if (entry.trim().toLowerCase() !== targetResource) continue;
      const typeOk =
        !targetType || manifest.types.length === 0 || manifest.types.includes(targetType);
      const idOk =
        !targetId ||
        !manifest.idPrefixes ||
        manifest.idPrefixes.length === 0 ||
        manifest.idPrefixes.some((prefix) => targetId.startsWith(prefix));
      if (typeOk && idOk) return true;
      continue;
    }

    if (entry && typeof entry === 'object' && typeof entry.name === 'string') {
      if (entry.name.trim().toLowerCase() !== targetResource) continue;
      const allowedTypes =
        entry.types && entry.types.length > 0 ? entry.types : manifest.types;
      const allowedPrefixes =
        entry.idPrefixes && entry.idPrefixes.length > 0
          ? entry.idPrefixes
          : manifest.idPrefixes;
      const typeOk = !targetType || allowedTypes.length === 0 || allowedTypes.includes(targetType);
      const idOk =
        !targetId ||
        !allowedPrefixes ||
        allowedPrefixes.length === 0 ||
        allowedPrefixes.some((prefix) => targetId.startsWith(prefix));
      if (typeOk && idOk) return true;
    }
  }

  return false;
}

/**
 * Monta URL de catálogo seguindo `{baseUrl}/catalog/{type}/{catalogId}[/{extra}].json`.
 */
export function buildCatalogUrl(baseUrl: string, query: AddonCatalogQuery): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const encodedType = encodeURIComponent(query.type.trim());
  const encodedId = encodeURIComponent(query.catalogId.trim());
  const extras: string[] = [];

  if (typeof query.search === 'string' && query.search.trim()) {
    extras.push(`search=${encodeURIComponent(query.search.trim())}`);
  }
  if (typeof query.genre === 'string' && query.genre.trim()) {
    extras.push(`genre=${encodeURIComponent(query.genre.trim())}`);
  }
  if (typeof query.skip === 'number' && Number.isFinite(query.skip) && query.skip > 0) {
    extras.push(`skip=${Math.floor(query.skip)}`);
  }

  if (extras.length > 0) {
    return `${cleanBase}/catalog/${encodedType}/${encodedId}/${extras.join('&')}.json`;
  }
  return `${cleanBase}/catalog/${encodedType}/${encodedId}.json`;
}

export function buildMetaUrl(baseUrl: string, type: string, rawId: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/meta/${encodeURIComponent(type.trim())}/${encodeURIComponent(rawId.trim())}.json`;
}

export function buildStreamUrl(baseUrl: string, type: string, rawId: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/stream/${encodeURIComponent(type.trim())}/${encodeURIComponent(rawId.trim())}.json`;
}

function parseExtraDescriptor(raw: unknown): AddonExtraDescriptor | null {
  if (!isPlainRecord(raw)) return null;
  const name = readOptionalString(raw.name);
  if (!name) return null;
  const options = Array.isArray(raw.options) ? readStringArray(raw.options) : undefined;
  return {
    name,
    ...(typeof raw.isRequired === 'boolean' ? { isRequired: raw.isRequired } : {}),
    ...(options && options.length > 0 ? { options } : {}),
    ...(typeof raw.optionsLimit === 'number' && Number.isFinite(raw.optionsLimit)
      ? { optionsLimit: Math.floor(raw.optionsLimit) }
      : {}),
  };
}

function parseCatalogDescriptor(raw: unknown): AddonCatalogDescriptor | null {
  if (!isPlainRecord(raw)) return null;
  const type = readOptionalString(raw.type);
  const id = readOptionalString(raw.id);
  if (!type || !id) return null;
  const name = readOptionalString(raw.name);
  const extra = Array.isArray(raw.extra)
    ? raw.extra.map(parseExtraDescriptor).filter((e): e is AddonExtraDescriptor => e !== null)
    : undefined;
  const extraSupported = Array.isArray(raw.extraSupported)
    ? readStringArray(raw.extraSupported)
    : undefined;
  const extraRequired = Array.isArray(raw.extraRequired)
    ? readStringArray(raw.extraRequired)
    : undefined;

  return {
    type,
    id,
    ...(name ? { name } : {}),
    ...(extra && extra.length > 0 ? { extra } : {}),
    ...(extraSupported && extraSupported.length > 0 ? { extraSupported } : {}),
    ...(extraRequired && extraRequired.length > 0 ? { extraRequired } : {}),
  };
}

function parseResourceEntry(raw: unknown): string | AddonResourceDescriptor | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed ? trimmed : null;
  }
  if (!isPlainRecord(raw)) return null;
  const name = readOptionalString(raw.name);
  if (!name) return null;
  const types = Array.isArray(raw.types) ? readStringArray(raw.types) : undefined;
  const idPrefixes = Array.isArray(raw.idPrefixes) ? readStringArray(raw.idPrefixes) : undefined;
  return {
    name,
    ...(types ? { types } : {}),
    ...(idPrefixes ? { idPrefixes } : {}),
  };
}

function parseAddonManifest(
  raw: unknown,
  url: string,
  options?: AddonRequestOptions,
): AddonManifest {
  const invalid = (message: string): never => {
    throw new StremioAddonAdapterError({
      code: 'INVALID_MANIFEST_SCHEMA',
      message,
      url,
    });
  };

  if (!isPlainRecord(raw)) {
    return invalid('Manifesto do addon deve ser um objeto JSON.');
  }

  const id = readOptionalString(raw.id);
  const version = readOptionalString(raw.version);
  const name = readOptionalString(raw.name);

  if (!id || !version || !name) {
    return invalid('Manifesto inválido: campos id, version e name são obrigatórios.');
  }
  if (!Array.isArray(raw.types)) {
    return invalid('Manifesto inválido: campo types deve ser uma lista.');
  }
  if (!Array.isArray(raw.resources)) {
    return invalid('Manifesto inválido: campo resources deve ser uma lista.');
  }
  if (!Array.isArray(raw.catalogs)) {
    return invalid('Manifesto inválido: campo catalogs deve ser uma lista.');
  }

  const types = readStringArray(raw.types);
  const resources = raw.resources
    .map(parseResourceEntry)
    .filter((item): item is string | AddonResourceDescriptor => item !== null);
  const catalogs = raw.catalogs
    .map(parseCatalogDescriptor)
    .filter((item): item is AddonCatalogDescriptor => item !== null);

  if (resources.length === 0) {
    return invalid('Manifesto inválido: nenhum recurso válido declarado.');
  }

  const description = readOptionalString(raw.description);
  const idPrefixes = Array.isArray(raw.idPrefixes) ? readStringArray(raw.idPrefixes) : undefined;
  const hintsRaw = isPlainRecord(raw.behaviorHints) ? raw.behaviorHints : null;
  const behaviorHints = hintsRaw
    ? {
        ...(typeof hintsRaw.configurable === 'boolean'
          ? { configurable: hintsRaw.configurable }
          : {}),
        ...(typeof hintsRaw.configurationRequired === 'boolean'
          ? { configurationRequired: hintsRaw.configurationRequired }
          : {}),
        ...(typeof hintsRaw.adult === 'boolean' ? { adult: hintsRaw.adult } : {}),
        ...(typeof hintsRaw.p2p === 'boolean' ? { p2p: hintsRaw.p2p } : {}),
      }
    : undefined;

  return {
    id,
    version,
    name,
    ...(description ? { description } : {}),
    logo: validateAddonAssetUrl(typeof raw.logo === 'string' ? raw.logo : null, options),
    background: validateAddonAssetUrl(
      typeof raw.background === 'string' ? raw.background : null,
      options,
    ),
    types,
    resources,
    catalogs,
    ...(idPrefixes && idPrefixes.length > 0 ? { idPrefixes } : {}),
    ...(behaviorHints && Object.keys(behaviorHints).length > 0 ? { behaviorHints } : {}),
  };
}

function parseMetaPreview(
  raw: unknown,
  options?: AddonRequestOptions,
): AddonMetaPreview | null {
  if (!isPlainRecord(raw)) return null;
  const id = readOptionalString(raw.id);
  const type = readOptionalString(raw.type);
  const name = readOptionalString(raw.name);
  if (!id || !type || !name) return null;

  const genres = Array.isArray(raw.genres)
    ? readStringArray(raw.genres)
    : Array.isArray(raw.genre)
      ? readStringArray(raw.genre)
      : undefined;

  const releaseInfo =
    readNullableString(raw.releaseInfo) ??
    (typeof raw.year === 'number' || typeof raw.year === 'string' ? String(raw.year) : null);

  return {
    id,
    type,
    name,
    poster: validateAddonAssetUrl(typeof raw.poster === 'string' ? raw.poster : null, options),
    background: validateAddonAssetUrl(
      typeof raw.background === 'string' ? raw.background : null,
      options,
    ),
    logo: validateAddonAssetUrl(typeof raw.logo === 'string' ? raw.logo : null, options),
    description: readNullableString(raw.description),
    releaseInfo,
    imdbRating:
      readNullableString(raw.imdbRating) ??
      (typeof raw.imdbRating === 'number' ? String(raw.imdbRating) : null),
    ...(genres && genres.length > 0 ? { genres } : {}),
    runtime: readNullableString(raw.runtime),
  };
}

function parseSeasonEpisodeFromId(videoId: string): { season?: number; episode?: number } {
  const match = videoId.match(/:(\d+):(\d+)$/);
  if (!match) return {};
  return {
    season: Number(match[1]),
    episode: Number(match[2]),
  };
}

function toFiniteNonNegativeInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return undefined;
}

function parseVideos(rawVideos: unknown, options?: AddonRequestOptions): AddonVideoEpisode[] {
  if (!Array.isArray(rawVideos)) return [];
  const parsed: AddonVideoEpisode[] = [];

  for (const entry of rawVideos) {
    if (!isPlainRecord(entry)) continue;
    const id = readOptionalString(entry.id);
    if (!id) continue;

    const fromId = parseSeasonEpisodeFromId(id);
    const season = toFiniteNonNegativeInt(entry.season) ?? fromId.season;
    const episode =
      toFiniteNonNegativeInt(entry.episode) ??
      toFiniteNonNegativeInt(entry.number) ??
      fromId.episode;
    const title =
      readOptionalString(entry.title) ??
      readOptionalString(entry.name) ??
      (episode !== undefined ? `Episódio ${episode}` : id);

    parsed.push({
      id,
      title,
      ...(season !== undefined ? { season } : {}),
      ...(episode !== undefined ? { episode } : {}),
      overview: readNullableString(entry.overview ?? entry.description),
      thumbnail: validateAddonAssetUrl(
        typeof entry.thumbnail === 'string' ? entry.thumbnail : null,
        options,
      ),
      released: readNullableString(entry.released ?? entry.firstAired),
      runtime: readNullableString(entry.runtime),
    });
  }

  return parsed.sort((a, b) => {
    const seasonA = a.season ?? Number.MAX_SAFE_INTEGER;
    const seasonB = b.season ?? Number.MAX_SAFE_INTEGER;
    if (seasonA !== seasonB) return seasonA - seasonB;

    const epA = a.episode ?? Number.MAX_SAFE_INTEGER;
    const epB = b.episode ?? Number.MAX_SAFE_INTEGER;
    if (epA !== epB) return epA - epB;

    if (a.released && b.released && a.released !== b.released) {
      return a.released.localeCompare(b.released);
    }

    return a.title.localeCompare(b.title);
  });
}

function parseMetaDetail(
  raw: unknown,
  options?: AddonRequestOptions,
): AddonMetaDetail | null {
  const preview = parseMetaPreview(raw, options);
  if (!preview || !isPlainRecord(raw)) return null;

  const cast = Array.isArray(raw.cast) ? readStringArray(raw.cast) : undefined;
  const director = Array.isArray(raw.director)
    ? readStringArray(raw.director)
    : typeof raw.director === 'string' && raw.director.trim()
      ? [raw.director.trim()]
      : undefined;
  const videos = Array.isArray(raw.videos) ? parseVideos(raw.videos, options) : undefined;

  return {
    ...preview,
    ...(cast && cast.length > 0 ? { cast } : {}),
    ...(director && director.length > 0 ? { director } : {}),
    country: readNullableString(raw.country),
    language: readNullableString(raw.language),
    ...(videos ? { videos } : {}),
  };
}

function mergeOptions(
  defaults: AddonRequestOptions,
  overrides?: AddonRequestOptions,
): AddonRequestOptions {
  return {
    timeoutMs: overrides?.timeoutMs ?? defaults.timeoutMs ?? DEFAULT_ADDON_TIMEOUT_MS,
    signal: overrides?.signal ?? defaults.signal,
    allowDebugLoopback: overrides?.allowDebugLoopback ?? defaults.allowDebugLoopback ?? false,
  };
}

function classifyNetworkError(
  error: unknown,
  timedOut: boolean,
  url: string,
  addonId?: string | null,
): StremioAddonAdapterError {
  if (error instanceof StremioAddonAdapterError) return error;

  if (timedOut) {
    return new StremioAddonAdapterError({
      code: 'NETWORK_TIMEOUT',
      message: 'Tempo limite excedido ao consultar o addon.',
      addonId: addonId ?? null,
      url,
    });
  }

  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : '';

  if (name === 'AbortError') {
    return new StremioAddonAdapterError({
      code: 'NETWORK_ERROR',
      message: 'Requisição ao addon foi cancelada.',
      addonId: addonId ?? null,
      url,
    });
  }

  if (
    error instanceof TypeError &&
    /failed to fetch|cors|networkerror when attempting to fetch/i.test(message)
  ) {
    return new StremioAddonAdapterError({
      code: 'CORS_BLOCKED',
      message:
        'A requisição foi bloqueada por política CORS ou indisponibilidade de rede no navegador.',
      addonId: addonId ?? null,
      url,
    });
  }

  return new StremioAddonAdapterError({
    code: 'NETWORK_ERROR',
    message: `Falha de rede ao consultar o addon: ${message}`,
    addonId: addonId ?? null,
    url,
  });
}

async function fetchAddonJson(
  url: string,
  fetchImpl: typeof fetch,
  options: AddonRequestOptions,
  context: {
    readonly addonId?: string | null;
    readonly schemaErrorCode: 'INVALID_MANIFEST_SCHEMA' | 'INVALID_RESPONSE_SCHEMA';
    readonly allowNotFoundAsNull?: boolean;
  },
): Promise<unknown> {
  const urlCheck = validateAddonUrl(url, options);
  if (!urlCheck.ok) {
    throw new StremioAddonAdapterError({
      ...urlCheck.error,
      addonId: context.addonId ?? null,
    });
  }

  const controller = new AbortController();
  const timeoutMs = Math.max(100, options.timeoutMs ?? DEFAULT_ADDON_TIMEOUT_MS);
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new StremioAddonAdapterError({
        code: 'NETWORK_ERROR',
        message: 'Requisição ao addon foi cancelada.',
        addonId: context.addonId ?? null,
        url: urlCheck.url,
      });
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetchImpl(urlCheck.url, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (error) {
    throw classifyNetworkError(error, timedOut, urlCheck.url, context.addonId);
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  if (typeof response.url === 'string' && response.url.length > 0) {
    const finalUrlCheck = validateAddonUrl(response.url, options);
    if (!finalUrlCheck.ok) {
      throw new StremioAddonAdapterError({
        ...finalUrlCheck.error,
        message: `Redirecionamento bloqueado pela política de segurança: ${finalUrlCheck.error.message}`,
        addonId: context.addonId ?? null,
      });
    }
  }

  if (context.allowNotFoundAsNull && response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new StremioAddonAdapterError({
      code: 'HTTP_ERROR',
      message: `Addon retornou status HTTP ${response.status}.`,
      httpStatus: response.status,
      addonId: context.addonId ?? null,
      url: urlCheck.url,
    });
  }

  try {
    return await response.json();
  } catch {
    throw new StremioAddonAdapterError({
      code: context.schemaErrorCode,
      message: 'Resposta do addon não contém JSON válido.',
      addonId: context.addonId ?? null,
      url: urlCheck.url,
    });
  }
}

/**
 * Cria um adaptador HTTP JSON stateless compatível com o Stremio Addon Protocol.
 * Não envia credenciais, cookies ou cabeçalhos customizados.
 */
export function createStremioAddonAdapter(
  defaultOptions: StremioAddonAdapterOptions = {},
): CatalogAddonPort {
  const resolveFetch = (): typeof fetch => {
    if (defaultOptions.fetchImpl) return defaultOptions.fetchImpl;
    if (typeof globalThis.fetch === 'function') return globalThis.fetch.bind(globalThis);
    throw new StremioAddonAdapterError({
      code: 'NETWORK_ERROR',
      message: 'API fetch indisponível neste ambiente.',
    });
  };

  return {
    async fetchManifest(
      manifestUrl: string,
      options?: AddonRequestOptions,
    ): Promise<AddonManifest> {
      const merged = mergeOptions(defaultOptions, options);
      const normalized = normalizeAndValidateManifestUrl(manifestUrl, merged);
      if (!normalized.ok) {
        throw new StremioAddonAdapterError(normalized.error);
      }

      const payload = await fetchAddonJson(normalized.manifestUrl, resolveFetch(), merged, {
        schemaErrorCode: 'INVALID_MANIFEST_SCHEMA',
      });
      return parseAddonManifest(payload, normalized.manifestUrl, merged);
    },

    async getCatalog(
      addon: InstalledAddonRecord,
      query: AddonCatalogQuery,
      options?: AddonRequestOptions,
    ): Promise<AddonCatalogPage> {
      const merged = mergeOptions(defaultOptions, options);
      if (!hasResource(addon.manifest, 'catalog', query.type)) {
        throw new StremioAddonAdapterError({
          code: 'RESOURCE_NOT_SUPPORTED',
          message: `O addon "${addon.manifest.name}" não suporta catálogo para "${query.type}".`,
          addonId: addon.id,
        });
      }

      const url = buildCatalogUrl(addon.baseUrl, query);
      const payload = await fetchAddonJson(url, resolveFetch(), merged, {
        addonId: addon.id,
        schemaErrorCode: 'INVALID_RESPONSE_SCHEMA',
      });

      if (!isPlainRecord(payload) || !Array.isArray(payload.metas)) {
        throw new StremioAddonAdapterError({
          code: 'INVALID_RESPONSE_SCHEMA',
          message: 'Resposta de catálogo inválida: lista "metas" ausente.',
          addonId: addon.id,
          url,
        });
      }

      const metas = payload.metas
        .map((item) => parseMetaPreview(item, merged))
        .filter((item): item is AddonMetaPreview => item !== null);
      const skip =
        typeof query.skip === 'number' && Number.isFinite(query.skip) && query.skip > 0
          ? Math.floor(query.skip)
          : 0;
      const hasMore =
        typeof payload.hasMore === 'boolean'
          ? payload.hasMore
          : metas.length >= CATALOG_HAS_MORE_THRESHOLD;

      return { metas, skip, hasMore };
    },

    async getMeta(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
      options?: AddonRequestOptions,
    ): Promise<AddonMetaDetail | null> {
      const merged = mergeOptions(defaultOptions, options);
      if (!hasResource(addon.manifest, 'meta', type, rawId)) {
        throw new StremioAddonAdapterError({
          code: 'RESOURCE_NOT_SUPPORTED',
          message: `O addon "${addon.manifest.name}" não suporta metadados para "${type}/${rawId}".`,
          addonId: addon.id,
        });
      }

      const url = buildMetaUrl(addon.baseUrl, type, rawId);
      const payload = await fetchAddonJson(url, resolveFetch(), merged, {
        addonId: addon.id,
        schemaErrorCode: 'INVALID_RESPONSE_SCHEMA',
        allowNotFoundAsNull: true,
      });

      if (payload === null) return null;
      if (!isPlainRecord(payload)) {
        throw new StremioAddonAdapterError({
          code: 'INVALID_RESPONSE_SCHEMA',
          message: 'Resposta de metadados inválida: esperado objeto JSON.',
          addonId: addon.id,
          url,
        });
      }

      if (payload.meta === null || payload.meta === undefined) {
        return null;
      }

      const parsed = parseMetaDetail(payload.meta, merged);
      if (!parsed) {
        throw new StremioAddonAdapterError({
          code: 'INVALID_RESPONSE_SCHEMA',
          message: 'Resposta de metadados inválida: objeto "meta" incompleto.',
          addonId: addon.id,
          url,
        });
      }
      return parsed;
    },

    async getStreams(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
      options?: AddonRequestOptions,
    ): Promise<readonly AddonStreamCandidate[]> {
      const merged = mergeOptions(defaultOptions, options);
      if (!hasResource(addon.manifest, 'stream', type, rawId)) {
        throw new StremioAddonAdapterError({
          code: 'RESOURCE_NOT_SUPPORTED',
          message: `O addon "${addon.manifest.name}" não suporta streams para "${type}/${rawId}".`,
          addonId: addon.id,
        });
      }

      const url = buildStreamUrl(addon.baseUrl, type, rawId);
      const payload = await fetchAddonJson(url, resolveFetch(), merged, {
        addonId: addon.id,
        schemaErrorCode: 'INVALID_RESPONSE_SCHEMA',
      });

      if (!isPlainRecord(payload) || !Array.isArray(payload.streams)) {
        throw new StremioAddonAdapterError({
          code: 'INVALID_RESPONSE_SCHEMA',
          message: 'Resposta de streams inválida: lista "streams" ausente.',
          addonId: addon.id,
          url,
        });
      }

      return payload.streams.map((rawStream, index) =>
        classifyStremioStream(rawStream, index, merged),
      );
    },
  };
}
