import type { CatalogChannel } from './catalog.js';
import { isPrivateOrLoopbackHost } from './streamGuard.js';

export interface M3uParseResult {
  readonly accepted: readonly CatalogChannel[];
  readonly rejectedInsecureCount: number;
  readonly rejectedPrivateHostCount: number;
  readonly rejectedInvalidCount: number;
  readonly ignoredHeaderDirectivesCount: number;
}

function readAttr(line: string, attrName: string): string | null {
  const re = new RegExp(`${attrName}="([^"]*)"`, 'i');
  const m = line.match(re);
  const val = m?.[1]?.trim();
  return val && val.length > 0 ? val : null;
}

/**
 * Parser M3U/M3U8 completo para playlists particulares fornecidas pelo usuário (R04).
 * - Extrai tvg-id, tvg-name, tvg-logo, group-title (categoria), tvg-country (país) e tvg-language (idioma).
 * - Exige HTTPS e bloqueia hosts privados/loopback (anti-SSRF).
 * - Ignora diretivas de cabeçalho arbitrário (#EXTVLCOPT / #EXTHTTP) para preservar a política de segurança.
 * - Mantém as entradas estritamente marcadas como sourceType: 'user_playlist' (nunca promovidas ao catálogo padrão).
 */
export function parseUserM3uPlaylist(
  rawText: string,
  playlistId: string,
  playlistName: string,
): M3uParseResult {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const accepted: CatalogChannel[] = [];
  let rejectedInsecureCount = 0;
  let rejectedPrivateHostCount = 0;
  let rejectedInvalidCount = 0;
  let ignoredHeaderDirectivesCount = 0;

  let pendingTitle = 'Canal da Playlist';
  let pendingGroup = 'Geral';
  let pendingCountry = 'BR';
  let pendingLanguages: string[] = ['por'];
  let pendingLogo: string | null = null;
  let pendingTvgId: string | null = null;

  const resetPending = () => {
    pendingTitle = 'Canal da Playlist';
    pendingGroup = 'Geral';
    pendingCountry = 'BR';
    pendingLanguages = ['por'];
    pendingLogo = null;
    pendingTvgId = null;
  };

  for (const line of lines) {
    if (line.startsWith('#EXTM3U')) continue;
    if (line.startsWith('#EXTVLCOPT') || line.startsWith('#EXTHTTP') || line.startsWith('#KODIPROP')) {
      ignoredHeaderDirectivesCount += 1;
      continue;
    }
    if (line.startsWith('#EXTINF')) {
      pendingGroup = readAttr(line, 'group-title') ?? 'Geral';
      pendingCountry = (readAttr(line, 'tvg-country') ?? 'BR').toUpperCase();
      const rawLang = readAttr(line, 'tvg-language');
      pendingLanguages = rawLang
        ? rawLang
            .split(/[,;/]+/)
            .map((l) => l.trim().toLowerCase())
            .filter(Boolean)
        : ['por'];
      const rawLogo = readAttr(line, 'tvg-logo');
      pendingLogo = rawLogo && rawLogo.startsWith('https://') ? rawLogo : null;
      pendingTvgId = readAttr(line, 'tvg-id');
      const commaIdx = line.lastIndexOf(',');
      const titleFromComma = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      pendingTitle = titleFromComma || readAttr(line, 'tvg-name') || 'Canal da Playlist';
      continue;
    }
    if (line.startsWith('#')) continue;

    try {
      const parsed = new URL(line);
      if (parsed.protocol !== 'https:') {
        rejectedInsecureCount += 1;
        resetPending();
        continue;
      }
      if (isPrivateOrLoopbackHost(parsed.hostname)) {
        rejectedPrivateHostCount += 1;
        resetPending();
        continue;
      }
      const slug =
        pendingTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `canal-${accepted.length + 1}`;
      accepted.push({
        channelId: `pl-${playlistId}-${slug}-${accepted.length + 1}`,
        feedId: pendingTvgId ?? `USER-${accepted.length + 1}`,
        iptvOrgId: pendingTvgId,
        title: pendingTitle,
        category: pendingGroup,
        country: pendingCountry,
        region: `${pendingCountry} • Lista Particular`,
        languages: pendingLanguages,
        modality: 'particular',
        network: playlistName,
        logoUrl: pendingLogo,
        isLive: true,
        sourceType: 'user_playlist',
        playlistId,
        playlistName,
        accessStatus: 'user_playlist',
        technicalStatus: 'unknown',
        authStatus: 'none',
        authorizationStatus: 'user_provided',
        streamUrl: parsed.toString(),
        embedUrl: null,
        officialWebsite: parsed.origin,
        sourceOrigin: `Playlist Particular (${playlistName})`,
        authorizationEvidence:
          'Transmissão fornecida pelo usuário via playlist particular local. Armazenada apenas neste dispositivo.',
        licenseOrTerms: 'Responsabilidade e autorização de acesso declaradas pelo usuário',
      });
    } catch {
      rejectedInvalidCount += 1;
    }
    resetPending();
  }

  return {
    accepted,
    rejectedInsecureCount,
    rejectedPrivateHostCount,
    rejectedInvalidCount,
    ignoredHeaderDirectivesCount,
  };
}

/**
 * Parser M3U isolado para o Laboratório Técnico de Segurança (mantido separado).
 * Nunca promove entradas ao catálogo padrão.
 */
export function parseHttpsM3u(rawText: string, sourceLabel = 'lab-m3u'): M3uParseResult {
  const parsed = parseUserM3uPlaylist(rawText, 'lab', sourceLabel);
  return {
    ...parsed,
    accepted: parsed.accepted.map((ch) => ({
      ...ch,
      channelId: ch.channelId.replace(/^pl-lab-/, 'lab-'),
      feedId: 'LAB-ISOLATED',
      region: 'Isolado (Lab)',
      modality: 'indefinida',
      isLive: false,
      sourceType: 'builtin_catalog',
      accessStatus: 'pending_review',
      technicalStatus: 'unknown',
      authorizationStatus: 'official_portal_only',
      streamUrl: null,
      sourceOrigin: sourceLabel,
      authorizationEvidence:
        'Entrada analisada isoladamente no Laboratório Técnico; não promovida ao catálogo público.',
    })),
  };
}
