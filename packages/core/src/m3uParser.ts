import type { CatalogChannel } from './catalog.js';

export interface M3uParseReport {
  readonly accepted: CatalogChannel[];
  readonly rejectedInsecureCount: number;
  readonly rejectedInvalidCount: number;
}

/**
 * Parser M3U estrito: aceita exclusivamente transmissões HTTPS com origem válida,
 * descartando URLs HTTP em texto plano ou esquemas inválidos.
 */
export function parseHttpsM3u(rawText: string, sourceRepo = 'custom-m3u'): M3uParseReport {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const accepted: CatalogChannel[] = [];
  let rejectedInsecureCount = 0;
  let rejectedInvalidCount = 0;
  const usedIds = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.startsWith('#EXTINF:')) continue;

    const nextUrl = lines[i + 1];
    if (!nextUrl || nextUrl.startsWith('#')) {
      rejectedInvalidCount += 1;
      continue;
    }

    let parsed: URL;
    try {
      parsed = new URL(nextUrl);
    } catch {
      rejectedInvalidCount += 1;
      continue;
    }

    if (parsed.protocol === 'http:') {
      rejectedInsecureCount += 1;
      continue;
    }
    if (parsed.protocol !== 'https:') {
      rejectedInvalidCount += 1;
      continue;
    }

    const title = (line.split(',').slice(1).join(',') || 'Canal sem nome').trim();
    const groupMatch = line.match(/group-title="([^"]*)"/i);
    const category = groupMatch && groupMatch[1].trim() ? groupMatch[1].trim() : 'Geral';
    const baseId = title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `canal-${accepted.length + 1}`;

    let channelId = baseId;
    let suffix = 2;
    while (usedIds.has(channelId)) {
      channelId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(channelId);

    accepted.push({
      channelId,
      title,
      category,
      region: 'BR',
      quality: 'Auto',
      streamUrl: parsed.toString(),
      allowedOrigins: [parsed.origin],
      isLive: true,
      sourceRepo,
    });
  }

  return { accepted, rejectedInsecureCount, rejectedInvalidCount };
}
