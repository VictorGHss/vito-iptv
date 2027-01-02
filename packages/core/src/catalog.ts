import type { StreamSourceType } from '../../platform-ports/src/index.js';

export type ChannelAccessStatus =
  | 'approved_direct'
  | 'approved_embed'
  | 'user_playlist'
  | 'official_link'
  | 'subscription_required'
  | 'pending_review'
  | 'unavailable';

export type ChannelModality = 'aberta' | 'cabo' | 'FAST' | 'particular' | 'indefinida';

export type TechnicalAvailabilityStatus =
  | 'online'
  | 'offline'
  | 'cors_blocked'
  | 'codec_unsupported'
  | 'unknown';

export type AuthenticationStatus =
  | 'none'
  | 'login_required'
  | 'subscription_required'
  | 'drm_protected';

export type PlaybackAuthorizationStatus =
  | 'authorized_public'
  | 'user_provided'
  | 'official_portal_only'
  | 'restricted';

export interface ChannelMetadataRecord {
  readonly channelId: string;
  readonly feedId: string;
  readonly iptvOrgId?: string | null;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly country: string;
  readonly state?: string | null;
  readonly city?: string | null;
  readonly category: string;
  readonly languages: readonly string[];
  readonly network?: string | null;
  readonly website?: string | null;
  readonly logoUrl?: string | null;
  readonly modality: ChannelModality;
  readonly epgId?: string | null;
  readonly accessStatus: Exclude<ChannelAccessStatus, 'user_playlist'>;
  readonly note?: string | null;
  readonly sources: readonly string[];
  readonly updatedAt: string;
}

export type ChannelHealthStatus =
  | 'verified_playback'
  | 'source_available'
  | 'access_denied'
  | 'unavailable'
  | 'unconfirmed_compat';

export interface ChannelHealthDetails {
  readonly videoWidth?: number | null;
  readonly videoHeight?: number | null;
  readonly readyState?: number | null;
  readonly durationVerifiedSec?: number | null;
  readonly startupMs?: number | null;
  readonly engine?: string | null;
  readonly errorCode?: string | null;
  readonly checkedAt?: string | null;
}

export interface ApprovedPlaybackRecord {
  readonly channelId: string;
  readonly mode: 'direct-hls' | 'official-embed';
  readonly authorizedOrigin: string;
  readonly validatedUrl: string;
  readonly evidence: string;
  readonly licenseOrTerms: string;
  readonly verifiedAt: string;
  readonly territorialRestrictions: string;
  readonly healthStatus?: ChannelHealthStatus;
  readonly healthVerifiedAt?: string | null;
  readonly healthDetails?: ChannelHealthDetails | null;
}

export interface RestrictedChannelRecord {
  readonly channelId: string;
  readonly iptvOrgId?: string | null;
  readonly name: string;
  readonly accessStatus: ChannelAccessStatus;
  readonly officialReference?: string | null;
  readonly reason: string;
  readonly blocklistReason?: string | null;
}

export interface EpgChannelRecord {
  readonly channelId: string;
  readonly epgId: string;
  readonly timezone: string;
  readonly guidesCount: number;
  readonly primarySite: string | null;
  readonly sites: readonly string[];
  readonly brazilTvEpgEligible: boolean;
}

export interface CatalogChannel {
  readonly channelId: string;
  readonly feedId: string;
  readonly iptvOrgId?: string | null;
  readonly title: string;
  readonly aliases?: readonly string[];
  readonly category: string;
  readonly country: string;
  readonly region: string;
  readonly languages: readonly string[];
  readonly modality: ChannelModality;
  readonly network?: string | null;
  readonly logoUrl?: string | null;
  readonly isLive: boolean;
  readonly sourceType: StreamSourceType;
  readonly playlistId?: string | null;
  readonly playlistName?: string | null;
  readonly accessStatus: ChannelAccessStatus;
  readonly technicalStatus: TechnicalAvailabilityStatus;
  readonly authStatus: AuthenticationStatus;
  readonly authorizationStatus: PlaybackAuthorizationStatus;
  readonly healthStatus?: ChannelHealthStatus;
  readonly healthVerifiedAt?: string | null;
  readonly healthDetails?: ChannelHealthDetails | null;
  readonly streamUrl?: string | null;
  readonly embedUrl?: string | null;
  readonly officialWebsite?: string | null;
  readonly sourceOrigin: string;
  readonly authorizationEvidence: string;
  readonly licenseOrTerms?: string | null;
  readonly epg?: {
    readonly available: boolean;
    readonly guidesCount: number;
    readonly primarySite: string | null;
  };
}

export interface MetadataDocument {
  readonly schemaVersion: string;
  readonly generatedAt: string;
  readonly channels: readonly ChannelMetadataRecord[];
}

export interface PlaybackApprovedDocument {
  readonly schemaVersion: string;
  readonly approved: readonly ApprovedPlaybackRecord[];
}

export interface RestrictedDocument {
  readonly schemaVersion: string;
  readonly restricted: readonly RestrictedChannelRecord[];
}

export interface EpgDocument {
  readonly schemaVersion: string;
  readonly timezone: string;
  readonly entries: readonly EpgChannelRecord[];
}

/**
 * Compõe o catálogo integrado a partir dos 4 arquivos separados.
 * Diferencia explicitamente disponibilidade técnica, autenticação e autorização de reprodução.
 */
export function composeCatalog(
  metaDoc: MetadataDocument,
  playbackDoc: PlaybackApprovedDocument,
  restrictedDoc: RestrictedDocument,
  epgDoc: EpgDocument,
): CatalogChannel[] {
  const playbackMap = new Map(playbackDoc.approved.map((p) => [p.channelId, p]));
  const restrictedMap = new Map(restrictedDoc.restricted.map((r) => [r.channelId, r]));
  const epgMap = new Map(epgDoc.entries.map((e) => [e.channelId, e]));

  return metaDoc.channels.map((m) => {
    const pb = playbackMap.get(m.channelId);
    const rs = restrictedMap.get(m.channelId);
    const epg = epgMap.get(m.channelId);

    const isDirect = m.accessStatus === 'approved_direct' && pb?.mode === 'direct-hls';
    const isEmbed = m.accessStatus === 'approved_embed' && pb?.mode === 'official-embed';

    const regionParts = [m.country];
    if (m.state) regionParts.push(m.state);
    if (m.city) regionParts.push(m.city);

    const technicalStatus: TechnicalAvailabilityStatus = isDirect || isEmbed
      ? 'online'
      : m.accessStatus === 'unavailable'
        ? 'offline'
        : 'unknown';

    const authStatus: AuthenticationStatus =
      m.accessStatus === 'subscription_required' ? 'subscription_required' : 'none';

    const authorizationStatus: PlaybackAuthorizationStatus =
      isDirect || isEmbed
        ? 'authorized_public'
        : m.accessStatus === 'unavailable' || m.accessStatus === 'subscription_required'
          ? 'restricted'
          : 'official_portal_only';

    const fallbackEvidence =
      m.accessStatus === 'subscription_required'
        ? 'Canal por assinatura (TV paga). Assista no portal oficial ou importe sua própria playlist particular autorizada.'
        : m.accessStatus === 'pending_review'
          ? 'Emissora em revisão de sinal direto; disponível no portal oficial ou via playlist particular do usuário.'
          : 'Metadados catalogados via iptv-org; acesso disponível pelo portal oficial da emissora.';

    const healthStatus: ChannelHealthStatus | undefined = pb?.healthStatus
      ? pb.healthStatus
      : isDirect || isEmbed
        ? 'source_available'
        : m.accessStatus === 'unavailable'
          ? 'unavailable'
          : undefined;

    return {
      channelId: m.channelId,
      feedId: m.feedId,
      iptvOrgId: m.iptvOrgId,
      title: m.name,
      aliases: m.aliases,
      category: m.category,
      country: m.country,
      region: regionParts.join(' • '),
      languages: m.languages,
      modality: m.modality,
      network: m.network,
      logoUrl: m.logoUrl ?? null,
      isLive: isDirect || isEmbed,
      sourceType: 'builtin_catalog',
      playlistId: null,
      playlistName: null,
      accessStatus: m.accessStatus,
      technicalStatus,
      authStatus,
      authorizationStatus,
      healthStatus,
      healthVerifiedAt: pb?.healthVerifiedAt ?? null,
      healthDetails: pb?.healthDetails ?? null,
      streamUrl: isDirect ? pb.validatedUrl : null,
      embedUrl: isEmbed ? pb.validatedUrl : null,
      officialWebsite: m.website ?? rs?.officialReference ?? null,
      sourceOrigin: m.sources.join(' + '),
      authorizationEvidence: pb?.evidence ?? rs?.reason ?? m.note ?? fallbackEvidence,
      licenseOrTerms: pb?.licenseOrTerms ?? null,
      epg: {
        available: Boolean(epg),
        guidesCount: epg?.guidesCount ?? 0,
        primarySite: epg?.primarySite ?? null,
      },
    };
  });
}

export function extractCategories(channels: readonly CatalogChannel[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = ['Todos'];
  for (const ch of channels) {
    const val = ch.category?.trim() || 'Geral';
    if (!seen.has(val)) {
      seen.add(val);
      ordered.push(val);
    }
  }
  return ordered;
}

export function extractCountries(channels: readonly CatalogChannel[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = ['Todos'];
  for (const ch of channels) {
    const val = ch.country?.trim().toUpperCase();
    if (val && !seen.has(val)) {
      seen.add(val);
      ordered.push(val);
    }
  }
  return ordered;
}

export function extractLanguages(channels: readonly CatalogChannel[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = ['Todos'];
  for (const ch of channels) {
    for (const lang of ch.languages) {
      const val = lang.trim().toLowerCase();
      if (val && !seen.has(val)) {
        seen.add(val);
        ordered.push(val);
      }
    }
  }
  return ordered;
}

export function isPlayableInApp(channel: CatalogChannel): boolean {
  return (
    (channel.accessStatus === 'approved_direct' && Boolean(channel.streamUrl)) ||
    (channel.accessStatus === 'approved_embed' && Boolean(channel.embedUrl)) ||
    (channel.accessStatus === 'user_playlist' && Boolean(channel.streamUrl))
  );
}
