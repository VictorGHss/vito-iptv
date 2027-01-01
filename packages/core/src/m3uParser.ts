import type { CatalogChannel } from './catalog.js';

export interface M3uParseResult {
  readonly accepted: readonly CatalogChannel[];
  readonly rejectedInsecureCount: number;
  readonly rejectedInvalidCount: number;
  readonly duplicateCount: number;
}

const MAX_PLAYLIST_CHARS = 2_000_000;
const MAX_ENTRIES = 10_000;
const MAX_LABEL = 160;
const MAX_GROUP = 80;

/** Parses user supplied playlists into an isolated, non-authorized catalog. */
export function parseHttpsM3u(rawText: string, sourceLabel = 'private-playlist'): M3uParseResult {
  if (rawText.length > MAX_PLAYLIST_CHARS) throw new Error('Playlist excede o limite de 2 MB.');
  const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const accepted: CatalogChannel[] = [];
  let rejectedInsecureCount = 0;
  let rejectedInvalidCount = 0;
  let duplicateCount = 0;
  const seen = new Set<string>();
  let pendingTitle = 'Canal importado';
  let pendingGroup = 'Playlist particular';
  let ordinal = 0;
  for (const line of lines) {
    if (line.startsWith('#EXTINF')) {
      const group = line.match(/(?:^|\s)group-title="([^"]*)"/i)?.[1];
      pendingGroup = (group || 'Playlist particular').slice(0, MAX_GROUP);
      const comma = line.lastIndexOf(',');
      pendingTitle = (comma >= 0 ? line.slice(comma + 1).trim() : 'Canal importado').slice(0, MAX_LABEL);
      continue;
    }
    if (line.startsWith('#')) continue;
    ordinal += 1;
    try {
      const url = new URL(line);
      if (url.protocol !== 'https:' || url.username || url.password) {
        rejectedInsecureCount += 1;
        continue;
      }
      if (url.hostname.length > 253 || url.href.length > 2048) throw new Error('invalid URL');
      const canonical = url.href;
      if (seen.has(canonical)) { duplicateCount += 1; continue; }
      seen.add(canonical);
      const slug = pendingTitle.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'channel';
      accepted.push({ channelId: `private-${slug}-${ordinal}`, feedId: 'PRIVATE-PLAYLIST', title: pendingTitle || 'Canal importado', category: pendingGroup, country: 'ZZ', region: 'Playlist particular', languages: [], modality: 'indefinida', isLive: false, accessStatus: 'pending_review', streamUrl: null, embedUrl: null, officialWebsite: url.origin, sourceOrigin: sourceLabel.slice(0, MAX_LABEL), authorizationEvidence: 'Playlist particular isolada. A origem deve ser autorizada pelo titular; a importação não habilita reprodução nem altera a lista aprovada.' });
    } catch {
      rejectedInvalidCount += 1;
    }
  }
  if (accepted.length > MAX_ENTRIES) throw new Error('Playlist excede 10.000 entradas.');
  return { accepted, rejectedInsecureCount, rejectedInvalidCount, duplicateCount };
}
