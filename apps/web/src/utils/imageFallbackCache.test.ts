import { beforeEach, describe, expect, it } from 'vitest';
import {
  HOST_FAILURE_THRESHOLD,
  isImageBlocked,
  recordImageFailure,
  resetImageFailureCacheForTest,
} from './imageFallbackCache.js';

describe('imageFallbackCache', () => {
  beforeEach(() => {
    resetImageFailureCacheForTest();
  });

  it('blocks empty, null, and undefined URLs', () => {
    expect(isImageBlocked(null)).toBe(true);
    expect(isImageBlocked(undefined)).toBe(true);
    expect(isImageBlocked('')).toBe(true);
    expect(isImageBlocked('   ')).toBe(true);
  });

  it('blocks a specific failed URL without affecting healthy URLs on the same host', () => {
    const failedUrl = 'https://cdn.example.org/broken.png';
    const healthyUrl = 'https://cdn.example.org/ok.png';

    expect(isImageBlocked(failedUrl)).toBe(false);
    recordImageFailure(failedUrl);

    expect(isImageBlocked(failedUrl)).toBe(true);
    expect(isImageBlocked(healthyUrl)).toBe(false);
  });

  it('trips the host circuit breaker after HOST_FAILURE_THRESHOLD distinct failures', () => {
    const blockedHost = 'i.imgur.com';
    const healthyHost = 'logos.healthy.example';

    for (let i = 1; i < HOST_FAILURE_THRESHOLD; i += 1) {
      recordImageFailure(`https://${blockedHost}/logo-${i}.png`);
      expect(isImageBlocked(`https://${blockedHost}/logo-new.png`)).toBe(false);
    }

    // Repeating an already-recorded URL should not inflate the host count.
    recordImageFailure(`https://${blockedHost}/logo-1.png`);
    expect(isImageBlocked(`https://${blockedHost}/logo-new.png`)).toBe(false);

    recordImageFailure(`https://${blockedHost}/logo-${HOST_FAILURE_THRESHOLD}.png`);
    expect(isImageBlocked(`https://${blockedHost}/logo-new.png`)).toBe(true);
    expect(isImageBlocked(`https://${blockedHost.toUpperCase()}/another.png`)).toBe(true);

    // Healthy hosts remain unaffected.
    expect(isImageBlocked(`https://${healthyHost}/logo.png`)).toBe(false);
  });

  it('clears failed URLs and host counters on reset', () => {
    for (let i = 1; i <= HOST_FAILURE_THRESHOLD; i += 1) {
      recordImageFailure(`https://a.jsrdn.com/img-${i}.png`);
    }
    expect(isImageBlocked('https://a.jsrdn.com/img-99.png')).toBe(true);

    resetImageFailureCacheForTest();

    expect(isImageBlocked('https://a.jsrdn.com/img-1.png')).toBe(false);
    expect(isImageBlocked('https://a.jsrdn.com/img-99.png')).toBe(false);
  });
});
