import type { CatalogChannel } from './catalog.js';
import { isPrivateOrLoopbackHost } from './streamGuard.js';

export interface M3uParseResult {
  readonly accepted: readonly CatalogChannel[];
  readonly rejectedInsecureCount: number;
  readonly rejectedPrivateHostCount: number;
  readonly rejectedInvalidCount: number;
  readonly ignoredHeaderDirectivesCount: number;
  readonly duplicateCount: number;
}

const MAX_PLAYLIST_CHARS = 2_000_000;
const MAX_ENTRIES = 10_000;
const MAX_LABEL = 160;
const MAX_GROUP = 80;

function readAttr(line: string, attrName: string): string | null {
  const match = line.match(new RegExp(`(?:^|\\s)${attrName}="([^"]*)"`, 'i'));
  return match?.[1]?.trim().slice(0, MAX_LABEL) || null;
}
function slug(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'channel';
}

/** Parse a user's private playlist. User consent is handled by the UI before this function is called. */
export function parseUserM3uPlaylist(rawText: string, playlistId: string, playlistName: string): M3uParseResult {
  if (rawText.length > MAX_PLAYLIST_CHARS) throw new Error('Playlist excede o limite de 2 MB.');
  const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const accepted: CatalogChannel[] = [];
  const seen = new Set<string>();
  let rejectedInsecureCount = 0;
  let rejectedPrivateHostCount = 0;
  let rejectedInvalidCount = 0;
  let ignoredHeaderDirectivesCount = 0;
  let duplicateCount = 0;
  let pendingTitle = 'Canal da Playlist';
  let pendingGroup = 'Geral';
  let pendingCountry = 'BR';
  let pendingLanguages = ['por'];
  let pendingLogo: string | null = null;
  let pendingTvgId: string | null = null;
  const reset = () => {
    pendingTitle = 'Canal da Playlist'; pendingGroup = 'Geral'; pendingCountry = 'BR';
    pendingLanguages = ['por']; pendingLogo = null; pendingTvgId = null;
  };

  for (const line of lines) {
    if (line.startsWith('#EXTM3U')) continue;
    if (line.startsWith('#EXTVLCOPT') || line.startsWith('#EXTHTTP') || line.startsWith('#KODIPROP')) {
      ignoredHeaderDirectivesCount += 1; continue;
    }
    if (line.startsWith('#EXTINF')) {
      pendingGroup = (readAttr(line, 'group-title') ?? 'Geral').slice(0, MAX_GROUP);
      pendingCountry = (readAttr(line, 'tvg-country') ?? 'BR').toUpperCase().slice(0, 3);
      pendingLanguages = (readAttr(line, 'tvg-language') ?? 'por').split(/[,;/]+/).map((value) => value.trim().toLowerCase()).filter(Boolean).slice(0, 8);
      pendingTvgId = readAttr(line, 'tvg-id');
      const logo = readAttr(line, 'tvg-logo');
      try {
        if (logo) { const parsedLogo = new URL(logo); if (parsedLogo.protocol === 'https:' && !parsedLogo.username && !parsedLogo.password && !isPrivateOrLoopbackHost(parsedLogo.hostname)) pendingLogo = parsedLogo.href; }
      } catch { pendingLogo = null; }
      const comma = line.lastIndexOf(',');
      pendingTitle = (comma >= 0 ? line.slice(comma + 1).trim() : readAttr(line, 'tvg-name') ?? 'Canal da Playlist').slice(0, MAX_LABEL) || 'Canal da Playlist';
      continue;
    }
    if (line.startsWith('#')) continue;
    try {
      const url = new URL(line);
      if (url.protocol !== 'https:' || url.username || url.password) { rejectedInsecureCount += 1; reset(); continue; }
      if (isPrivateOrLoopbackHost(url.hostname)) { rejectedPrivateHostCount += 1; reset(); continue; }
      if (url.href.length > 2048 || url.hostname.length > 253) { rejectedInvalidCount += 1; reset(); continue; }
      if (seen.has(url.href)) { duplicateCount += 1; reset(); continue; }
      if (accepted.length >= MAX_ENTRIES) throw new Error('Playlist excede 10.000 entradas.');
      seen.add(url.href);
      accepted.push({
        channelId: `pl-${slug(playlistId)}-${slug(pendingTitle)}-${accepted.length + 1}`,
        feedId: pendingTvgId ?? `USER-${accepted.length + 1}`, iptvOrgId: pendingTvgId,
        title: pendingTitle, category: pendingGroup, country: pendingCountry,
        region: `${pendingCountry} • Lista Particular`, languages: pendingLanguages,
        modality: 'particular', network: playlistName.slice(0, MAX_LABEL), logoUrl: pendingLogo,
        isLive: true, sourceType: 'user_playlist', playlistId, playlistName,
        accessStatus: 'user_playlist', technicalStatus: 'unknown', authStatus: 'none',
        authorizationStatus: 'user_provided', streamUrl: url.href, embedUrl: null,
        officialWebsite: url.origin, sourceOrigin: `Playlist Particular (${playlistName.slice(0, MAX_LABEL)})`,
        authorizationEvidence: 'Transmissão particular fornecida pelo usuário, que confirmou ter autorização de acesso. Armazenada apenas neste dispositivo.',
        licenseOrTerms: 'Acesso fornecido pelo usuário; controles de acesso continuam aplicáveis.',
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('10.000')) throw error;
      rejectedInvalidCount += 1;
    }
    reset();
  }
  return { accepted, rejectedInsecureCount, rejectedPrivateHostCount, rejectedInvalidCount, ignoredHeaderDirectivesCount, duplicateCount };
}

/** Lab adapter uses the same parser while stripping every playback reference. */
export function parseHttpsM3u(rawText: string, sourceLabel = 'lab-m3u'): M3uParseResult {
  const parsed = parseUserM3uPlaylist(rawText, 'lab', sourceLabel);
  return { ...parsed, accepted: parsed.accepted.map((channel) => ({
    ...channel, channelId: channel.channelId.replace(/^pl-lab-/, 'lab-'), feedId: 'LAB-ISOLATED',
    region: 'Isolado (Lab)', modality: 'indefinida', isLive: false, sourceType: 'builtin_catalog',
    accessStatus: 'pending_review', technicalStatus: 'unknown', authorizationStatus: 'official_portal_only',
    streamUrl: null, sourceOrigin: sourceLabel,
    authorizationEvidence: 'Entrada analisada isoladamente no Laboratório Técnico; não promovida ao catálogo público.',
  })) };
}
