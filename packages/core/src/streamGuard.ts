import type { ApprovedChannelOrigin, PlayerError } from '../../platform-ports/src/index.js';
import type { CatalogChannel } from './catalog.js';

export type StreamGuardResult =
  | { readonly ok: true; readonly origin: string }
  | { readonly ok: false; readonly error: PlayerError };

/**
 * Constrói a allowlist de origens aprovadas EXCLUSIVAMENTE para canais
 * com accessStatus === 'authorized_direct' e streamUrl HTTPS válida.
 */
export function buildApprovedOrigins(
  channels: readonly CatalogChannel[],
): ApprovedChannelOrigin[] {
  const out: ApprovedChannelOrigin[] = [];
  for (const ch of channels) {
    if (ch.accessStatus !== 'authorized_direct' || !ch.streamUrl) continue;
    try {
      const parsed = new URL(ch.streamUrl);
      if (parsed.protocol === 'https:') {
        out.push({ channelId: ch.channelId, allowedOrigins: [parsed.origin] });
      }
    } catch {
      // Ignora URL malformada
    }
  }
  return out;
}

/**
 * Valida URL de transmissão na camada Web antes de invocar HLS.js ou Media3 nativo:
 * - Exige esquema https:// (sem HTTP cleartext em produção);
 * - Exige correspondência exata na allowlist de origens autorizadas.
 */
export function validateStreamUrl(
  channelId: string,
  streamUrl: string,
  allowlist: readonly ApprovedChannelOrigin[],
): StreamGuardResult {
  let parsed: URL;
  try {
    parsed = new URL(streamUrl);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: 'URL de transmissão inválida.',
        recoverable: false,
        channelId,
      },
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: {
        code: 'CLEARTEXT_BLOCKED',
        message: 'Tráfego HTTP sem TLS bloqueado pela política de segurança.',
        recoverable: false,
        channelId,
      },
    };
  }

  const allowed = allowlist.some(
    (entry) => entry.channelId === channelId && entry.allowedOrigins.includes(parsed.origin),
  );
  if (!allowed) {
    return {
      ok: false,
      error: {
        code: 'UNAUTHORIZED_ORIGIN',
        message: `Origem ${parsed.origin} não consta na lista de sinais expressamente autorizados.`,
        recoverable: false,
        channelId,
      },
    };
  }

  return { ok: true, origin: parsed.origin };
}
