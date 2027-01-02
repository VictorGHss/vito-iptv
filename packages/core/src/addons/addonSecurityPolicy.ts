import type {
  AddonError,
  AddonRequestOptions,
  AddonStreamCandidate,
  AddonSubtitleRef,
} from '../../../platform-ports/src/index.js';
import { isPrivateOrLoopbackHost } from '../streamGuard.js';

export const MAX_ADDON_URL_LENGTH = 2048;
const MAX_HOSTNAME_LENGTH = 253;
const MAX_STREAM_NAME_LENGTH = 160;
const MAX_STREAM_DESCRIPTION_LENGTH = 500;
const MAX_BINGE_GROUP_LENGTH = 120;
const MAX_SUBTITLES_PER_STREAM = 30;
const YT_ID_PATTERN = /^[a-zA-Z0-9_-]{6,20}$/;

const ARCHIVE_STREAM_KEYS = ['rarUrls', 'zipUrls', '7zipUrls', 'tgzUrls', 'tarUrls'] as const;
const ARCHIVE_EXTENSIONS = ['.rar', '.zip', '.7z', '.7zip', '.tgz', '.tar', '.gz', '.bz2', '.nzb'] as const;
const INSECURE_MEDIA_SCHEMES = ['http:', 'rtmp:', 'udp:', 'mms:', 'ftp:'] as const;
const UNSUPPORTED_MEDIA_SCHEMES = ['rtmps:', 'rtsp:', 'rtsps:', 'file:', 'javascript:', 'data:', 'blob:'] as const;

export const BLOCKED_STREAM_REASONS = {
  P2P_TORRENT_BLOCKED: 'P2P_TORRENT_BLOCKED',
  P2P_STREAM_BLOCKED: 'P2P_STREAM_BLOCKED',
  USENET_NZB_BLOCKED: 'USENET_NZB_BLOCKED',
  ARCHIVE_STREAM_BLOCKED: 'ARCHIVE_STREAM_BLOCKED',
  INSECURE_PROTOCOL: 'INSECURE_PROTOCOL',
  UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL',
  PRIVATE_HOST_BLOCKED: 'PRIVATE_HOST_BLOCKED',
  CREDENTIALS_IN_URL_BLOCKED: 'CREDENTIALS_IN_URL_BLOCKED',
  INVALID_URL: 'INVALID_URL',
  INVALID_YT_ID: 'INVALID_YT_ID',
  EMPTY_STREAM: 'EMPTY_STREAM',
} as const;

export type BlockedStreamReason =
  (typeof BLOCKED_STREAM_REASONS)[keyof typeof BLOCKED_STREAM_REASONS];

export type AddonUrlValidationResult =
  | { readonly ok: true; readonly url: string; readonly parsed: URL; readonly origin: string }
  | { readonly ok: false; readonly error: AddonError };

export type ManifestUrlValidationResult =
  | {
      readonly ok: true;
      readonly manifestUrl: string;
      readonly baseUrl: string;
      readonly origin: string;
    }
  | { readonly ok: false; readonly error: AddonError };

/**
 * Identifica estritamente hosts de loopback local (usado apenas quando
 * `allowDebugLoopback: true` em QA automatizado local).
 * Nunca libera IPs privados RFC1918 ou link-local.
 */
export function isLoopbackOnlyHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/**
 * Normaliza entradas de manifesto `stremio://` para `https://`.
 */
export function normalizeManifestUrlInput(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^stremio:\/\//i.test(trimmed)) {
    return `https://${trimmed.slice('stremio://'.length)}`;
  }
  return trimmed;
}

/**
 * Valida URL HTTP(S) de manifesto, recurso ou stream de addon.
 * - Exige HTTPS (exceto loopback estrito quando `allowDebugLoopback: true`).
 * - Rejeita credenciais embutidas, URLs > 2048 caracteres e hosts privados (anti-SSRF).
 */
export function validateAddonUrl(
  rawUrl: string,
  options?: AddonRequestOptions,
): AddonUrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: 'URL de addon vazia ou inválida.',
        url: null,
      },
    };
  }

  if (trimmed.length > MAX_ADDON_URL_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: `URL de addon excede o limite de ${MAX_ADDON_URL_LENGTH} caracteres.`,
        url: null,
      },
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: 'URL de addon malformada.',
        url: null,
      },
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: 'URLs com credenciais embutidas são bloqueadas por segurança.',
        url: null,
      },
    };
  }

  if (parsed.hostname.length > MAX_HOSTNAME_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: 'Nome de host excede o limite permitido.',
        url: null,
      },
    };
  }

  const allowLoopback = Boolean(options?.allowDebugLoopback);
  const loopbackHost = isLoopbackOnlyHost(parsed.hostname);

  if (parsed.protocol === 'http:') {
    if (!allowLoopback || !loopbackHost) {
      return {
        ok: false,
        error: {
          code: 'INSECURE_PROTOCOL',
          message: 'Apenas endpoints HTTPS são permitidos para addons.',
          url: null,
        },
      };
    }
  } else if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: {
        code: 'INSECURE_PROTOCOL',
        message: `Protocolo ${parsed.protocol} não permitido; utilize HTTPS.`,
        url: null,
      },
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname) && !(allowLoopback && loopbackHost)) {
    return {
      ok: false,
      error: {
        code: 'PRIVATE_HOST_BLOCKED',
        message: `Host privado ou de loopback (${parsed.hostname}) bloqueado pela política anti-SSRF.`,
        url: null,
      },
    };
  }

  parsed.hash = '';
  const finalUrl = parsed.href;
  if (finalUrl.length > MAX_ADDON_URL_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: `URL normalizada excede o limite de ${MAX_ADDON_URL_LENGTH} caracteres.`,
        url: null,
      },
    };
  }

  return {
    ok: true,
    url: finalUrl,
    parsed,
    origin: parsed.origin,
  };
}

/**
 * Normaliza `stremio://` -> `https://`, valida segurança e preserva caminhos de configuração
 * (ex.: `https://example.org/cfg-ptbr-hd/manifest.json` -> base `https://example.org/cfg-ptbr-hd`).
 */
export function normalizeAndValidateManifestUrl(
  rawUrl: string,
  options?: AddonRequestOptions,
): ManifestUrlValidationResult {
  const trimmed = rawUrl.trim();
  if (trimmed.length > MAX_ADDON_URL_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: `URL de manifesto excede o limite de ${MAX_ADDON_URL_LENGTH} caracteres.`,
        url: null,
      },
    };
  }

  const normalizedInput = normalizeManifestUrlInput(trimmed);
  const check = validateAddonUrl(normalizedInput, options);
  if (!check.ok) {
    return check;
  }

  const parsed = new URL(check.url);
  let basePath = parsed.pathname;

  if (/\/manifest\.json$/i.test(basePath)) {
    basePath = basePath.replace(/\/manifest\.json$/i, '');
  } else {
    basePath = basePath.replace(/\/+$/, '');
    parsed.pathname = `${basePath}/manifest.json`;
  }

  basePath = basePath.replace(/\/+$/, '');
  const manifestUrl = parsed.href;
  if (manifestUrl.length > MAX_ADDON_URL_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_URL',
        message: `URL de manifesto excede o limite de ${MAX_ADDON_URL_LENGTH} caracteres.`,
        url: null,
      },
    };
  }

  const baseUrl = `${parsed.origin}${basePath}`;
  return {
    ok: true,
    manifestUrl,
    baseUrl,
    origin: parsed.origin,
  };
}

/**
 * Valida URLs de assets (poster, background, logo, thumbnail e legendas) exigindo
 * HTTPS público (ou loopback estrito em testes com `allowDebugLoopback: true`).
 */
export function validateAddonAssetUrl(
  url: string | null | undefined,
  options?: AddonRequestOptions,
): string | null {
  if (typeof url !== 'string') return null;
  const check = validateAddonUrl(url, options);
  return check.ok ? check.url : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

function hasNonEmptyValue(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value);
}

function detectProxyHeaders(raw: Record<string, unknown>): boolean {
  if (raw.proxyHeaders && typeof raw.proxyHeaders === 'object') {
    if (Object.keys(raw.proxyHeaders as Record<string, unknown>).length > 0) return true;
  }
  const hints = isPlainRecord(raw.behaviorHints) ? raw.behaviorHints : null;
  if (!hints || !hints.proxyHeaders) return false;
  if (typeof hints.proxyHeaders !== 'object' || Array.isArray(hints.proxyHeaders)) {
    return Boolean(hints.proxyHeaders);
  }
  const ph = hints.proxyHeaders as Record<string, unknown>;
  const req = isPlainRecord(ph.request) ? Object.keys(ph.request).length > 0 : false;
  const res = isPlainRecord(ph.response) ? Object.keys(ph.response).length > 0 : false;
  return req || res || Object.keys(ph).length > 0;
}

function extractScheme(rawUrl: string): string | null {
  const match = rawUrl.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)/);
  return match?.[1]?.toLowerCase() ?? null;
}

function isArchivePathname(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return ARCHIVE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function inferMimeType(
  pathname: string,
  filenameHint?: string,
): AddonStreamCandidate['mimeType'] {
  const candidates = [pathname.toLowerCase()];
  if (filenameHint) candidates.push(filenameHint.toLowerCase());

  for (const target of candidates) {
    if (target.endsWith('.m3u8') || target.endsWith('.m3u')) return 'application/x-mpegURL';
    if (target.endsWith('.mp4') || target.endsWith('.m4v')) return 'video/mp4';
    if (target.endsWith('.webm')) return 'video/webm';
    if (target.endsWith('.ts') || target.endsWith('.m2ts')) return 'video/mp2t';
  }
  return null;
}

function sanitizeStreamSubtitles(
  rawSubtitles: unknown,
  options?: AddonRequestOptions,
): AddonSubtitleRef[] {
  if (!Array.isArray(rawSubtitles)) return [];
  const valid: AddonSubtitleRef[] = [];
  for (let i = 0; i < rawSubtitles.length && valid.length < MAX_SUBTITLES_PER_STREAM; i += 1) {
    const entry = rawSubtitles[i];
    if (!isPlainRecord(entry)) continue;
    const url = validateAddonAssetUrl(
      typeof entry.url === 'string' ? entry.url : null,
      options,
    );
    if (!url) continue;
    const lang = cleanText(entry.lang, 32) ?? 'und';
    const id = cleanText(entry.id, 80) ?? `sub-${i + 1}-${lang}`;
    const label = cleanText(entry.label, 80);
    valid.push({
      id,
      lang,
      ...(label ? { label } : {}),
      url,
    });
  }
  return valid;
}

function validateStreamCandidateUrl(
  rawUrl: string,
  options?: AddonRequestOptions,
): { readonly ok: true; readonly url: string; readonly parsed: URL } | { readonly ok: false; readonly reason: BlockedStreamReason } {
  const scheme = extractScheme(rawUrl);
  if (scheme === 'magnet:') {
    return { ok: false, reason: BLOCKED_STREAM_REASONS.P2P_TORRENT_BLOCKED };
  }
  if (scheme === 'acestream:') {
    return { ok: false, reason: BLOCKED_STREAM_REASONS.P2P_STREAM_BLOCKED };
  }
  if (scheme && INSECURE_MEDIA_SCHEMES.includes(scheme as (typeof INSECURE_MEDIA_SCHEMES)[number])) {
    if (scheme === 'http:' && options?.allowDebugLoopback) {
      const check = validateAddonUrl(rawUrl, options);
      if (check.ok) {
        if (isArchivePathname(check.parsed.pathname)) {
          return { ok: false, reason: BLOCKED_STREAM_REASONS.ARCHIVE_STREAM_BLOCKED };
        }
        return { ok: true, url: check.url, parsed: check.parsed };
      }
      return {
        ok: false,
        reason:
          check.error.code === 'PRIVATE_HOST_BLOCKED'
            ? BLOCKED_STREAM_REASONS.PRIVATE_HOST_BLOCKED
            : check.error.code === 'INSECURE_PROTOCOL'
              ? BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL
              : check.error.message.includes('credenciais')
                ? BLOCKED_STREAM_REASONS.CREDENTIALS_IN_URL_BLOCKED
                : BLOCKED_STREAM_REASONS.INVALID_URL,
      };
    }
    return { ok: false, reason: BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL };
  }
  if (scheme && UNSUPPORTED_MEDIA_SCHEMES.includes(scheme as (typeof UNSUPPORTED_MEDIA_SCHEMES)[number])) {
    return { ok: false, reason: BLOCKED_STREAM_REASONS.UNSUPPORTED_PROTOCOL };
  }

  const check = validateAddonUrl(rawUrl, options);
  if (!check.ok) {
    if (check.error.code === 'PRIVATE_HOST_BLOCKED') {
      return { ok: false, reason: BLOCKED_STREAM_REASONS.PRIVATE_HOST_BLOCKED };
    }
    if (check.error.code === 'INSECURE_PROTOCOL') {
      return { ok: false, reason: BLOCKED_STREAM_REASONS.INSECURE_PROTOCOL };
    }
    if (check.error.message.includes('credenciais')) {
      return { ok: false, reason: BLOCKED_STREAM_REASONS.CREDENTIALS_IN_URL_BLOCKED };
    }
    return { ok: false, reason: BLOCKED_STREAM_REASONS.INVALID_URL };
  }

  if (isArchivePathname(check.parsed.pathname)) {
    return { ok: false, reason: BLOCKED_STREAM_REASONS.ARCHIVE_STREAM_BLOCKED };
  }

  return { ok: true, url: check.url, parsed: check.parsed };
}

/**
 * Classifica e sanitiza um stream bruto vindo de um addon Stremio.
 * - Rejeita P2P (`infoHash`, `magnet:`, `acestream:`), `rtmp:`, `nzbUrl` e arquivos compactados.
 * - Descarta `behaviorHints.proxyHeaders` e sinaliza `ignoredProxyHeaders: true`.
 * - Valida URLs diretas, `externalUrl`, `ytId` e `subtitles[]`.
 */
export function classifyStremioStream(
  rawStream: unknown,
  index: number,
  options?: AddonRequestOptions,
): AddonStreamCandidate {
  if (!isPlainRecord(rawStream)) {
    return {
      id: `stream-${index + 1}`,
      url: null,
      externalUrl: null,
      ytId: null,
      mimeType: null,
      subtitles: [],
      ignoredProxyHeaders: false,
      blockedReason: BLOCKED_STREAM_REASONS.EMPTY_STREAM,
    };
  }

  const id = cleanText(rawStream.id, 120) ?? `stream-${index + 1}`;
  const name = cleanText(rawStream.name, MAX_STREAM_NAME_LENGTH);
  const description = cleanText(rawStream.description ?? rawStream.title, MAX_STREAM_DESCRIPTION_LENGTH);
  const hints = isPlainRecord(rawStream.behaviorHints) ? rawStream.behaviorHints : null;
  const bingeGroup = hints ? cleanText(hints.bingeGroup, MAX_BINGE_GROUP_LENGTH) ?? null : null;
  const filenameHint = hints ? cleanText(hints.filename, 200) : undefined;
  const notWebReady = hints && typeof hints.notWebReady === 'boolean' ? hints.notWebReady : undefined;
  const ignoredProxyHeaders = detectProxyHeaders(rawStream);
  const subtitles = sanitizeStreamSubtitles(rawStream.subtitles, options);

  const baseMeta = {
    id,
    ...(name ? { name } : {}),
    ...(description ? { description } : {}),
    subtitles,
    bingeGroup,
    ...(notWebReady !== undefined ? { notWebReady } : {}),
    ignoredProxyHeaders,
  };

  if (hasNonEmptyValue(rawStream.infoHash)) {
    return {
      ...baseMeta,
      url: null,
      externalUrl: null,
      ytId: null,
      mimeType: null,
      blockedReason: BLOCKED_STREAM_REASONS.P2P_TORRENT_BLOCKED,
    };
  }

  if (hasNonEmptyValue(rawStream.nzbUrl)) {
    return {
      ...baseMeta,
      url: null,
      externalUrl: null,
      ytId: null,
      mimeType: null,
      blockedReason: BLOCKED_STREAM_REASONS.USENET_NZB_BLOCKED,
    };
  }

  if (ARCHIVE_STREAM_KEYS.some((key) => hasNonEmptyValue(rawStream[key]))) {
    return {
      ...baseMeta,
      url: null,
      externalUrl: null,
      ytId: null,
      mimeType: null,
      blockedReason: BLOCKED_STREAM_REASONS.ARCHIVE_STREAM_BLOCKED,
    };
  }

  const rawDirectUrl = typeof rawStream.url === 'string' && rawStream.url.trim() ? rawStream.url.trim() : null;
  const rawExternalUrl =
    typeof rawStream.externalUrl === 'string' && rawStream.externalUrl.trim()
      ? rawStream.externalUrl.trim()
      : null;
  const rawYtId = typeof rawStream.ytId === 'string' && rawStream.ytId.trim() ? rawStream.ytId.trim() : null;

  if (rawDirectUrl) {
    const urlCheck = validateStreamCandidateUrl(rawDirectUrl, options);
    if (!urlCheck.ok) {
      return {
        ...baseMeta,
        url: null,
        externalUrl: null,
        ytId: null,
        mimeType: null,
        blockedReason: urlCheck.reason,
      };
    }

    let safeExternalUrl: string | null = null;
    if (rawExternalUrl) {
      const extCheck = validateStreamCandidateUrl(rawExternalUrl, options);
      safeExternalUrl = extCheck.ok ? extCheck.url : null;
    }

    return {
      ...baseMeta,
      url: urlCheck.url,
      externalUrl: safeExternalUrl,
      ytId: null,
      mimeType: inferMimeType(urlCheck.parsed.pathname, filenameHint),
      blockedReason: null,
    };
  }

  if (rawExternalUrl) {
    const extCheck = validateStreamCandidateUrl(rawExternalUrl, options);
    if (!extCheck.ok) {
      return {
        ...baseMeta,
        url: null,
        externalUrl: null,
        ytId: null,
        mimeType: null,
        blockedReason: extCheck.reason,
      };
    }

    return {
      ...baseMeta,
      url: null,
      externalUrl: extCheck.url,
      ytId: null,
      mimeType: null,
      blockedReason: null,
    };
  }

  if (rawYtId) {
    if (!YT_ID_PATTERN.test(rawYtId)) {
      return {
        ...baseMeta,
        url: null,
        externalUrl: null,
        ytId: null,
        mimeType: null,
        blockedReason: BLOCKED_STREAM_REASONS.INVALID_YT_ID,
      };
    }

    return {
      ...baseMeta,
      url: null,
      externalUrl: null,
      ytId: rawYtId,
      mimeType: null,
      blockedReason: null,
    };
  }

  return {
    ...baseMeta,
    url: null,
    externalUrl: null,
    ytId: null,
    mimeType: null,
    blockedReason: BLOCKED_STREAM_REASONS.EMPTY_STREAM,
  };
}
