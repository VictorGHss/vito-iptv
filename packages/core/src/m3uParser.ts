import type { CatalogChannel } from './catalog.js';

export interface M3uParseResult {
  readonly accepted: readonly CatalogChannel[];
  readonly rejectedInsecureCount: number;
  readonly rejectedInvalidCount: number;
}

/**
 * Parser M3U isolado para uso exclusivo no Laboratório Técnico de Segurança.
 * Nunca promove entradas para approved_direct/approved_embed nem altera o catálogo público.
 */
export function parseHttpsM3u(rawText: string, sourceLabel = 'lab-m3u'): M3uParseResult {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const accepted: CatalogChannel[] = [];
  let rejectedInsecureCount = 0;
  let rejectedInvalidCount = 0;

  let pendingTitle = 'Canal M3U (Lab)';
  let pendingGroup = 'Laboratório M3U';

  for (const line of lines) {
    if (line.startsWith('#EXTM3U')) continue;
    if (line.startsWith('#EXTINF')) {
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      pendingGroup = groupMatch?.[1]?.trim() || 'Laboratório M3U';
      const commaIdx = line.lastIndexOf(',');
      pendingTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() || 'Canal M3U (Lab)' : 'Canal M3U (Lab)';
      continue;
    }
    if (line.startsWith('#')) continue;

    try {
      const parsed = new URL(line);
      if (parsed.protocol !== 'https:') {
        rejectedInsecureCount += 1;
        continue;
      }
      const slug =
        pendingTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `lab-${accepted.length + 1}`;
      accepted.push({
        channelId: `lab-${slug}-${accepted.length + 1}`,
        feedId: 'LAB-ISOLATED',
        title: pendingTitle,
        category: pendingGroup,
        country: 'BR',
        region: 'Isolado (Lab)',
        languages: ['por'],
        modality: 'indefinida',
        isLive: false,
        accessStatus: 'pending_review',
        streamUrl: null,
        embedUrl: null,
        officialWebsite: parsed.origin,
        sourceOrigin: sourceLabel,
        authorizationEvidence:
          'Entrada analisada isoladamente no Laboratório M3U; não promovida ao catálogo público aprovado.',
      });
    } catch {
      rejectedInvalidCount += 1;
    }
  }

  return { accepted, rejectedInsecureCount, rejectedInvalidCount };
}
