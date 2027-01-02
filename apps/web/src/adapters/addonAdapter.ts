import {
  isPrivateOrLoopbackHost,
  makeAddonMediaId,
  makeEpisodeEntityId,
  type MediaItem,
  type MediaKind,
  type PlaybackSource,
  type SeriesEpisode,
} from '../../../../packages/core/src/index.js';
import type {
  AddonCatalogPage,
  AddonCatalogQuery,
  AddonContentType,
  AddonError,
  AddonManifest,
  AddonMetaDetail,
  AddonMetaPreview,
  AddonRequestOptions,
  AddonStreamCandidate,
  CatalogAddonPort,
  InstalledAddonRecord,
} from '../../../../packages/platform-ports/src/index.js';

export const STREMIO_ADDONS_STORAGE_KEY = 'vito_iptv_stremio_addons_v1';
export const STREMIO_FIXTURE_ENABLED_KEY = 'vito_iptv_stremio_fixture_enabled_v1';
export const FIXTURE_ADDON_ID = 'org.vito.qa.public-domain';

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
}

function makeAddonError(
  code: AddonError['code'],
  message: string,
  extra?: Partial<Pick<AddonError, 'httpStatus' | 'addonId' | 'url'>>,
): AddonError {
  return { code, message, ...extra };
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage indisponível
  }
  return null;
}

function normalizeManifestUrl(input: string): NormalizedManifestUrlResult | NormalizedManifestUrlError {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: makeAddonError('INVALID_URL', 'Informe a URL HTTPS do manifest.json do addon.'),
    };
  }
  const normalized = trimmed.replace(/^stremio:\/\//i, 'https://');
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false,
      error: makeAddonError('INVALID_URL', 'Endereço de manifesto inválido.', { url: trimmed }),
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: makeAddonError(
        'INSECURE_PROTOCOL',
        'Apenas addons servidos por HTTPS são permitidos (HTTP bloqueado por segurança).',
        { url: normalized },
      ),
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: makeAddonError(
        'INVALID_URL',
        'URLs de manifesto com credenciais embutidas não são permitidas.',
        { url: normalized },
      ),
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      error: makeAddonError(
        'PRIVATE_HOST_BLOCKED',
        `Host local ou rede privada (${parsed.hostname}) bloqueado por proteção anti-SSRF.`,
        { url: normalized },
      ),
    };
  }

  if (!parsed.pathname.endsWith('/manifest.json')) {
    parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/manifest.json`;
  }
  const manifestUrl = parsed.toString();
  const baseUrl = manifestUrl.slice(0, -'/manifest.json'.length);
  return { ok: true, manifestUrl, baseUrl };
}

function isValidManifest(value: unknown): value is AddonManifest {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    v.id.trim().length > 0 &&
    typeof v.version === 'string' &&
    typeof v.name === 'string' &&
    Array.isArray(v.types) &&
    Array.isArray(v.resources) &&
    Array.isArray(v.catalogs)
  );
}

async function fetchJsonSafe(
  url: string,
  addonId: string | null,
  options?: AddonRequestOptions,
): Promise<unknown> {
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const signal = options?.signal;
  const abortHandler = () => controller.abort();
  signal?.addEventListener('abort', abortHandler);

  try {
    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw makeAddonError(
        'HTTP_ERROR',
        `O addon respondeu com HTTP ${res.status}.`,
        { httpStatus: res.status, addonId, url },
      );
    }
    try {
      return await res.json();
    } catch {
      throw makeAddonError(
        'INVALID_RESPONSE_SCHEMA',
        'A resposta do addon não contém JSON válido.',
        { addonId, url },
      );
    }
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
      throw err;
    }
    if (controller.signal.aborted) {
      throw makeAddonError(
        'NETWORK_TIMEOUT',
        'Tempo limite esgotado ao consultar o addon.',
        { addonId, url },
      );
    }
    throw makeAddonError(
      'CORS_BLOCKED',
      'Não foi possível acessar o addon pelo navegador (verifique CORS ou conexão de rede).',
      { addonId, url },
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortHandler);
  }
}

const FIXTURE_MANIFEST: AddonManifest = {
  id: FIXTURE_ADDON_ID,
  version: '1.0.0',
  name: 'Catálogo Público QA (Exemplo Local)',
  description:
    'Fixture local com títulos demonstrativos de domínio público / QA técnico para validar Filmes, Séries, Anime, retomada VOD e bloqueio de P2P.',
  types: ['movie', 'series', 'anime'],
  resources: ['catalog', 'meta', 'stream'],
  catalogs: [
    { type: 'movie', id: 'vito-qa-movies', name: 'Filmes QA' },
    { type: 'series', id: 'vito-qa-series', name: 'Séries QA' },
    { type: 'anime', id: 'vito-qa-anime', name: 'Anime QA' },
  ],
};

const FIXTURE_METAS: readonly AddonMetaDetail[] = [
  {
    id: 'qa-movie-sintel-demo',
    type: 'movie',
    name: 'Horizonte Aberto (Demo HLS QA)',
    description:
      'Item demonstrativo local para validação do fluxo de Filme no app (detalhes, seleção de fonte HTTPS, player HLS/MP4 e Continuar Assistindo).',
    releaseInfo: '2026',
    imdbRating: 'QA',
    genres: ['Aventura', 'Demo QA'],
    runtime: '10 min',
    country: 'INT',
    language: 'pt-BR',
  },
  {
    id: 'qa-series-orbita',
    type: 'series',
    name: 'Sinal em Órbita (Série QA)',
    description:
      'Série sintética local com duas temporadas para validar abas de temporadas, episódios, retomada por episódio e filtros de segurança.',
    releaseInfo: '2025-2026',
    imdbRating: 'QA',
    genres: ['Ficção', 'Demo QA'],
    runtime: '10 min/ep',
    country: 'BR',
    language: 'pt-BR',
    videos: [
      {
        id: 'qa-series-orbita:1:1',
        title: 'Primeiro Contato',
        season: 1,
        episode: 1,
        runtime: '10 min',
        overview: 'Episódio de referência para validação do player HLS e histórico.',
      },
      {
        id: 'qa-series-orbita:1:2',
        title: 'Frequência Aberta',
        season: 1,
        episode: 2,
        runtime: '10 min',
        overview: 'Episódio de referência para troca de faixa e progresso persistente.',
      },
      {
        id: 'qa-series-orbita:2:1',
        title: 'Nova Órbita',
        season: 2,
        episode: 1,
        runtime: '10 min',
        overview: 'Abertura da temporada 2 para testar alternância entre temporadas.',
      },
    ],
  },
  {
    id: 'qa-anime-nebulosa',
    type: 'anime',
    name: 'Crônicas de Nebulosa (Anime QA)',
    description:
      'Anime sintético local para validar a aba Anime, episódios e exibição honesta de fontes reproduzíveis vs bloqueadas.',
    releaseInfo: '2026',
    imdbRating: 'QA',
    genres: ['Anime', 'Ação', 'Demo QA'],
    runtime: '10 min/ep',
    country: 'JP',
    language: 'jpn',
    videos: [
      {
        id: 'qa-anime-nebulosa:1:1',
        title: 'Prólogo Azul',
        season: 1,
        episode: 1,
        runtime: '10 min',
        overview: 'Episódio demonstrativo em fluxo HLS de referência.',
      },
      {
        id: 'qa-anime-nebulosa:1:2',
        title: 'Pulso Ciano',
        season: 1,
        episode: 2,
        runtime: '10 min',
        overview: 'Segundo episódio demonstrativo.',
      },
    ],
  },
];

function createFixtureAddon(enabled = false): InstalledAddonRecord {
  const now = new Date().toISOString();
  return {
    id: FIXTURE_ADDON_ID,
    manifestUrl: 'https://fixture.vito-iptv.invalid/manifest.json',
    baseUrl: 'https://fixture.vito-iptv.invalid',
    manifest: FIXTURE_MANIFEST,
    enabled,
    installedAt: now,
    userAuthorizedAt: now,
    isFixture: true,
  };
}

function getFixtureStreams(rawId: string): readonly AddonStreamCandidate[] {
  return [
    {
      id: `${rawId}:mux-hls`,
      name: 'HLS QA • Referência',
      description: 'Mux QA HLS público (1080p adaptativo, já aprovado no catálogo)',
      url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      mimeType: 'application/x-mpegURL',
    },
    {
      id: `${rawId}:official-info`,
      name: 'Página Oficial (Exemplo)',
      description: 'Demonstração de link externo oficial sem proxy',
      externalUrl: 'https://peach.blender.org/',
    },
    {
      id: `${rawId}:blocked-p2p`,
      name: 'P2P / Magnet',
      description: 'Exemplo sintético de fonte rejeitada pela política de segurança',
      blockedReason: 'P2P/magnet bloqueado: o Vito IPTV aceita apenas HTTPS direto.',
    },
    {
      id: `${rawId}:blocked-http`,
      name: 'HTTP Inseguro',
      description: 'Exemplo sintético de cleartext rejeitado',
      url: 'http://insecure.example.invalid/stream.mp4',
      blockedReason: 'HTTP sem TLS bloqueado pela política de segurança.',
    },
  ];
}

function mapAddonTypeToMediaKind(type: string): MediaKind {
  const lower = type.toLowerCase();
  if (lower === 'anime') return 'anime';
  if (lower === 'series') return 'series';
  if (lower === 'movie') return 'movie';
  return 'live';
}

function inferMimeType(
  url: string,
  declared?: AddonStreamCandidate['mimeType'],
): 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm' {
  if (declared) return declared;
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith('.webm')) return 'video/webm';
    if (pathname.endsWith('.mp4') || pathname.endsWith('.m4v')) return 'video/mp4';
    if (pathname.endsWith('.ts')) return 'video/mp2t';
  } catch {
    // Fallback HLS
  }
  return 'application/x-mpegURL';
}

function addonMetaToMediaItem(
  addon: InstalledAddonRecord,
  meta: AddonMetaPreview | AddonMetaDetail,
): MediaItem {
  const kind = mapAddonTypeToMediaKind(meta.type);
  const fullId = makeAddonMediaId(addon.id, kind, meta.id);
  const detail = meta as AddonMetaDetail;
  const episodes: SeriesEpisode[] | undefined = Array.isArray(detail.videos)
    ? detail.videos.map((v, idx) => {
        const season = typeof v.season === 'number' ? v.season : 1;
        const episode = typeof v.episode === 'number' ? v.episode : idx + 1;
        return {
          id: makeEpisodeEntityId(addon.id, meta.id, season, episode),
          videoId: v.id,
          seriesId: fullId,
          season,
          episode,
          title: v.title,
          overview: v.overview ?? null,
          thumbnailUrl: v.thumbnail ?? null,
          releasedAt: v.released ?? null,
          runtimeMinutes: null,
        };
      })
    : undefined;

  return {
    id: fullId,
    rawId: meta.id,
    kind,
    title: meta.name,
    description: meta.description ?? null,
    genres: meta.genres ?? [kind === 'anime' ? 'Anime' : kind === 'series' ? 'Séries' : 'Filmes'],
    languages: detail.language ? [detail.language] : ['und'],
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
    isPlayableInApp: true,
    accessStatus: 'user_playlist',
    episodes,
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
    const label = candidate.name ?? candidate.description ?? 'Fonte de Addon';

    if (candidate.blockedReason) {
      blocked.push({ label, reason: candidate.blockedReason });
      continue;
    }

    if (candidate.externalUrl && !candidate.url) {
      try {
        const parsed = new URL(candidate.externalUrl);
        if (parsed.protocol === 'https:' && !isPrivateOrLoopbackHost(parsed.hostname)) {
          external.push({
            id: `${addon.id}:${candidate.id}:ext`,
            kind: 'external-link',
            url: parsed.toString(),
            label,
            mimeType: null,
            sourceType: 'addon_stream',
            providerId: addon.id,
            providerName: addon.manifest.name,
            isLive: false,
          });
        } else {
          blocked.push({ label, reason: 'Link externo não usa HTTPS público.' });
        }
      } catch {
        blocked.push({ label, reason: 'Link externo malformado.' });
      }
      continue;
    }

    if (!candidate.url) {
      blocked.push({
        label,
        reason: candidate.ytId
          ? 'Stream YouTube/embed não suportado diretamente.'
          : 'Fonte sem URL HTTPS direta (possível P2P/magnet).',
      });
      continue;
    }

    if (/^magnet:/i.test(candidate.url)) {
      blocked.push({ label, reason: 'Protocolo P2P/magnet bloqueado pela política de segurança.' });
      continue;
    }

    let parsed: URL;
    try {
      parsed = new URL(candidate.url);
    } catch {
      blocked.push({ label, reason: 'URL de stream inválida.' });
      continue;
    }

    if (parsed.protocol !== 'https:') {
      blocked.push({ label, reason: 'HTTP sem TLS bloqueado (exige HTTPS).' });
      continue;
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      blocked.push({ label, reason: `Host privado/local (${parsed.hostname}) bloqueado (anti-SSRF).` });
      continue;
    }

    const mimeType = inferMimeType(parsed.toString(), candidate.mimeType);
    const kind: PlaybackSource['kind'] =
      mimeType === 'video/mp4' || mimeType === 'video/webm' ? 'direct-mp4' : 'direct-hls';

    const safeSubtitles = candidate.subtitles
      ?.filter((sub) => {
        try {
          const subUrl = new URL(sub.url);
          return subUrl.protocol === 'https:' && !isPrivateOrLoopbackHost(subUrl.hostname);
        } catch {
          return false;
        }
      })
      .map((sub) => ({
        id: sub.id,
        lang: sub.lang,
        label: sub.label?.trim() || sub.lang.toUpperCase(),
        url: sub.url,
      }));

    playable.push({
      id: `${addon.id}:${candidate.id}`,
      kind,
      url: parsed.toString(),
      label: candidate.ignoredProxyHeaders
        ? `${label} (headers ignorados)`
        : label,
      quality: candidate.description ?? null,
      mimeType,
      sourceType: 'addon_stream',
      providerId: addon.id,
      providerName: addon.manifest.name,
      isLive,
      subtitles: safeSubtitles && safeSubtitles.length > 0 ? safeSubtitles : undefined,
      bingeGroup: candidate.bingeGroup ?? null,
    });
  }

  return { playable, external, blocked };
}

function loadInstalledAddons(): InstalledAddonRecord[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STREMIO_ADDONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is InstalledAddonRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as InstalledAddonRecord).id === 'string' &&
        typeof (item as InstalledAddonRecord).manifestUrl === 'string' &&
        typeof (item as InstalledAddonRecord).baseUrl === 'string' &&
        isValidManifest((item as InstalledAddonRecord).manifest) &&
        !(item as InstalledAddonRecord).isFixture,
    );
  } catch {
    return [];
  }
}

function saveInstalledAddons(addons: readonly InstalledAddonRecord[]): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const persisted = addons.filter((a) => !a.isFixture);
    storage.setItem(STREMIO_ADDONS_STORAGE_KEY, JSON.stringify(persisted));
    return true;
  } catch {
    return false;
  }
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

function createFallbackPort(): CatalogAddonPort {
  return {
    async fetchManifest(manifestUrl: string, options?: AddonRequestOptions): Promise<AddonManifest> {
      const normalized = normalizeManifestUrl(manifestUrl);
      if (!normalized.ok) {
        if (!options?.allowDebugLoopback) throw normalized.error;
      }
      const url = normalized.ok ? normalized.manifestUrl : manifestUrl;
      const data = await fetchJsonSafe(url, null, options);
      if (!isValidManifest(data)) {
        throw makeAddonError(
          'INVALID_MANIFEST_SCHEMA',
          'O manifest.json não segue o esquema mínimo esperado (id, version, name, types, resources, catalogs).',
          { url },
        );
      }
      return data;
    },

    async getCatalog(
      addon: InstalledAddonRecord,
      query: AddonCatalogQuery,
      options?: AddonRequestOptions,
    ): Promise<AddonCatalogPage> {
      if (addon.isFixture) {
        const metas = FIXTURE_METAS.filter((m) => m.type === query.type).filter((m) =>
          query.search ? m.name.toLowerCase().includes(query.search.toLowerCase()) : true,
        );
        return { metas, skip: query.skip ?? 0, hasMore: false };
      }
      const extras: string[] = [];
      if (query.search) extras.push(`search=${encodeURIComponent(query.search)}`);
      if (query.genre) extras.push(`genre=${encodeURIComponent(query.genre)}`);
      if (query.skip && query.skip > 0) extras.push(`skip=${query.skip}`);
      const extraSegment = extras.length > 0 ? `/${extras.join('&')}` : '';
      const url = `${addon.baseUrl}/catalog/${encodeURIComponent(query.type)}/${encodeURIComponent(query.catalogId)}${extraSegment}.json`;
      const data = await fetchJsonSafe(url, addon.id, options);
      const metas =
        data && typeof data === 'object' && Array.isArray((data as { metas?: unknown }).metas)
          ? ((data as { metas: AddonMetaPreview[] }).metas)
          : [];
      return { metas, skip: query.skip ?? 0, hasMore: metas.length >= 20 };
    },

    async getMeta(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
      options?: AddonRequestOptions,
    ): Promise<AddonMetaDetail | null> {
      if (addon.isFixture) {
        return FIXTURE_METAS.find((m) => m.id === rawId && m.type === type) ?? null;
      }
      const url = `${addon.baseUrl}/meta/${encodeURIComponent(type)}/${encodeURIComponent(rawId)}.json`;
      const data = await fetchJsonSafe(url, addon.id, options);
      if (data && typeof data === 'object' && 'meta' in data) {
        const meta = (data as { meta?: unknown }).meta;
        if (meta && typeof meta === 'object') return meta as AddonMetaDetail;
      }
      return null;
    },

    async getStreams(
      addon: InstalledAddonRecord,
      type: AddonContentType | string,
      rawId: string,
      options?: AddonRequestOptions,
    ): Promise<readonly AddonStreamCandidate[]> {
      if (addon.isFixture) {
        return getFixtureStreams(rawId);
      }
      const url = `${addon.baseUrl}/stream/${encodeURIComponent(type)}/${encodeURIComponent(rawId)}.json`;
      const data = await fetchJsonSafe(url, addon.id, options);
      if (!data || typeof data !== 'object' || !Array.isArray((data as { streams?: unknown }).streams)) {
        return [];
      }
      const rawStreams = (data as { streams: Record<string, unknown>[] }).streams;
      return rawStreams.map((s, idx) => {
        const behaviorHints =
          s.behaviorHints && typeof s.behaviorHints === 'object'
            ? (s.behaviorHints as Record<string, unknown>)
            : null;
        const ignoredProxyHeaders = Boolean(behaviorHints && behaviorHints.proxyHeaders);
        const infoHash = typeof s.infoHash === 'string' && s.infoHash.trim().length > 0;
        const blockedReason = infoHash
          ? 'Fonte P2P/torrent (infoHash) bloqueada pela política de segurança.'
          : null;
        return {
          id: `s-${idx}`,
          name: typeof s.name === 'string' ? s.name : undefined,
          description:
            typeof s.description === 'string'
              ? s.description
              : typeof s.title === 'string'
                ? s.title
                : undefined,
          url: !infoHash && typeof s.url === 'string' ? s.url : null,
          externalUrl: typeof s.externalUrl === 'string' ? s.externalUrl : null,
          ytId: typeof s.ytId === 'string' ? s.ytId : null,
          bingeGroup:
            behaviorHints && typeof behaviorHints.bingeGroup === 'string'
              ? behaviorHints.bingeGroup
              : null,
          notWebReady: Boolean(behaviorHints?.notWebReady),
          ignoredProxyHeaders,
          blockedReason,
        };
      });
    },
  };
}

let cachedBundle: AddonAdapterBundle | null = null;

/**
 * Ponto único de integração para addons compatíveis com protocolo Stremio.
 * Fallback local seguro até a conexão direta com packages/core/src/addons na integração final.
 */
export function getAddonAdapterBundle(): AddonAdapterBundle {
  if (cachedBundle) return cachedBundle;
  cachedBundle = {
    storageKey: STREMIO_ADDONS_STORAGE_KEY,
    port: createFallbackPort(),
    normalizeManifestUrl,
    loadInstalledAddons,
    saveInstalledAddons,
    loadFixtureEnabled,
    saveFixtureEnabled,
    createFixtureAddon,
    addonMetaToMediaItem,
    resolveSafeStreamCandidates,
  };
  return cachedBundle;
}
