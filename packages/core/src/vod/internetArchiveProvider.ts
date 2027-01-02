import type { SubtitleTrackRef } from '../../../platform-ports/src/index.js';
import type { MediaItem, PlaybackSource } from '../contracts.js';
import { isPrivateOrLoopbackHost } from '../streamGuard.js';
import {
  AUTHORIZED_VOD_PROVIDER_ID,
  authorizedVodToMediaItem,
  type AuthorizedVodItem,
  type AuthorizedVodSourceRecord,
} from './authorizedVodCatalog.js';

export const INTERNET_ARCHIVE_PROVIDER_ID = AUTHORIZED_VOD_PROVIDER_ID;
export const INTERNET_ARCHIVE_DEFAULT_TIMEOUT_MS = 12_000;
export const ALLOWED_IA_COLLECTIONS = [
  'feature_films',
  'classic_tv',
  'classic_cartoons',
  'opensource_movies',
] as const;

export type AllowedIaCollection = (typeof ALLOWED_IA_COLLECTIONS)[number];

export type InternetArchiveErrorCode =
  | 'INVALID_QUERY'
  | 'INVALID_IDENTIFIER'
  | 'INVALID_URL'
  | 'NETWORK_TIMEOUT'
  | 'NETWORK_OFFLINE'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export interface InternetArchiveRequestOptions {
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly rows?: number;
  readonly page?: number;
  readonly collections?: readonly AllowedIaCollection[];
}

export interface InternetArchiveSearchResult {
  readonly ok: boolean;
  readonly items: readonly AuthorizedVodItem[];
  readonly total: number;
  readonly query: string;
  readonly offline: boolean;
  readonly errorCode: InternetArchiveErrorCode | null;
  readonly error: string | null;
}

export interface InternetArchiveResolveResult {
  readonly ok: boolean;
  readonly identifier: string;
  readonly item: AuthorizedVodItem | null;
  readonly mediaItem: MediaItem | null;
  readonly sources: readonly PlaybackSource[];
  readonly subtitles: readonly SubtitleTrackRef[];
  readonly posterUrl: string | null;
  readonly offline: boolean;
  readonly errorCode: InternetArchiveErrorCode | null;
  readonly error: string | null;
}

interface IaMetadataFile {
  readonly name?: string;
  readonly format?: string;
  readonly size?: string | number;
  readonly height?: string | number;
  readonly width?: string | number;
  readonly length?: string | number;
}

interface IaMetadataPayload {
  readonly metadata?: Record<string, unknown>;
  readonly files?: readonly IaMetadataFile[];
}

const IA_IDENTIFIER_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,179}$/;
const MAX_IA_URL_LENGTH = 2048;

/**
 * Restringe URLs da busca/resolução ao domínio oficial HTTPS do Internet Archive
 * e bloqueia hosts privados/loopback (anti-SSRF).
 */
export function isSafeArchiveHttpsUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_IA_URL_LENGTH) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) return false;
    return host === 'archive.org' || host.endsWith('.archive.org');
  } catch {
    return false;
  }
}

export function isValidArchiveIdentifier(identifier: string): boolean {
  const trimmed = identifier.trim();
  if (!IA_IDENTIFIER_REGEX.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  return true;
}

export function buildInternetArchivePosterUrl(identifier: string): string | null {
  if (!isValidArchiveIdentifier(identifier)) return null;
  return `https://archive.org/services/img/${encodeURIComponent(identifier.trim())}`;
}

export function buildInternetArchiveMetadataUrl(identifier: string): string | null {
  if (!isValidArchiveIdentifier(identifier)) return null;
  return `https://archive.org/metadata/${encodeURIComponent(identifier.trim())}`;
}

export function buildInternetArchiveDownloadUrl(identifier: string, filename: string): string | null {
  if (!isValidArchiveIdentifier(identifier)) return null;
  const cleanFile = filename.trim().replace(/^\/+/, '');
  if (!cleanFile || cleanFile.includes('..')) return null;
  const encodedPath = cleanFile
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url = `https://archive.org/download/${encodeURIComponent(identifier.trim())}/${encodedPath}`;
  return isSafeArchiveHttpsUrl(url) ? url : null;
}

function sanitizeLuceneTerm(raw: string): string {
  return raw
    .replace(/[+\-!(){}[\]^"~*?:\\/&|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function filterAllowedCollections(
  collections?: readonly AllowedIaCollection[],
): readonly AllowedIaCollection[] {
  if (!collections || collections.length === 0) return ALLOWED_IA_COLLECTIONS;
  const allowed = new Set<string>(ALLOWED_IA_COLLECTIONS);
  const filtered = collections.filter((c): c is AllowedIaCollection => allowed.has(c));
  return filtered.length > 0 ? filtered : ALLOWED_IA_COLLECTIONS;
}

/**
 * Monta URL da API oficial `archive.org/advancedsearch.php` estritamente restrita
 * às coleções abertas aprovadas (`feature_films`, `classic_tv`, `classic_cartoons`, `opensource_movies`).
 */
export function buildInternetArchiveSearchUrl(
  query: string,
  options?: Pick<InternetArchiveRequestOptions, 'rows' | 'page' | 'collections'>,
): string | null {
  const cleanTerm = sanitizeLuceneTerm(query);
  const cols = filterAllowedCollections(options?.collections);
  const collectionClause = `collection:(${cols.join(' OR ')})`;
  const textClause = cleanTerm ? ` AND (title:(${cleanTerm}) OR subject:(${cleanTerm}) OR description:(${cleanTerm}))` : '';
  const luceneQuery = `mediatype:movies AND format:MPEG4 AND ${collectionClause}${textClause}`;

  const rows = Math.min(40, Math.max(1, Math.floor(options?.rows ?? 16)));
  const page = Math.max(1, Math.floor(options?.page ?? 1));

  const params = new URLSearchParams();
  params.set('q', luceneQuery);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'description');
  params.append('fl[]', 'year');
  params.append('fl[]', 'date');
  params.append('fl[]', 'collection');
  params.append('fl[]', 'licenseurl');
  params.append('fl[]', 'runtime');
  params.append('fl[]', 'subject');
  params.append('fl[]', 'language');
  params.append('sort[]', 'downloads desc');
  params.set('rows', String(rows));
  params.set('page', String(page));
  params.set('output', 'json');

  const url = `https://archive.org/advancedsearch.php?${params.toString()}`;
  return isSafeArchiveHttpsUrl(url) ? url : null;
}

function readFirstString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === 'string' && entry.trim()) return entry.trim();
    }
  }
  return null;
}

function readStringList(value: unknown): string[] {
  if (typeof value === 'string') {
    return value
      .split(/[,;/|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
      .map((entry) => entry.trim());
  }
  return [];
}

function normalizeLicenseLabel(licenseUrl: string | null): string {
  const lower = (licenseUrl ?? '').toLowerCase();
  if (lower.includes('publicdomain/zero') || lower.includes('cc0')) return 'CC0 1.0';
  if (lower.includes('publicdomain')) return 'Domínio Público';
  if (lower.includes('licenses/by/4.0')) return 'CC-BY 4.0';
  if (lower.includes('licenses/by/3.0')) return 'CC-BY 3.0';
  if (lower.includes('licenses/by/')) return 'CC-BY';
  if (lower.includes('creativecommons.org')) return 'Creative Commons';
  return 'Acervo Aberto (Internet Archive)';
}

function inferKindFromCollections(collections: readonly string[]): AuthorizedVodItem['kind'] {
  const joined = collections.join(' ').toLowerCase();
  if (joined.includes('classic_cartoons')) return 'anime';
  if (joined.includes('classic_tv')) return 'series';
  return 'movie';
}

function inferContentCategoryFromCollections(
  collections: readonly string[],
): AuthorizedVodItem['contentCategory'] {
  const joined = collections.join(' ').toLowerCase();
  if (joined.includes('classic_cartoons')) return 'animation';
  if (joined.includes('classic_tv')) return 'series';
  if (joined.includes('opensource_movies')) return 'open_movie';
  return 'feature_film';
}

function parseYear(rawYear: unknown, rawDate: unknown): string | null {
  const candidate = readFirstString(rawYear) ?? readFirstString(rawDate);
  if (!candidate) return null;
  const match = candidate.match(/(\d{4})/);
  return match?.[1] ?? null;
}

function detectSubtitleLanguage(filename: string): { lang: string; label: string; rank: number } {
  const lower = filename.toLowerCase();
  const isVtt = lower.endsWith('.vtt');
  const formatLabel = isVtt ? 'WebVTT' : 'SRT';

  if (/(^|[._-])(pt[-_]?br|por|pt|portuguese|portugues)([._-]|$)/i.test(lower)) {
    return { lang: 'pt-BR', label: `Português (${formatLabel})`, rank: isVtt ? 0 : 1 };
  }
  if (/(^|[._-])(en|eng|english)([._-]|$)/i.test(lower) || lower.includes('.asr.') || lower.includes('.autogenerated.')) {
    return { lang: 'en', label: `Inglês (${formatLabel})`, rank: isVtt ? 2 : 3 };
  }
  if (/(^|[._-])(es|spa|spanish|espanol)([._-]|$)/i.test(lower)) {
    return { lang: 'es', label: `Espanhol (${formatLabel})`, rank: isVtt ? 4 : 5 };
  }
  if (/(^|[._-])(fr|fra|fre|french)([._-]|$)/i.test(lower)) {
    return { lang: 'fr', label: `Francês (${formatLabel})`, rank: isVtt ? 6 : 7 };
  }
  return { lang: 'und', label: `Legenda (${formatLabel})`, rank: isVtt ? 8 : 9 };
}

/**
 * Extrai legendas `.vtt` / `.srt` válidas e HTTPS do Internet Archive,
 * priorizando `pt`/`por`/`pt-BR` antes de `en` e demais idiomas.
 */
export function extractInternetArchiveSubtitles(
  identifier: string,
  files: readonly IaMetadataFile[],
): SubtitleTrackRef[] {
  const candidates: Array<{ track: SubtitleTrackRef; rank: number }> = [];
  for (const file of files) {
    const name = typeof file.name === 'string' ? file.name.trim() : '';
    const lower = name.toLowerCase();
    if (!lower.endsWith('.vtt') && !lower.endsWith('.srt')) continue;
    const url = buildInternetArchiveDownloadUrl(identifier, name);
    if (!url) continue;
    const meta = detectSubtitleLanguage(name);
    candidates.push({
      rank: meta.rank,
      track: {
        id: `ia-sub-${identifier}-${candidates.length + 1}-${meta.lang}`,
        lang: meta.lang,
        label: meta.label,
        url,
      },
    });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  return candidates.slice(0, 12).map((entry) => entry.track);
}

/**
 * Seleciona os melhores arquivos MP4 do Internet Archive para reprodução web,
 * priorizando H.264 / `.ia.mp4` com boa compatibilidade e evitando amostras minúsculas.
 */
export function extractInternetArchiveMp4Sources(
  identifier: string,
  files: readonly IaMetadataFile[],
  audioLanguages: readonly string[],
): AuthorizedVodSourceRecord[] {
  const ranked: Array<{ file: IaMetadataFile; score: number; height: number; url: string }> = [];

  for (const file of files) {
    const name = typeof file.name === 'string' ? file.name.trim() : '';
    const lower = name.toLowerCase();
    if (!lower.endsWith('.mp4')) continue;
    if (lower.includes('sample') || lower.includes('trailer')) continue;
    const url = buildInternetArchiveDownloadUrl(identifier, name);
    if (!url) continue;

    const fmt = String(file.format ?? '').toLowerCase();
    const height = Number(file.height ?? 0) || 0;
    const sizeBytes = Number(file.size ?? 0) || 0;

    let score = 0;
    if (lower.endsWith('.ia.mp4') || fmt.includes('h.264 ia')) score += 40;
    if (fmt.includes('h.264')) score += 25;
    else if (fmt.includes('mpeg4') && !fmt.includes('512kb')) score += 15;
    if (height >= 480 && height <= 1080) score += 25;
    else if (height >= 360 && height < 480) score += 15;
    else if (height > 1080) score += 10;
    if (sizeBytes > 0 && sizeBytes <= 1_200_000_000) score += 10;
    if (lower.includes('_512kb.mp4')) score -= 10;

    ranked.push({ file, score, height, url });
  }

  ranked.sort((a, b) => b.score - a.score || b.height - a.height);

  return ranked.slice(0, 3).map((entry, idx) => {
    const quality = entry.height > 0 ? `${entry.height}p` : 'SD';
    return {
      id: `ia:${identifier}:mp4:${idx + 1}`,
      kind: 'direct-mp4',
      url: entry.url,
      label: idx === 0 ? `MP4 (${quality} • Internet Archive)` : `MP4 Alternativo (${quality})`,
      quality,
      mimeType: 'video/mp4',
      audioLanguages: [...audioLanguages],
    };
  });
}

function normalizeIaLanguages(raw: unknown): string[] {
  const list = readStringList(raw).map((l) => l.toLowerCase());
  const mapped: string[] = [];
  for (const entry of list) {
    if (entry.startsWith('por') || entry === 'pt' || entry.startsWith('pt-')) mapped.push('pt-BR');
    else if (entry.startsWith('eng') || entry === 'en') mapped.push('en');
    else if (entry.startsWith('spa') || entry === 'es') mapped.push('es');
    else if (entry.startsWith('fra') || entry.startsWith('fre') || entry === 'fr') mapped.push('fr');
    else if (entry.includes('silent')) mapped.push('silent');
    else if (entry.length <= 16) mapped.push(entry);
  }
  return mapped.length > 0 ? Array.from(new Set(mapped)) : ['en'];
}

function formatRuntime(raw: string | null): string | null {
  if (!raw) return null;
  if (/min/i.test(raw)) return raw;
  const hms = raw.match(/^(?:(\d+):)?(\d+):(\d+)$/);
  if (hms) {
    const hours = Number(hms[1] ?? 0);
    const mins = Number(hms[2] ?? 0);
    return `${hours * 60 + mins} min`;
  }
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs >= 60) {
    return `${Math.round(secs / 60)} min`;
  }
  return raw;
}

/**
 * Converte resposta JSON de `https://archive.org/metadata/<id>` em `AuthorizedVodItem`.
 */
export function buildAuthorizedVodItemFromIaMetadata(
  identifier: string,
  payload: unknown,
): AuthorizedVodItem | null {
  if (!isValidArchiveIdentifier(identifier)) return null;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const data = payload as IaMetadataPayload;
  const md = data.metadata && typeof data.metadata === 'object' ? data.metadata : {};
  const files = Array.isArray(data.files) ? data.files : [];

  const title = readFirstString(md.title) ?? identifier;
  const collections = readStringList(md.collection);
  const licenseUrl = readFirstString(md.licenseurl);
  const license = normalizeLicenseLabel(licenseUrl);
  const audioLanguages = normalizeIaLanguages(md.language);
  const subtitles = extractInternetArchiveSubtitles(identifier, files);
  const sources = extractInternetArchiveMp4Sources(identifier, files, audioLanguages);
  const posterUrl = buildInternetArchivePosterUrl(identifier);
  const rawDescription = readFirstString(md.description);
  const cleanDescription = rawDescription
    ? rawDescription.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
    : null;
  const subjects = readStringList(md.subject).slice(0, 4);
  const kind = inferKindFromCollections(collections);
  const contentCategory = inferContentCategoryFromCollections(collections);
  const firstFileLength = files.find((f) => f.name?.toLowerCase().endsWith('.mp4'))?.length;
  const runtime = formatRuntime(
    readFirstString(md.runtime) ?? (firstFileLength !== undefined ? String(firstFileLength) : null),
  );

  return {
    id: `vod:${kind}:ia:${identifier}`,
    rawId: identifier,
    archiveIdentifier: identifier,
    kind,
    contentCategory,
    title,
    originalTitle: title,
    description: cleanDescription,
    genres: subjects.length > 0 ? subjects : [kind === 'anime' ? 'Animação' : 'Clássico'],
    year: parseYear(md.year, md.date),
    runtime,
    country: null,
    audioLanguages,
    license,
    licenseUrl: licenseUrl && licenseUrl.startsWith('https://') ? licenseUrl : null,
    authorizationNote: `Fonte obtida diretamente da coleção aberta do Internet Archive (${license}).`,
    providerId: INTERNET_ARCHIVE_PROVIDER_ID,
    providerName: 'Internet Archive (Domínio Público)',
    posterUrl,
    backdropUrl: null,
    sources,
    subtitles,
    episodes: [],
  };
}

function classifyFetchError(error: unknown, timedOut: boolean): {
  code: InternetArchiveErrorCode;
  message: string;
  offline: boolean;
} {
  if (timedOut) {
    return {
      code: 'NETWORK_TIMEOUT',
      message: 'Tempo limite excedido ao consultar o Internet Archive.',
      offline: true,
    };
  }
  const name = error instanceof Error ? error.name : '';
  if (name === 'AbortError') {
    return {
      code: 'NETWORK_OFFLINE',
      message: 'Consulta ao Internet Archive cancelada.',
      offline: false,
    };
  }
  return {
    code: 'NETWORK_OFFLINE',
    message: 'Internet Archive indisponível ou sem conexão no momento.',
    offline: true,
  };
}

async function fetchArchiveJson(
  url: string,
  options?: InternetArchiveRequestOptions,
): Promise<
  | { readonly ok: true; readonly data: unknown }
  | {
      readonly ok: false;
      readonly errorCode: InternetArchiveErrorCode;
      readonly error: string;
      readonly offline: boolean;
    }
> {
  if (!isSafeArchiveHttpsUrl(url)) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      error: 'URL bloqueada: apenas endpoints HTTPS oficiais de archive.org são permitidos.',
      offline: false,
    };
  }

  const fetchImpl = options?.fetchImpl ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
  if (!fetchImpl) {
    return {
      ok: false,
      errorCode: 'NETWORK_OFFLINE',
      error: 'API fetch indisponível neste ambiente.',
      offline: true,
    };
  }

  const timeoutMs = Math.max(100, options?.timeoutMs ?? INTERNET_ARCHIVE_DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      return {
        ok: false,
        errorCode: 'NETWORK_OFFLINE',
        error: 'Consulta ao Internet Archive cancelada.',
        offline: false,
      };
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (typeof response.url === 'string' && response.url.length > 0 && !isSafeArchiveHttpsUrl(response.url)) {
      return {
        ok: false,
        errorCode: 'INVALID_URL',
        error: 'Redirecionamento fora de archive.org HTTPS foi bloqueado.',
        offline: false,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        errorCode: 'HTTP_ERROR',
        error: `Internet Archive retornou status HTTP ${response.status}.`,
        offline: false,
      };
    }

    const data = await response.json();
    return { ok: true, data };
  } catch (err) {
    if (err instanceof SyntaxError) {
      return {
        ok: false,
        errorCode: 'INVALID_RESPONSE',
        error: 'Resposta JSON inválida do Internet Archive.',
        offline: false,
      };
    }
    const classified = classifyFetchError(err, timedOut);
    return {
      ok: false,
      errorCode: classified.code,
      error: classified.message,
      offline: classified.offline,
    };
  } finally {
    clearTimeout(timer);
    if (options?.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Busca títulos em tempo real nas coleções abertas do Internet Archive,
 * com timeout estrito, validação HTTPS e fallback gracioso quando offline.
 */
export async function searchInternetArchiveVod(
  query: string,
  options?: InternetArchiveRequestOptions,
): Promise<InternetArchiveSearchResult> {
  const cleanQuery = query.trim();
  const url = buildInternetArchiveSearchUrl(cleanQuery, options);
  if (!url) {
    return {
      ok: false,
      items: [],
      total: 0,
      query: cleanQuery,
      offline: false,
      errorCode: 'INVALID_QUERY',
      error: 'Consulta inválida para o Internet Archive.',
    };
  }

  const fetched = await fetchArchiveJson(url, options);
  if (!fetched.ok) {
    return {
      ok: false,
      items: [],
      total: 0,
      query: cleanQuery,
      offline: fetched.offline,
      errorCode: fetched.errorCode,
      error: fetched.error,
    };
  }

  const responseObj =
    fetched.data && typeof fetched.data === 'object'
      ? (fetched.data as { response?: { numFound?: unknown; docs?: unknown } }).response
      : null;
  if (!responseObj || !Array.isArray(responseObj.docs)) {
    return {
      ok: false,
      items: [],
      total: 0,
      query: cleanQuery,
      offline: false,
      errorCode: 'INVALID_RESPONSE',
      error: 'Formato inesperado retornado pela busca do Internet Archive.',
    };
  }

  const items: AuthorizedVodItem[] = [];
  for (const rawDoc of responseObj.docs) {
    if (!rawDoc || typeof rawDoc !== 'object' || Array.isArray(rawDoc)) continue;
    const doc = rawDoc as Record<string, unknown>;
    const identifier = readFirstString(doc.identifier);
    if (!identifier || !isValidArchiveIdentifier(identifier)) continue;

    const title = readFirstString(doc.title) ?? identifier;
    const collections = readStringList(doc.collection);
    const licenseUrl = readFirstString(doc.licenseurl);
    const license = normalizeLicenseLabel(licenseUrl);
    const audioLanguages = normalizeIaLanguages(doc.language);
    const kind = inferKindFromCollections(collections);
    const rawDesc = readFirstString(doc.description);
    const cleanDesc = rawDesc
      ? rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400)
      : null;

    items.push({
      id: `vod:${kind}:ia:${identifier}`,
      rawId: identifier,
      archiveIdentifier: identifier,
      kind,
      contentCategory: inferContentCategoryFromCollections(collections),
      title,
      originalTitle: title,
      description: cleanDesc,
      genres: readStringList(doc.subject).slice(0, 3),
      year: parseYear(doc.year, doc.date),
      runtime: formatRuntime(readFirstString(doc.runtime)),
      country: null,
      audioLanguages,
      license,
      licenseUrl: licenseUrl && licenseUrl.startsWith('https://') ? licenseUrl : null,
      authorizationNote: `Resultado ao vivo das coleções abertas do Internet Archive (${license}).`,
      providerId: INTERNET_ARCHIVE_PROVIDER_ID,
      providerName: 'Internet Archive (Domínio Público)',
      posterUrl: buildInternetArchivePosterUrl(identifier),
      backdropUrl: null,
      sources: [],
      subtitles: [],
      episodes: [],
    });
  }

  const total = typeof responseObj.numFound === 'number' ? responseObj.numFound : items.length;
  return {
    ok: true,
    items,
    total,
    query: cleanQuery,
    offline: false,
    errorCode: null,
    error: null,
  };
}

/**
 * Resolve sob demanda os arquivos MP4 reais, legendas (`.vtt`/`.srt` priorizando PT -> EN)
 * e capa de um item do Internet Archive via `https://archive.org/metadata/<id>`.
 */
export async function resolveInternetArchiveItem(
  identifier: string,
  options?: InternetArchiveRequestOptions,
): Promise<InternetArchiveResolveResult> {
  const cleanId = identifier.trim();
  const metadataUrl = buildInternetArchiveMetadataUrl(cleanId);
  if (!metadataUrl) {
    return {
      ok: false,
      identifier: cleanId,
      item: null,
      mediaItem: null,
      sources: [],
      subtitles: [],
      posterUrl: null,
      offline: false,
      errorCode: 'INVALID_IDENTIFIER',
      error: 'Identificador do Internet Archive inválido.',
    };
  }

  const fetched = await fetchArchiveJson(metadataUrl, options);
  if (!fetched.ok) {
    return {
      ok: false,
      identifier: cleanId,
      item: null,
      mediaItem: null,
      sources: [],
      subtitles: [],
      posterUrl: buildInternetArchivePosterUrl(cleanId),
      offline: fetched.offline,
      errorCode: fetched.errorCode,
      error: fetched.error,
    };
  }

  const item = buildAuthorizedVodItemFromIaMetadata(cleanId, fetched.data);
  if (!item) {
    return {
      ok: false,
      identifier: cleanId,
      item: null,
      mediaItem: null,
      sources: [],
      subtitles: [],
      posterUrl: buildInternetArchivePosterUrl(cleanId),
      offline: false,
      errorCode: 'INVALID_RESPONSE',
      error: 'Não foi possível interpretar os metadados do Internet Archive.',
    };
  }

  const mediaItem = authorizedVodToMediaItem(item);
  return {
    ok: true,
    identifier: cleanId,
    item,
    mediaItem,
    sources: mediaItem.playbackSources ?? [],
    subtitles: mediaItem.subtitles ?? [],
    posterUrl: item.posterUrl ?? null,
    offline: false,
    errorCode: null,
    error: null,
  };
}
