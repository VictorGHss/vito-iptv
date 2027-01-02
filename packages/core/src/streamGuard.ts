import type {
  ApprovedChannelOrigin,
  PlayerError,
  StreamSourceType,
} from '../../platform-ports/src/index.js';
import type { CatalogChannel } from './catalog.js';

export type StreamGuardResult =
  | { readonly ok: true; readonly origin: string }
  | { readonly ok: false; readonly error: PlayerError };

/**
 * Bloqueia endereços de loopback, rede local (RFC1918) e link-local (SSRF).
 */
export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  return false;
}

/**
 * Constrói a allowlist de origens aprovadas EXCLUSIVAMENTE para canais do catálogo integrado
 * com accessStatus === 'approved_direct' e streamUrl HTTPS válida.
 */
export function buildApprovedOrigins(
  channels: readonly CatalogChannel[],
): ApprovedChannelOrigin[] {
  const out: ApprovedChannelOrigin[] = [];
  for (const ch of channels) {
    if (ch.sourceType !== 'builtin_catalog' || ch.accessStatus !== 'approved_direct' || !ch.streamUrl) {
      continue;
    }
    try {
      const parsed = new URL(ch.streamUrl);
      if (parsed.protocol === 'https:' && !isPrivateOrLoopbackHost(parsed.hostname)) {
        out.push({ channelId: ch.channelId, allowedOrigins: [parsed.origin] });
      }
    } catch {
      // Ignora URL malformada
    }
  }
  return out;
}

/**
 * Valida URL de transmissão antes de invocar HLS.js ou Media3 nativo.
 * - Sempre exige HTTPS e bloqueia hosts privados/loopback (anti-SSRF).
 * - Para catálogo integrado: exige correspondência estrita na allowlist oficial.
 * - Para playlists particulares do usuário e streams de addons: permite apenas HTTPS públicos
 *   (anti-SSRF), sem cabeçalhos arbitrários nem contorno de DRM.
 */
export function validateStreamUrl(
  channelId: string,
  streamUrl: string,
  allowlist: readonly ApprovedChannelOrigin[],
  sourceType: StreamSourceType = 'builtin_catalog',
): StreamGuardResult {
  let parsed: URL;
  try {
    parsed = new URL(streamUrl);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: 'URL de transmissão inválida ou malformada.',
        recoverable: false,
        channelId,
        suggestion: 'Verifique se o endereço na playlist inicia com https://.',
      },
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: {
        code: 'CLEARTEXT_BLOCKED',
        message: 'Tráfego HTTP sem criptografia TLS foi bloqueado pela política de segurança.',
        recoverable: false,
        channelId,
        suggestion: 'Use apenas transmissões servidas por HTTPS.',
      },
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      error: {
        code: 'PRIVATE_NETWORK_BLOCKED',
        message: `Endereço de rede privada ou loopback (${parsed.hostname}) bloqueado por segurança.`,
        recoverable: false,
        channelId,
        suggestion: 'Transmissões devem apontar para hosts públicos HTTPS.',
      },
    };
  }

  if (sourceType === 'builtin_catalog') {
    const allowed = allowlist.some(
      (entry) => entry.channelId === channelId && entry.allowedOrigins.includes(parsed.origin),
    );
    if (!allowed) {
      return {
        ok: false,
        error: {
          code: 'UNAUTHORIZED_ORIGIN',
          message: `Origem ${parsed.origin} não consta no catálogo integrado aprovado.`,
          recoverable: false,
          channelId,
          suggestion: 'Para reproduzir listas próprias autorizadas, importe-as na aba Minhas Listas.',
        },
      };
    }
  }

  return { ok: true, origin: parsed.origin };
}
