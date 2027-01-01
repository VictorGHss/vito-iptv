import { describe, expect, it, vi } from 'vitest';
import { createUnifiedPlayerAdapter } from './playerAdapter.js';

describe('playerAdapter — Correção R03 (Bug 1: play antes da montagem do <video>)', () => {
  it('enfileira stream quando play() é chamado antes de attachVideoElement() e inicia ao montar', async () => {
    const adapter = createUnifiedPlayerAdapter();
    await adapter.syncApprovedCatalog([
      { channelId: 'tv-camara', allowedOrigins: ['https://stream3.camara.gov.br'] },
    ]);

    const errors: unknown[] = [];
    adapter.onError((e) => errors.push(e));

    // Simula clique no canal ANTES do <video> estar montado no DOM
    await adapter.play({
      channelId: 'tv-camara',
      title: 'TV Câmara',
      streamUrl: 'https://stream3.camara.gov.br/tv1/manifest.m3u8',
      isLive: true,
    });

    // Não deve emitir erro prematuro de "Elemento de vídeo ainda não montado"
    expect(errors).toHaveLength(0);
    expect((await adapter.getState()).state).toBe('preparing');

    // Simula montagem posterior do <video> com suporte nativo HLS (Safari/TV)
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const fakeVideo = {
      muted: false,
      volume: 1,
      currentTime: 0,
      src: '',
      pause: vi.fn(),
      load: vi.fn(),
      removeAttribute: vi.fn(),
      play: playSpy,
      canPlayType: (mime: string) => (mime === 'application/vnd.apple.mpegurl' ? 'maybe' : ''),
    } as unknown as HTMLVideoElement;

    adapter.attachVideoElement(fakeVideo);

    expect(fakeVideo.src).toBe('https://stream3.camara.gov.br/tv1/manifest.m3u8');
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(errors).toHaveLength(0);
  });
});
