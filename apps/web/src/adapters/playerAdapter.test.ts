import { describe, expect, it } from 'vitest';
import Hls from 'hls.js';
import { classifyHlsError, createUnifiedPlayerAdapter } from './playerAdapter.js';

describe('playerAdapter R04 — Player Unificado e Taxonomia de Erros', () => {
  it('enfileira play() chamado antes da montagem do <video> e inicia ao anexar o elemento (Bug 1)', async () => {
    const adapter = createUnifiedPlayerAdapter();
    await adapter.syncApprovedCatalog([
      { channelId: 'tv-camara', allowedOrigins: ['https://stream3.camara.gov.br'] },
    ]);

    const states: string[] = [];
    adapter.onStateChange((s) => states.push(s.state));

    await adapter.play({
      channelId: 'tv-camara',
      title: 'TV Câmara',
      streamUrl: 'https://stream3.camara.gov.br/tv1/manifest.m3u8',
      isLive: true,
      sourceType: 'builtin_catalog',
    });

    expect(states).toContain('preparing');

    let played = false;
    const fakeVideo = {
      muted: false,
      volume: 1,
      currentTime: 0,
      src: '',
      canPlayType: () => 'probably',
      play: async () => {
        played = true;
      },
      pause: () => {},
      removeAttribute: () => {},
      load: () => {},
    } as unknown as HTMLVideoElement;

    adapter.attachVideoElement(fakeVideo);
    expect(fakeVideo.src).toBe('https://stream3.camara.gov.br/tv1/manifest.m3u8');
    expect(played).toBe(true);
  });

  it('expõe rejeição de autoplay como estado pausado recuperável', async () => {
    const adapter = createUnifiedPlayerAdapter();
    await adapter.syncApprovedCatalog([
      { channelId: 'tv-camara', allowedOrigins: ['https://stream3.camara.gov.br'] },
    ]);
    const errors: string[] = [];
    const states: string[] = [];
    adapter.onError((error) => errors.push(error.message));
    adapter.onStateChange((state) => states.push(state.state));

    const blockedVideo = {
      muted: false,
      volume: 1,
      currentTime: 0,
      src: '',
      canPlayType: () => 'probably',
      play: () => Promise.reject(new DOMException('gesture required', 'NotAllowedError')),
      pause: () => {},
      removeAttribute: () => {},
      load: () => {},
    } as unknown as HTMLVideoElement;
    adapter.attachVideoElement(blockedVideo);
    await adapter.play({
      channelId: 'tv-camara',
      title: 'TV Câmara',
      streamUrl: 'https://stream3.camara.gov.br/tv1/manifest.m3u8',
      isLive: true,
      sourceType: 'builtin_catalog',
    });
    await Promise.resolve();

    expect(states).toContain('paused');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('bloqueou');
  });

  it('permite reprodução de playlist particular HTTPS pública sem exigir allowlist do catálogo integrado', async () => {
    const adapter = createUnifiedPlayerAdapter();
    adapter.setLowMemoryProfile(true);

    await expect(
      adapter.play({
        channelId: 'pl-user-1',
        title: 'Canal Particular HTTPS',
        streamUrl: 'https://cdn.provedor-autorizado.example/live/index.m3u8',
        isLive: true,
        sourceType: 'user_playlist',
      }),
    ).resolves.toBeUndefined();
  });

  it('classifica erros HLS.js em códigos específicos (AUTH_REQUIRED, NETWORK_ERROR, CODEC_UNSUPPORTED, DRM_PROTECTED, SOURCE_UNAVAILABLE)', () => {
    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR, response: { code: 403, text: 'Forbidden', url: '' } },
        'ch-1',
      ).code,
    ).toBe('AUTH_REQUIRED');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR, response: { code: 404, text: 'Not Found', url: '' } },
        'ch-1',
      ).code,
    ).toBe('SOURCE_UNAVAILABLE');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR, response: { code: 0, text: '', url: '' } },
        'ch-1',
      ).code,
    ).toBe('NETWORK_ERROR');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT },
        'ch-1',
      ).code,
    ).toBe('NETWORK_TIMEOUT');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.MEDIA_ERROR, details: Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR },
        'ch-1',
      ).code,
    ).toBe('CODEC_UNSUPPORTED');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.KEY_SYSTEM_ERROR, details: Hls.ErrorDetails.KEY_SYSTEM_NO_ACCESS },
        'ch-1',
      ).code,
    ).toBe('DRM_PROTECTED');
  });
});
