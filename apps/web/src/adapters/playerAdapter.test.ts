import { describe, expect, it, vi } from 'vitest';
import Hls from 'hls.js';
import {
  classifyHlsError,
  createUnifiedPlayerAdapter,
  isDirectVideoStream,
} from './playerAdapter.js';

function createFakeVideoElement(overrides: Partial<HTMLVideoElement> = {}) {
  const video = {
    muted: false,
    volume: 1,
    currentTime: 0,
    duration: Number.NaN,
    src: '',
    onloadedmetadata: null,
    ontimeupdate: null,
    onplaying: null,
    onwaiting: null,
    onpause: null,
    onended: null,
    onerror: null,
    canPlayType: () => 'probably',
    play: async () => {},
    pause: () => {},
    removeAttribute: () => {},
    load: () => {},
    ...overrides,
  } as unknown as HTMLVideoElement;
  return video;
}

describe('playerAdapter R04/R08 — Player Unificado e Taxonomia de Erros', () => {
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
    const fakeVideo = createFakeVideoElement({
      play: async () => {
        played = true;
      },
    });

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

    const blockedVideo = createFakeVideoElement({
      play: () => Promise.reject(new DOMException('gesture required', 'NotAllowedError')),
    });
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

  it('detecta e reproduz MP4/WebM diretamente no <video> sem usar HLS.js', async () => {
    expect(isDirectVideoStream({ streamUrl: 'https://cdn.example/video.mp4' })).toBe(true);
    expect(isDirectVideoStream({ streamUrl: 'https://cdn.example/video.webm' })).toBe(true);
    expect(
      isDirectVideoStream({ streamUrl: 'https://cdn.example/stream', mimeType: 'video/mp4' }),
    ).toBe(true);
    expect(
      isDirectVideoStream({
        streamUrl: 'https://cdn.example/file.mp4',
        mimeType: 'application/x-mpegURL',
      }),
    ).toBe(false);

    const adapter = createUnifiedPlayerAdapter();
    let played = false;
    const video = createFakeVideoElement({
      canPlayType: () => '',
      play: async () => {
        played = true;
      },
    });
    adapter.attachVideoElement(video);

    await adapter.play({
      channelId: 'addon-vod-1',
      title: 'Filme MP4 Demo',
      streamUrl: 'https://cdn.autorizado.example/movies/demo.mp4',
      isLive: false,
      sourceType: 'addon_stream',
      mimeType: 'video/mp4',
    });

    expect(video.src).toBe('https://cdn.autorizado.example/movies/demo.mp4');
    expect(played).toBe(true);
  });

  it('aplica startPositionMs em loadedmetadata apenas para VOD e suporta seek()', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const snapshots: Array<{ positionMs: number; durationMs: number | null }> = [];
    adapter.onStateChange((s) =>
      snapshots.push({ positionMs: s.positionMs, durationMs: s.durationMs }),
    );

    const video = createFakeVideoElement({ duration: 180 });
    adapter.attachVideoElement(video);

    await adapter.play({
      channelId: 'addon-ep-1',
      title: 'Episódio 1',
      streamUrl: 'https://cdn.autorizado.example/series/ep1.mp4',
      isLive: false,
      sourceType: 'addon_stream',
      startPositionMs: 45_000,
    });

    // Dispara loadedmetadata e verifica retomada
    video.onloadedmetadata?.(new Event('loadedmetadata'));
    expect(video.currentTime).toBe(45);
    expect(snapshots[snapshots.length - 1]).toEqual({ positionMs: 45_000, durationMs: 180_000 });

    // seek() respeita limites [0, duration]
    await adapter.seek?.(90_000);
    expect(video.currentTime).toBe(90);
    expect(snapshots[snapshots.length - 1]).toEqual({ positionMs: 90_000, durationMs: 180_000 });

    await adapter.seek?.(500_000);
    expect(video.currentTime).toBe(180);

    await adapter.seek?.(-10_000);
    expect(video.currentTime).toBe(0);

    // Live stream não aplica startPositionMs
    const liveVideo = createFakeVideoElement({ duration: 180 });
    adapter.attachVideoElement(liveVideo);
    await adapter.play({
      channelId: 'pl-live-1',
      title: 'Live',
      streamUrl: 'https://cdn.autorizado.example/live/ch.mp4',
      isLive: true,
      sourceType: 'user_playlist',
      startPositionMs: 30_000,
    });
    liveVideo.onloadedmetadata?.(new Event('loadedmetadata'));
    expect(liveVideo.currentTime).toBe(0);
  });

  it('emite progresso throttled em ontimeupdate (~2s)', async () => {
    vi.useFakeTimers();
    try {
      const adapter = createUnifiedPlayerAdapter();
      const progressEvents: number[] = [];
      adapter.onStateChange((s) => progressEvents.push(s.positionMs));

      const video = createFakeVideoElement({ duration: 120 });
      adapter.attachVideoElement(video);
      await adapter.play({
        channelId: 'addon-vod-2',
        title: 'VOD Progress',
        streamUrl: 'https://cdn.autorizado.example/vod/p.mp4',
        isLive: false,
        sourceType: 'addon_stream',
      });

      video.currentTime = 5;
      video.onplaying?.(new Event('playing'));
      const afterPlaying = progressEvents.length;

      vi.advanceTimersByTime(500);
      video.currentTime = 5.5;
      video.ontimeupdate?.(new Event('timeupdate'));
      expect(progressEvents.length).toBe(afterPlaying);

      vi.advanceTimersByTime(2000);
      video.currentTime = 7.5;
      video.ontimeupdate?.(new Event('timeupdate'));
      expect(progressEvents.length).toBe(afterPlaying + 1);
      expect(progressEvents[progressEvents.length - 1]).toBe(7500);
    } finally {
      vi.useRealTimers();
    }
  });

  it('aplica política HTTPS e anti-SSRF para addon_stream', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const errorCodes: string[] = [];
    adapter.onError((err) => errorCodes.push(err.code));

    await expect(
      adapter.play({
        channelId: 'addon-http',
        title: 'Insecure Addon',
        streamUrl: 'http://cdn.autorizado.example/video.mp4',
        isLive: false,
        sourceType: 'addon_stream',
      }),
    ).rejects.toThrow('CLEARTEXT_BLOCKED');

    await expect(
      adapter.play({
        channelId: 'addon-ssrf',
        title: 'Private Host Addon',
        streamUrl: 'https://192.168.1.10/video.mp4',
        isLive: false,
        sourceType: 'addon_stream',
      }),
    ).rejects.toThrow('PRIVATE_NETWORK_BLOCKED');

    await expect(
      adapter.play({
        channelId: 'addon-loopback',
        title: 'Loopback Addon',
        streamUrl: 'https://localhost:8443/video.mp4',
        isLive: false,
        sourceType: 'addon_stream',
      }),
    ).rejects.toThrow('PRIVATE_NETWORK_BLOCKED');

    await expect(
      adapter.play({
        channelId: 'addon-ok',
        title: 'Public HTTPS Addon',
        streamUrl: 'https://cdn.autorizado.example/vod/ok.mp4',
        isLive: false,
        sourceType: 'addon_stream',
      }),
    ).resolves.toBeUndefined();

    expect(errorCodes).toEqual([
      'CLEARTEXT_BLOCKED',
      'PRIVATE_NETWORK_BLOCKED',
      'PRIVATE_NETWORK_BLOCKED',
    ]);
  });

  it.each(['startup', 'resume'] as const)(
    'ignora AbortError de %s após trocar de sessão no mesmo vídeo',
    async (phase) => {
      const adapter = createUnifiedPlayerAdapter();
      const errors = vi.fn();
      adapter.onError(errors);
      let rejectOldPlay!: (error: DOMException) => void;
      const oldPlay = new Promise<void>((_, reject) => { rejectOldPlay = reject; });
      const play = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      if (phase === 'startup') play.mockReturnValueOnce(oldPlay);
      const video = createFakeVideoElement({ play });
      adapter.attachVideoElement(video);

      const stream = {
        channelId: 'fixture-a',
        title: 'Fixture',
        streamUrl: 'https://vito-r09.example/a.mp4',
        isLive: true,
        sourceType: 'user_playlist',
      } as const;

      try {
        await adapter.play(stream);
        if (phase === 'resume') play.mockReturnValueOnce(oldPlay);
        const resume = phase === 'resume' ? adapter.resume() : undefined;
        await adapter.play({ ...stream, channelId: 'fixture-b', streamUrl: 'https://vito-r09.example/b.mp4' });
        video.onplaying?.(new Event('playing'));
        rejectOldPlay(new DOMException('interrupted by load()', 'AbortError'));
        await resume;

        expect(errors).not.toHaveBeenCalled();
        expect(await adapter.getState()).toMatchObject({ state: 'playing', channelId: 'fixture-b' });
      } finally {
        await adapter.stop();
      }
    },
  );

  it('preserva HTTP 403 sem inferir autenticação a partir da recusa', () => {
    expect(classifyHlsError(
      { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR, response: { code: 403, text: 'Forbidden', url: '' } },
      'ch-1',
    )).toMatchObject({ code: 'SOURCE_UNAVAILABLE', httpStatus: 403, recoverable: false });
  });

  it('classifica erros HLS.js em códigos específicos (AUTH_REQUIRED, NETWORK_ERROR, CODEC_UNSUPPORTED, DRM_PROTECTED, SOURCE_UNAVAILABLE)', () => {
    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR, response: { code: 401, text: 'Unauthorized', url: '' } },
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
