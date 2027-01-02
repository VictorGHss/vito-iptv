export const HOST_FAILURE_THRESHOLD = 3;

const failedImageUrls = new Set<string>();
const failedImageHostCounts = new Map<string, number>();

function normalizeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractImageHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/**
 * Returns true if the image URL is empty, previously failed to load, or belongs
 * to a host that reached the failure circuit-breaker threshold.
 */
export function isImageBlocked(url: string | null | undefined): boolean {
  const normalized = normalizeImageUrl(url);
  if (!normalized) return true;
  if (failedImageUrls.has(normalized)) return true;
  const host = extractImageHost(normalized);
  if (!host) return false;
  return (failedImageHostCounts.get(host) ?? 0) >= HOST_FAILURE_THRESHOLD;
}

/**
 * Records a failed image URL and increments its host failure count once per
 * unique URL so virtualized remounts do not trigger repeated 403/network storms.
 */
export function recordImageFailure(url: string | null | undefined): void {
  const normalized = normalizeImageUrl(url);
  if (!normalized) return;
  if (failedImageUrls.has(normalized)) return;
  failedImageUrls.add(normalized);
  const host = extractImageHost(normalized);
  if (!host) return;
  const nextCount = (failedImageHostCounts.get(host) ?? 0) + 1;
  failedImageHostCounts.set(host, nextCount);
}

/**
 * Clears all cached image and host failures (intended for unit tests).
 */
export function resetImageFailureCacheForTest(): void {
  failedImageUrls.clear();
  failedImageHostCounts.clear();
}
