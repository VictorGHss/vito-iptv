export type ChannelAccessStatus =
  | 'approved_direct'
  | 'approved_embed'
  | 'official_link'
  | 'subscription_required'
  | 'pending_review'
  | 'unavailable';

export type ChannelModality = 'aberta' | 'cabo' | 'FAST' | 'indefinida';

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
  readonly modality: ChannelModality;
  readonly epgId?: string | null;
  readonly accessStatus: ChannelAccessStatus;
  readonly note?: string | null;
  readonly sources: readonly string[];
  readonly updatedAt: string;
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
  readonly category: string;
  readonly country: string;
  readonly region: string;
  readonly languages: readonly string[];
  readonly modality: ChannelModality;
  readonly network?: string | null;
  readonly isLive: boolean;
  readonly accessStatus: ChannelAccessStatus;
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
 * Compõe a visão de catálogo da interface a partir dos 4 arquivos separados do contrato R03.
 * Somente canais presentes em playback.approved.json recebem streamUrl ou embedUrl.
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

    const fallbackEvidence =
      m.accessStatus === 'subscription_required'
        ? 'Canal por assinatura. Autenticação e contratação ocorrem exclusivamente no serviço oficial.'
        : m.accessStatus === 'pending_review'
          ? 'Emissora em revisão de direitos/embed oficial; acesso atual pelo portal oficial.'
          : 'Metadados catalogados via iptv-org; sem autorização de playback direto em terceiros.';

    return {
      channelId: m.channelId,
      feedId: m.feedId,
      iptvOrgId: m.iptvOrgId,
      title: m.name,
      category: m.category,
      country: m.country,
      region: regionParts.join(' • '),
      languages: m.languages,
      modality: m.modality,
      network: m.network,
      isLive: isDirect || isEmbed,
      accessStatus: m.accessStatus,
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
    if (!seen.has(ch.category)) {
      seen.add(ch.category);
      ordered.push(ch.category);
    }
  }
  return ordered;
}

export function isPlayableInApp(channel: CatalogChannel): boolean {
  return (
    (channel.accessStatus === 'approved_direct' && Boolean(channel.streamUrl)) ||
    (channel.accessStatus === 'approved_embed' && Boolean(channel.embedUrl))
  );
}
