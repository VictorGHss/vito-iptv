import { describe, expect, it } from 'vitest';
import curated from '../../../data/catalog.metadata.json';
import playback from '../../../data/playback.approved.json';
import extended from '../../../apps/web/public/data/catalog.metadata.extended.json';

describe('expanded metadata catalog (R06)', () => {
  it('keeps broad metadata separate from the curated playback allowlist with zero duplicates', () => {
    const ids = [...curated.channels, ...extended.channels].map((channel) => channel.channelId);
    expect(curated.channels).toHaveLength(80);
    expect(extended.channels).toHaveLength(9771);
    expect(new Set(ids).size).toBe(ids.length);
    expect(
      extended.channels.every(
        (channel) => channel.accessStatus === 'official_link' && !('streamUrl' in channel),
      ),
    ).toBe(true);
    expect(extended.channels.some((channel) => channel.category === 'Esportes')).toBe(true);
    expect(extended.channels.some((channel) => channel.category === 'Filmes')).toBe(true);
    expect(extended.channels.some((channel) => channel.category === 'Documentários')).toBe(true);

    expect(playback.approved).toHaveLength(49);
    expect(playback.approved.filter((p) => p.mode === 'direct-hls')).toHaveLength(48);
    expect(playback.approved.filter((p) => p.mode === 'official-embed')).toHaveLength(1);
    expect(playback.approved.every((p) => p.validatedUrl.startsWith('https://'))).toBe(true);
  });
});
