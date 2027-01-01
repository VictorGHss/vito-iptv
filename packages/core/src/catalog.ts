export type ChannelAccessStatus =
  | 'authorized_direct'
  | 'official_embed'
  | 'official_site_only'
  | 'restricted'
  | 'unavailable';

export type ChannelPlaybackMode =
  | 'hls_direct'
  | 'official_embed'
  | 'external_link'
  | 'none';

export interface ChannelEpgInfo {
  readonly available: boolean;
  readonly guidesCount: number;
  readonly primarySite: string | null;
  readonly sites: readonly string[];
}

export interface ChannelTechnicalValidation {
  readonly https: boolean;
  readonly httpStatus: number;
  readonly cors: string;
  readonly validHls: boolean;
  readonly codecs: readonly string[];
  readonly resolutions: readonly string[];
}

export interface CatalogChannel {
  readonly channelId: string;
  readonly iptvOrgId?: string | null;
  readonly title: string;
  readonly category: string;
  readonly country: string;
  readonly region: string;
  readonly languages: readonly string[];
  readonly quality: string;
  readonly isLive: boolean;
  readonly accessStatus: ChannelAccessStatus;
  readonly playbackMode: ChannelPlaybackMode;
  readonly streamUrl?: string | null;
  readonly embedUrl?: string | null;
  readonly officialWebsite?: string | null;
  readonly sourceOrigin: string;
  readonly authorizationEvidence: string;
  readonly epg?: ChannelEpgInfo;
  readonly technicalValidation?: ChannelTechnicalValidation;
}

export interface CatalogSummary {
  readonly total: number;
  readonly authorized_direct: number;
  readonly official_embed: number;
  readonly official_site_only: number;
  readonly restricted: number;
  readonly unavailable: number;
  readonly with_epg: number;
}

export interface CatalogDocument {
  readonly schemaVersion: string;
  readonly generatedAt: string;
  readonly source: string;
  readonly summary?: CatalogSummary;
  readonly channels: readonly CatalogChannel[];
}

export function extractCategories(channels: readonly CatalogChannel[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = ['Todos'];
  for (const ch of channels) {
    if (!seen.has(ch.category)) {
      seen.add(ch.category);
      ordered.push(ch.category);
    }
  }
  return ordered;
}

export function extractCountries(channels: readonly CatalogChannel[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = ['Todos'];
  for (const ch of channels) {
    if (!seen.has(ch.country)) {
      seen.add(ch.country);
      ordered.push(ch.country);
    }
  }
  return ordered;
}

export function isPlayableInApp(channel: CatalogChannel): boolean {
  return (
    (channel.accessStatus === 'authorized_direct' && Boolean(channel.streamUrl)) ||
    (channel.accessStatus === 'official_embed' && Boolean(channel.embedUrl))
  );
}
