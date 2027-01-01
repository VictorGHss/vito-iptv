import type { ApprovedChannelOrigin, PlayerError } from '../../platform-ports/src/index.js';

export type WebGuardResult =
  | { readonly ok: true; readonly origin: string }
  | { readonly ok: false; readonly error: PlayerError };

/**
 * Espelha na camada Web a mesma política de segurança do StreamSecurityPolicy nativo Android.
 */
export function validateStreamUrl(
  channelId: string,
  streamUrl: string,
  allowlist: readonly ApprovedChannelOrigin[],
): WebGuardResult {
  let parsed: URL;
  try {
    parsed = new URL(streamUrl.trim());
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

  if (parsed.protocol === 'http:') {
    return {
      ok: false,
      error: {
        code: 'CLEARTEXT_BLOCKED',
        message: 'Tráfego HTTP em texto plano bloqueado. Utilize apenas HTTPS.',
        recoverable: false,
        channelId,
      },
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: `Esquema não permitido: ${parsed.protocol}`,
        recoverable: false,
        channelId,
      },
    };
  }

  const rule = allowlist.find((item) => item.channelId === channelId);
  if (!rule || !rule.allowedOrigins.includes(parsed.origin)) {
    return {
      ok: false,
      error: {
        code: 'UNAUTHORIZED_ORIGIN',
        message: `Origem não autorizada para o canal '${channelId}'.`,
        recoverable: false,
        channelId,
      },
    };
  }

  return { ok: true, origin: parsed.origin };
}
