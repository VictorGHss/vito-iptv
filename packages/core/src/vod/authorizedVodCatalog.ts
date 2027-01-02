import type {
  ApprovedChannelOrigin,
  SubtitleTrackRef,
} from '../../../platform-ports/src/index.js';
import vodCatalogRaw from '../../../../data/vod.authorized.json';
import {
  mediaItemToCatalogItem,
  type CatalogItem,
  type MediaItem,
  type MediaKind,
  type PlaybackSource,
  type SeriesEpisode,
} from '../contracts.js';
import { isPrivateOrLoopbackHost } from '../streamGuard.js';

export const AUTHORIZED_VOD_PROVIDER_ID = 'archive.org-public-domain';
export const BLENDER_VOD_PROVIDER_ID = 'blender-open-movies';
const MAX_VOD_URL_LENGTH = 2048;

export type AuthorizedVodContentCategory =
  | 'feature_film'
  | 'open_movie'
  | 'documentary'
  | 'series'
  | 'animation';

export interface AuthorizedVodSourceRecord {
  readonly id: string;
  readonly kind: 'direct-hls' | 'direct-mp4';
  readonly url: string;
  readonly label: string;
  readonly quality?: string | null;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp4' | 'video/webm' | null;
  readonly audioLanguages?: readonly string[];
}

export interface AuthorizedVodEpisodeRecord {
  readonly id: string;
  readonly videoId: string;
  readonly archiveIdentifier?: string | null;
  readonly season: number;
  readonly episode: number;
  readonly title: string;
  readonly overview?: string | null;
  readonly thumbnailUrl?: string | null;
  readonly releasedAt?: string | null;
  readonly runtimeMinutes?: number | null;
  readonly audioLanguages?: readonly string[];
  readonly subtitles?: readonly SubtitleTrackRef[];
  readonly sources: readonly AuthorizedVodSourceRecord[];
}

export interface AuthorizedVodItem {
  readonly id: string;
  readonly rawId: string;
  readonly archiveIdentifier?: string | null;
  readonly kind: Exclude<MediaKind, 'live'>;
  readonly contentCategory: AuthorizedVodContentCategory;
  readonly title: string;
  readonly originalTitle?: string | null;
  readonly description?: string | null;
  readonly genres: readonly string[];
  readonly year?: string | null;
  readonly runtime?: string | null;
  readonly country?: string | null;
  readonly audioLanguages: readonly string[];
  readonly license: string;
  readonly licenseUrl?: string | null;
  readonly authorizationNote: string;
  readonly providerId: string;
  readonly providerName: string;
  readonly posterUrl?: string | null;
  readonly backdropUrl?: string | null;
  readonly sources: readonly AuthorizedVodSourceRecord[];
  readonly subtitles: readonly SubtitleTrackRef[];
  readonly episodes: readonly AuthorizedVodEpisodeRecord[];
}

export interface AuthorizedVodCatalogDocument {
  readonly schemaVersion: string;
  readonly updatedAt: string;
  readonly policyNote: string;
  readonly items: readonly AuthorizedVodItem[];
}

/**
 * Valida URLs HTTPS públicas usadas pelo catálogo VOD autorizado (anti-SSRF e sem credenciais).
 */
export function isSafePublicVodHttpsUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_VOD_URL_LENGTH) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function sanitizeSubtitles(tracks: readonly SubtitleTrackRef[] | undefined): SubtitleTrackRef[] {
  if (!tracks || tracks.length === 0) return [];
  return tracks.filter((t) => isSafePublicVodHttpsUrl(t.url)).map((t) => ({
    id: t.id,
    lang: t.lang,
    label: t.label,
    url: t.url.trim(),
  }));
}

function sanitizeSourceRecords(
  sources: readonly AuthorizedVodSourceRecord[] | undefined,
): AuthorizedVodSourceRecord[] {
  if (!sources || sources.length === 0) return [];
  return sources
    .filter(
      (s) =>
        (s.kind === 'direct-mp4' || s.kind === 'direct-hls') &&
        isSafePublicVodHttpsUrl(s.url),
    )
    .map((s) => ({
      ...s,
      url: s.url.trim(),
    }));
}

function toPlaybackSource(
  item: AuthorizedVodItem,
  src: AuthorizedVodSourceRecord,
  subtitles: readonly SubtitleTrackRef[],
  fallbackAudio: readonly string[],
): PlaybackSource {
  const mimeType =
    src.mimeType ?? (src.kind === 'direct-hls' ? 'application/x-mpegURL' : 'video/mp4');
  const audioLanguages =
    src.audioLanguages && src.audioLanguages.length > 0 ? src.audioLanguages : fallbackAudio;

  return {
    id: src.id,
    kind: src.kind,
    url: src.url,
    label: src.label,
    quality: src.quality ?? null,
    language: audioLanguages[0] ?? null,
    mimeType,
    // Usa 'addon_stream' para passar pela validação HTTPS pública anti-SSRF do playerAdapter
    // mesmo antes da integração opcional de origens VOD no allowlist de canais ao vivo.
    sourceType: 'addon_stream',
    providerId: item.providerId,
    providerName: item.providerName,
    isLive: false,
    ...(subtitles.length > 0 ? { subtitles } : {}),
    ...(audioLanguages.length > 0 ? { audioLanguages } : {}),
    license: item.license,
    authorizationNote: item.authorizationNote,
    blockedReason: null,
  };
}

/**
 * Converte um item autorizado (`data/vod.authorized.json` ou Internet Archive resolvido)
 * para o contrato canônico `MediaItem`.
 */
export function authorizedVodToMediaItem(item: AuthorizedVodItem): MediaItem {
  const safePoster = isSafePublicVodHttpsUrl(item.posterUrl) ? item.posterUrl : null;
  const safeBackdrop = isSafePublicVodHttpsUrl(item.backdropUrl) ? item.backdropUrl : null;
  const safeItemSubs = sanitizeSubtitles(item.subtitles);
  const safeItemSources = sanitizeSourceRecords(item.sources);

  const episodes: SeriesEpisode[] = item.episodes.map((ep) => ({
    id: ep.id,
    videoId: ep.videoId,
    seriesId: item.id,
    season: ep.season,
    episode: ep.episode,
    title: ep.title,
    overview: ep.overview ?? null,
    thumbnailUrl: isSafePublicVodHttpsUrl(ep.thumbnailUrl) ? ep.thumbnailUrl : safePoster,
    releasedAt: ep.releasedAt ?? null,
    runtimeMinutes: ep.runtimeMinutes ?? null,
  }));

  const playbackSources: PlaybackSource[] = safeItemSources.map((src) =>
    toPlaybackSource(item, src, safeItemSubs, item.audioLanguages),
  );

  const hasEpisodePlayable = item.episodes.some((ep) => sanitizeSourceRecords(ep.sources).length > 0);
  const isPlayableInApp =
    playbackSources.length > 0 ||
    hasEpisodePlayable ||
    item.providerId === AUTHORIZED_VOD_PROVIDER_ID;

  return {
    id: item.id,
    rawId: item.rawId,
    kind: item.kind,
    title: item.title,
    originalTitle: item.originalTitle ?? null,
    description: item.description ?? null,
    genres: [...item.genres],
    languages: [...item.audioLanguages],
    audioLanguages: [...item.audioLanguages],
    ...(safeItemSubs.length > 0 ? { subtitles: safeItemSubs } : {}),
    license: item.license,
    authorizationNote: item.authorizationNote,
    country: item.country ?? null,
    year: item.year ?? null,
    runtime: item.runtime ?? null,
    posterUrl: safePoster,
    backdropUrl: safeBackdrop,
    logoUrl: null,
    providerId: item.providerId,
    providerName: item.providerName,
    providerKind: 'builtin_catalog',
    isPlayableInApp,
    accessStatus: 'approved_direct',
    ...(episodes.length > 0 ? { episodes } : {}),
    ...(playbackSources.length > 0 ? { playbackSources } : {}),
  };
}

/**
 * Converte um item VOD autorizado para `CatalogItem` pronto para trilhos e grades.
 */
export function authorizedVodToCatalogItem(item: AuthorizedVodItem): CatalogItem {
  const media = authorizedVodToMediaItem(item);
  const base = mediaItemToCatalogItem(media);
  const hasVerifiedSource =
    (media.playbackSources?.length ?? 0) > 0 ||
    item.episodes.some((ep) => sanitizeSourceRecords(ep.sources).length > 0);
  return {
    ...base,
    subtitle: [item.year, item.license].filter(Boolean).join(' • ') || base.subtitle,
    healthStatus: hasVerifiedSource ? 'verified_playback' : 'source_available',
  };
}

const DEFAULT_CATALOG_DOC = vodCatalogRaw as unknown as AuthorizedVodCatalogDocument;

/**
 * Retorna o documento sanitizado do catálogo VOD autorizado embutido.
 */
export function loadAuthorizedVodCatalog(
  doc: AuthorizedVodCatalogDocument = DEFAULT_CATALOG_DOC,
): AuthorizedVodItem[] {
  if (!doc || !Array.isArray(doc.items)) return [];
  return doc.items.map((item: AuthorizedVodItem) => ({
    ...item,
    posterUrl: isSafePublicVodHttpsUrl(item.posterUrl) ? item.posterUrl : null,
    backdropUrl: isSafePublicVodHttpsUrl(item.backdropUrl) ? item.backdropUrl : null,
    sources: sanitizeSourceRecords(item.sources),
    subtitles: sanitizeSubtitles(item.subtitles),
    episodes: (item.episodes ?? []).map((ep: AuthorizedVodEpisodeRecord) => ({
      ...ep,
      thumbnailUrl: isSafePublicVodHttpsUrl(ep.thumbnailUrl) ? ep.thumbnailUrl : null,
      subtitles: sanitizeSubtitles(ep.subtitles),
      sources: sanitizeSourceRecords(ep.sources),
    })),
  }));
}

export function getAuthorizedVodMediaItems(kind?: MediaKind | 'all'): MediaItem[] {
  const items = loadAuthorizedVodCatalog();
  const filtered =
    kind && kind !== 'all' ? items.filter((entry) => entry.kind === kind) : items;
  return filtered.map(authorizedVodToMediaItem);
}

export function getAuthorizedVodCatalogItems(kind?: MediaKind | 'all'): CatalogItem[] {
  const items = loadAuthorizedVodCatalog();
  const filtered =
    kind && kind !== 'all' ? items.filter((entry) => entry.kind === kind) : items;
  return filtered.map(authorizedVodToCatalogItem);
}

export function findAuthorizedVodItemById(id: string): AuthorizedVodItem | null {
  const clean = id.trim();
  if (!clean) return null;
  const items = loadAuthorizedVodCatalog();
  return items.find((item) => item.id === clean || item.rawId === clean) ?? null;
}

/**
 * Retorna as fontes reproduzíveis (com legendas, idioma, licença e nota) de um episódio específico
 * de série/animação do catálogo VOD autorizado.
 */
export function getAuthorizedVodEpisodePlaybackSources(
  itemOrId: AuthorizedVodItem | string,
  episodeId: string,
): PlaybackSource[] {
  const item = typeof itemOrId === 'string' ? findAuthorizedVodItemById(itemOrId) : itemOrId;
  if (!item) return [];
  const episode = item.episodes.find((ep) => ep.id === episodeId || ep.videoId === episodeId);
  if (!episode) return [];
  const safeSubs = sanitizeSubtitles(episode.subtitles ?? item.subtitles);
  const safeAudio =
    episode.audioLanguages && episode.audioLanguages.length > 0
      ? episode.audioLanguages
      : item.audioLanguages;
  return sanitizeSourceRecords(episode.sources).map((src) =>
    toPlaybackSource(item, src, safeSubs, safeAudio),
  );
}

/**
 * Constrói entradas `ApprovedChannelOrigin` para todas as origens HTTPS do catálogo VOD autorizado,
 * caso o shell queira sincronizá-las junto à allowlist de canais ao vivo.
 */
export function buildAuthorizedVodApprovedOrigins(
  items: readonly AuthorizedVodItem[] = loadAuthorizedVodCatalog(),
): ApprovedChannelOrigin[] {
  const out: ApprovedChannelOrigin[] = [];
  for (const item of items) {
    const origins = new Set<string>();
    for (const src of sanitizeSourceRecords(item.sources)) {
      origins.add(new URL(src.url).origin);
    }
    if (origins.size > 0) {
      out.push({ channelId: item.id, allowedOrigins: Array.from(origins) });
    }
    for (const ep of item.episodes) {
      const epOrigins = new Set<string>();
      for (const src of sanitizeSourceRecords(ep.sources)) {
        epOrigins.add(new URL(src.url).origin);
      }
      if (epOrigins.size > 0) {
        out.push({ channelId: ep.id, allowedOrigins: Array.from(epOrigins) });
      }
    }
  }
  return out;
}
