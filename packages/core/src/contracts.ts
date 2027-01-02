import type {
  AddonContentType,
  CatalogAddonPort,
  StreamSourceType,
  SubtitleTrackRef,
} from '../../platform-ports/src/index.js';
import type { CatalogChannel, ChannelAccessStatus, ChannelHealthStatus } from './catalog.js';
import { isPlayableInApp } from './catalog.js';

export type MediaKind = 'live' | 'movie' | 'series' | 'anime';

export interface ParsedEntityId {
  readonly namespace: 'live' | 'addon' | 'unknown';
  readonly providerId: string;
  readonly kind: string;
  readonly rawId: string;
}

/**
 * Gera ID canônico sem colisão para canais lineares (embutidos ou M3U).
 */
export function makeChannelEntityId(
  channelId: string,
  sourceType: StreamSourceType = 'builtin_catalog',
): string {
  const clean = channelId.trim();
  if (clean.startsWith('live:') || clean.startsWith('addon:')) return clean;
  if (sourceType === 'user_playlist') return `live:m3u:${clean}`;
  return `live:vito:${clean}`;
}

/**
 * Gera ID canônico para filmes, séries, animes ou canais provenientes de addons.
 */
export function makeAddonMediaId(addonId: string, kind: MediaKind | AddonContentType | string, rawId: string): string {
  const safeAddon = addonId.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  const safeKind = kind.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return `addon:${safeAddon}:${safeKind}:${rawId.trim()}`;
}

/**
 * Gera ID canônico para episódios de séries ou animes provenientes de addons.
 */
export function makeEpisodeEntityId(
  addonId: string,
  seriesRawId: string,
  season: number,
  episode: number,
): string {
  const safeAddon = addonId.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  const safeSeason = Math.max(0, Math.floor(season));
  const safeEpisode = Math.max(0, Math.floor(episode));
  return `addon:${safeAddon}:episode:${seriesRawId.trim()}:s${safeSeason}:e${safeEpisode}`;
}

export function parseEntityId(entityId: string): ParsedEntityId {
  const parts = entityId.split(':');
  if (parts[0] === 'live' && parts.length >= 3) {
    return {
      namespace: 'live',
      providerId: parts[1] ?? 'vito',
      kind: 'live',
      rawId: parts.slice(2).join(':'),
    };
  }
  if (parts[0] === 'addon' && parts.length >= 4) {
    return {
      namespace: 'addon',
      providerId: parts[1] ?? 'unknown',
      kind: parts[2] ?? 'movie',
      rawId: parts.slice(3).join(':'),
    };
  }
  return {
    namespace: 'unknown',
    providerId: 'vito',
    kind: 'live',
    rawId: entityId,
  };
}

export interface ChannelRecord extends CatalogChannel {
  readonly id?: string;
  readonly contentKind?: MediaKind;
}

export interface SeriesEpisode {
  readonly id: string;
  readonly videoId: string;
  readonly seriesId: string;
  readonly season: number;
  readonly episode: number;
  readonly title: string;
  readonly overview?: string | null;
  readonly thumbnailUrl?: string | null;
  readonly releasedAt?: string | null;
  readonly runtimeMinutes?: number | null;
}

export type PlaybackSourceKind = 'direct-hls' | 'direct-mp4' | 'official-embed' | 'external-link';

export interface PlaybackSource {
  readonly id: string;
  readonly kind: PlaybackSourceKind;
  readonly url: string;
  readonly label: string;
  readonly quality?: string | null;
  readonly language?: string | null;
  readonly mimeType?: 'application/x-mpegURL' | 'video/mp2t' | 'video/mp4' | 'video/webm' | null;
  readonly sourceType: StreamSourceType;
  readonly providerId: string;
  readonly providerName: string;
  readonly isLive: boolean;
  readonly subtitles?: readonly SubtitleTrackRef[];
  readonly audioLanguages?: readonly string[];
  readonly license?: string | null;
  readonly authorizationNote?: string | null;
  readonly bingeGroup?: string | null;
  readonly blockedReason?: string | null;
}

export interface MediaItem {
  readonly id: string;
  readonly rawId: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly originalTitle?: string | null;
  readonly description?: string | null;
  readonly genres: readonly string[];
  readonly languages: readonly string[];
  readonly audioLanguages?: readonly string[];
  readonly subtitles?: readonly SubtitleTrackRef[];
  readonly license?: string | null;
  readonly authorizationNote?: string | null;
  readonly country?: string | null;
  readonly year?: string | null;
  readonly rating?: string | null;
  readonly runtime?: string | null;
  readonly posterUrl?: string | null;
  readonly backdropUrl?: string | null;
  readonly logoUrl?: string | null;
  readonly providerId: string;
  readonly providerName: string;
  readonly providerKind: 'builtin_catalog' | 'user_playlist' | 'addon';
  readonly isPlayableInApp: boolean;
  readonly accessStatus: ChannelAccessStatus;
  readonly episodes?: readonly SeriesEpisode[];
  readonly playbackSources?: readonly PlaybackSource[];
  readonly channel?: ChannelRecord;
}

export interface CatalogItem {
  readonly id: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly category: string;
  readonly genres: readonly string[];
  readonly languages: readonly string[];
  readonly country?: string | null;
  readonly imageUrl?: string | null;
  readonly posterUrl?: string | null;
  readonly logoUrl?: string | null;
  readonly providerId: string;
  readonly providerName: string;
  readonly providerKind: 'builtin_catalog' | 'user_playlist' | 'addon';
  readonly isPlayableInApp: boolean;
  readonly accessStatus: ChannelAccessStatus;
  readonly healthStatus?: ChannelHealthStatus;
  readonly channel?: ChannelRecord;
  readonly media?: MediaItem;
}

export interface CatalogQuery {
  readonly kind?: MediaKind | 'all';
  readonly search?: string;
  readonly genre?: string;
  readonly skip?: number;
  readonly limit?: number;
}

export interface CatalogProvider {
  readonly id: string;
  readonly name: string;
  readonly kind: 'builtin_catalog' | 'user_playlist' | 'addon';
  readonly supportedKinds: readonly MediaKind[];
  listItems(query?: CatalogQuery): Promise<readonly CatalogItem[]>;
  getDetails?(id: string): Promise<MediaItem | null>;
  resolveSources?(id: string, episodeId?: string): Promise<readonly PlaybackSource[]>;
}

export type { CatalogAddonPort };

/**
 * Classifica um canal linear em um tipo de mídia para as seções de streaming
 * sem confundir metadados com disponibilidade de reprodução.
 */
export function inferChannelMediaKind(channel: CatalogChannel): MediaKind {
  const cat = channel.category.toLowerCase();
  if (cat.includes('anime')) return 'anime';
  if (cat.includes('filme') || cat.includes('movie') || cat.includes('cinema')) return 'movie';
  if (cat.includes('série') || cat.includes('serie') || cat.includes('novela') || cat.includes('dorama')) {
    return 'series';
  }
  return 'live';
}

export function channelToPlaybackSource(channel: CatalogChannel): PlaybackSource | null {
  const providerId = channel.sourceType === 'user_playlist' ? (channel.playlistId ?? 'm3u') : 'vito';
  const providerName = channel.sourceType === 'user_playlist'
    ? (channel.playlistName ?? 'Lista Particular')
    : 'Vito IPTV';

  if ((channel.accessStatus === 'approved_direct' || channel.accessStatus === 'user_playlist') && channel.streamUrl) {
    return {
      id: `${makeChannelEntityId(channel.channelId, channel.sourceType)}:hls`,
      kind: 'direct-hls',
      url: channel.streamUrl,
      label: channel.sourceType === 'user_playlist' ? 'Lista Particular (HLS)' : 'HLS Direto Autorizado',
      mimeType: 'application/x-mpegURL',
      sourceType: channel.sourceType,
      providerId,
      providerName,
      isLive: true,
    };
  }
  if (channel.accessStatus === 'approved_embed' && channel.embedUrl) {
    return {
      id: `${makeChannelEntityId(channel.channelId, channel.sourceType)}:embed`,
      kind: 'official-embed',
      url: channel.embedUrl,
      label: 'Embed Oficial',
      mimeType: null,
      sourceType: channel.sourceType,
      providerId,
      providerName,
      isLive: true,
    };
  }
  if (channel.officialWebsite) {
    return {
      id: `${makeChannelEntityId(channel.channelId, channel.sourceType)}:external`,
      kind: 'external-link',
      url: channel.officialWebsite,
      label: 'Portal Oficial',
      mimeType: null,
      sourceType: channel.sourceType,
      providerId,
      providerName,
      isLive: false,
    };
  }
  return null;
}

export function channelToCatalogItem(channel: CatalogChannel): CatalogItem {
  const kind = inferChannelMediaKind(channel);
  const id = makeChannelEntityId(channel.channelId, channel.sourceType);
  const providerId = channel.sourceType === 'user_playlist' ? (channel.playlistId ?? 'm3u') : 'vito';
  const providerName = channel.sourceType === 'user_playlist'
    ? (channel.playlistName ?? 'Lista Particular')
    : 'Vito IPTV';
  const channelRecord: ChannelRecord = {
    ...channel,
    id,
    contentKind: kind,
  };
  return {
    id,
    kind,
    title: channel.title,
    subtitle: `${channel.category} • ${channel.country}`,
    category: channel.category,
    genres: [channel.category],
    languages: channel.languages,
    country: channel.country,
    imageUrl: channel.logoUrl ?? null,
    posterUrl: null,
    logoUrl: channel.logoUrl ?? null,
    providerId,
    providerName,
    providerKind: channel.sourceType === 'user_playlist' ? 'user_playlist' : 'builtin_catalog',
    isPlayableInApp: isPlayableInApp(channel),
    accessStatus: channel.accessStatus,
    healthStatus: channel.healthStatus,
    channel: channelRecord,
  };
}

export function mediaItemToCatalogItem(media: MediaItem): CatalogItem {
  return {
    id: media.id,
    kind: media.kind,
    title: media.title,
    subtitle: media.year ?? media.genres.slice(0, 2).join(' • ') ?? null,
    category: media.genres[0] ?? (media.kind === 'anime' ? 'Anime' : media.kind === 'series' ? 'Séries' : 'Filmes'),
    genres: media.genres,
    languages: media.languages,
    country: media.country ?? null,
    imageUrl: media.posterUrl ?? media.backdropUrl ?? media.logoUrl ?? null,
    posterUrl: media.posterUrl ?? null,
    logoUrl: media.logoUrl ?? null,
    providerId: media.providerId,
    providerName: media.providerName,
    providerKind: media.providerKind,
    isPlayableInApp: media.isPlayableInApp,
    accessStatus: media.accessStatus,
    media,
    channel: media.channel,
  };
}
