import { describe, expect, it } from 'vitest';
import curated from '../../../data/catalog.metadata.json';
import extended from '../../../apps/web/public/data/catalog.metadata.extended.json';

describe('expanded metadata catalog', () => {
  it('keeps broad metadata separate from the curated playback allowlist', () => {
    const ids = [...curated.channels, ...extended.channels].map((channel) => channel.channelId);
    expect(curated.channels).toHaveLength(55);
    expect(extended.channels).toHaveLength(9786);
    expect(new Set(ids).size).toBe(ids.length);
    expect(extended.channels.every((channel) => channel.accessStatus === 'official_link' && !('streamUrl' in channel))).toBe(true);
    expect(extended.channels.some((channel) => channel.category === 'Esportes')).toBe(true);
    expect(extended.channels.some((channel) => channel.category === 'Filmes')).toBe(true);
    expect(extended.channels.some((channel) => channel.category === 'Documentários')).toBe(true);
  });
});
