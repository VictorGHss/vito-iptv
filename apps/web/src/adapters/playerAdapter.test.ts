import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import Hls from 'hls.js';
import type { PlayerError } from '../../../../packages/platform-ports/src/index.js';
import {
  classifyHlsError,
  createUnifiedPlayerAdapter,
  isDirectVideoStream,
  sanitizeRawReason,
  shouldPreferNativeHls,
} from './playerAdapter.js';

interface MockHlsInstance {
  listeners: Map<string, Array<(evt: string, data: unknown) => void>>;
  startLoad: ReturnType<typeof vi.fn>;
  recoverMediaError: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  attachMedia: ReturnType<typeof vi.fn>;
  loadSource: ReturnType<typeof vi.fn>;
  emit: (event: string, data: unknown) => void;
}

const hlsControl = vi.hoisted(() => ({
  supported: false,
  instances: [] as MockHlsInstance[],
}));

vi.mock('hls.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('hls.js')>();
  const ActualHls = actual.default;
  class MockHls {
    static ErrorTypes = ActualHls.ErrorTypes;
    static ErrorDetails = ActualHls.ErrorDetails;
    static Events = ActualHls.Events;
    static isSupported = () => hlsControl.supported;
    listeners = new Map<string, Array<(evt: string, data: unknown) => void>>();
    startLoad = vi.fn();
    recoverMediaError = vi.fn();
    destroy = vi.fn();
    attachMedia = vi.fn();
    loadSource = vi.fn();
    constructor() {
      hlsControl.instances.push(this);
    }
    on(event: string, handler: (evt: string, data: unknown) => void) {
      const list = this.listeners.get(event) ?? [];
      list.push(handler);
      this.listeners.set(event, list);
    }
    emit(event: string, data: unknown) {
      for (const fn of this.listeners.get(event) ?? []) {
        fn(event, data);
      }
    }
  }
  return { ...actual, default: MockHls };
});

function createFakeVideoElement(overrides: Partial<HTMLVideoElement> = {}) {
  const attrs = new Map<string, string>();
  const video = {
    muted: false,
    volume: 1,
    playsInline: false,
    currentTime: 0,
    duration: Number.NaN,
    src: '',
    error: null,
    onloadedmetadata: null,
    oncanplay: null,
    ontimeupdate: null,
    onplaying: null,
    onwaiting: null,
    onpause: null,
    onended: null,
    onerror: null,
    canPlayType: () => 'probably',
    setAttribute: (k: string, v: string) => {
      attrs.set(k, v);
    },
    getAttribute: (k: string) => attrs.get(k) ?? null,
    play: async () => {},
    pause: () => {},
    removeAttribute: (k: string) => {
      attrs.delete(k);
    },
    load: () => {},
    ...overrides,
  } as unknown as HTMLVideoElement;
  return video;
}

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  hlsControl.supported = false;
  hlsControl.instances = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('playerAdapter R04/R08/R09 — Player Unificado e Taxonomia de Erros', () => {
  it('enfileira play() chamado antes da montagem do <video>, aplica playsInline/webkit-playsinline e inicia ao anexar o elemento', async () => {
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
    expect(fakeVideo.playsInline).toBe(true);
    expect(fakeVideo.getAttribute('webkit-playsinline')).toBe('true');
    expect(fakeVideo.src).toBe('https://stream3.camara.gov.br/tv1/manifest.m3u8');
    expect(played).toBe(true);
  });

  it('expõe rejeição de autoplay (NotAllowedError) como AUTOPLAY_BLOCKED recuperável em estado paused', async () => {
    const adapter = createUnifiedPlayerAdapter();
    await adapter.syncApprovedCatalog([
      { channelId: 'tv-camara', allowedOrigins: ['https://stream3.camara.gov.br'] },
    ]);
    const errors: PlayerError[] = [];
    const states: string[] = [];
    adapter.onError((error) => errors.push(error));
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
    await flushMicrotasks();

    expect(states).toContain('paused');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('AUTOPLAY_BLOCKED');
    expect(errors[0]?.recoverable).toBe(true);
    expect(errors[0]?.message).toBe('Toque em Reproduzir para iniciar com áudio.');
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

    hlsControl.supported = true;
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
    expect(hlsControl.instances).toHaveLength(0);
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

    video.onloadedmetadata?.(new Event('loadedmetadata'));
    expect(video.currentTime).toBe(45);
    expect(snapshots[snapshots.length - 1]).toEqual({ positionMs: 45_000, durationMs: 180_000 });

    await adapter.seek?.(90_000);
    expect(video.currentTime).toBe(90);
    expect(snapshots[snapshots.length - 1]).toEqual({ positionMs: 90_000, durationMs: 180_000 });

    await adapter.seek?.(500_000);
    expect(video.currentTime).toBe(180);

    await adapter.seek?.(-10_000);
    expect(video.currentTime).toBe(0);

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

  it('classifica HTTP 401, 403 genérico (ACCESS_DENIED), 403 geo, 403 WWW-Authenticate, 403 auth keywords e 451 corretamente', () => {
    const err401 = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 401, text: 'Unauthorized', url: 'https://cdn.example/a.m3u8?token=secret123' },
      },
      'ch-401',
    );
    expect(err401.code).toBe('AUTH_REQUIRED');
    expect(err401.httpStatus).toBe(401);
    expect(err401.message).toBe('Autenticação exigida pelo servidor (HTTP 401).');
    expect(err401.recoverable).toBe(false);

    const err403Generic = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 403, text: 'Forbidden', url: '' },
      },
      'ch-403',
    );
    expect(err403Generic.code).toBe('ACCESS_DENIED');
    expect(err403Generic.message).toBe(
      'Acesso recusado pelo servidor de origem (HTTP 403). Isso não comprova exigência de assinatura.',
    );
    expect(err403Generic.httpStatus).toBe(403);
    expect(err403Generic.recoverable).toBe(false);

    const err403Waf = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 403, text: 'Hotlink protection / invalid referer', url: '' },
      },
      'ch-waf',
    );
    expect(err403Waf.code).toBe('ACCESS_DENIED');

    const err403Geo = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 403, text: 'This stream is not available in your territory', url: '' },
      },
      'ch-geo',
    );
    expect(err403Geo.code).toBe('GEO_BLOCKED');
    expect(err403Geo.message).toBe('Transmissão com restrição regional no servidor de origem.');

    const err403GeoHeader = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 403, text: 'Forbidden', url: '' },
        networkDetails: {
          headers: { 'X-Deny-Reason': 'geoblocked-country-BR' },
        } as unknown as XMLHttpRequest,
      },
      'ch-geo-h',
    );
    expect(err403GeoHeader.code).toBe('GEO_BLOCKED');

    const err403WwwAuth = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 403, text: 'Forbidden', url: '' },
        networkDetails: {
          getResponseHeader: (name: string) =>
            name.toLowerCase() === 'www-authenticate' ? 'Bearer realm="vito"' : null,
        } as unknown as XMLHttpRequest,
      },
      'ch-www-auth',
    );
    expect(err403WwwAuth.code).toBe('AUTH_REQUIRED');

    const err403Keyword = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 403, text: 'Subscription paywall active - please sign in', url: '' },
      },
      'ch-sub',
    );
    expect(err403Keyword.code).toBe('AUTH_REQUIRED');

    const err451 = classifyHlsError(
      {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        response: { code: 451, text: 'Unavailable For Legal Reasons', url: '' },
      },
      'ch-451',
    );
    expect(err451.code).toBe('GEO_BLOCKED');
    expect(err451.httpStatus).toBe(451);
  });

  it('classifica 404/410/5xx, timeout, FORMAT_UNSUPPORTED vs CODEC_UNSUPPORTED, PLAYBACK_ABORTED e DRM_PROTECTED', () => {
    for (const status of [404, 410, 500, 503]) {
      const err = classifyHlsError(
        {
          type: Hls.ErrorTypes.NETWORK_ERROR,
          details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
          response: { code: status, text: 'err', url: '' },
        },
        'ch-1',
      );
      expect(err.code).toBe('SOURCE_UNAVAILABLE');
      expect(err.recoverable).toBe(true);
    }

    expect(
      classifyHlsError(
        {
          type: Hls.ErrorTypes.NETWORK_ERROR,
          details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
          response: { code: 0, text: '', url: '' },
        },
        'ch-1',
      ).code,
    ).toBe('NETWORK_ERROR');

    const timeoutErr = classifyHlsError(
      { type: Hls.ErrorTypes.NETWORK_ERROR, details: Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT },
      'ch-1',
    );
    expect(timeoutErr.code).toBe('NETWORK_TIMEOUT');
    expect(timeoutErr.recoverable).toBe(true);

    expect(
      classifyHlsError(
        {
          type: Hls.ErrorTypes.MEDIA_ERROR,
          details: Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR,
        },
        'ch-1',
      ).code,
    ).toBe('FORMAT_UNSUPPORTED');

    expect(
      classifyHlsError(
        {
          type: Hls.ErrorTypes.NETWORK_ERROR,
          details: Hls.ErrorDetails.MANIFEST_PARSING_ERROR,
        },
        'ch-1',
      ).code,
    ).toBe('FORMAT_UNSUPPORTED');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.MEDIA_ERROR, details: Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR },
        'ch-1',
      ).code,
    ).toBe('CODEC_UNSUPPORTED');

    expect(
      classifyHlsError(
        {
          type: Hls.ErrorTypes.NETWORK_ERROR,
          details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
          error: new DOMException('The operation was aborted.', 'AbortError'),
        },
        'ch-1',
      ).code,
    ).toBe('PLAYBACK_ABORTED');

    expect(
      classifyHlsError(
        { type: Hls.ErrorTypes.KEY_SYSTEM_ERROR, details: Hls.ErrorDetails.KEY_SYSTEM_NO_ACCESS },
        'ch-1',
      ).code,
    ).toBe('DRM_PROTECTED');
  });

  it('distingue MEDIA_ERR_SRC_NOT_SUPPORTED (4 -> FORMAT_UNSUPPORTED) de MEDIA_ERR_DECODE (3 -> CODEC_UNSUPPORTED)', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const errors: PlayerError[] = [];
    adapter.onError((e) => errors.push(e));

    const video = createFakeVideoElement({
      error: { code: 4, message: 'src not supported' } as MediaError,
    });
    adapter.attachVideoElement(video);
    await adapter.play({
      channelId: 'vod-fmt',
      title: 'Format Err',
      streamUrl: 'https://cdn.autorizado.example/v.mp4',
      isLive: false,
      sourceType: 'addon_stream',
    });
    video.onerror?.(new Event('error'));
    expect(errors[0]?.code).toBe('FORMAT_UNSUPPORTED');

    const decodeVideo = createFakeVideoElement({
      error: { code: 3, message: 'decode failed' } as MediaError,
    });
    adapter.attachVideoElement(decodeVideo);
    await adapter.play({
      channelId: 'vod-dec',
      title: 'Decode Err',
      streamUrl: 'https://cdn.autorizado.example/v2.mp4',
      isLive: false,
      sourceType: 'addon_stream',
    });
    decodeVideo.onerror?.(new Event('error'));
    expect(errors[1]?.code).toBe('CODEC_UNSUPPORTED');
  });

  it('sanitiza query strings e tokens em rawReason', () => {
    const clean = sanitizeRawReason(
      'Failed https://cdn.example/live/index.m3u8?token=SECRET_XYZ&exp=123#frag authorization: Bearer abc123',
    );
    expect(clean).not.toContain('SECRET_XYZ');
    expect(clean).not.toContain('#frag');
    expect(clean).not.toContain('abc123');
    expect(clean).toContain('https://cdn.example/live/index.m3u8');
  });

  it('suprime AbortError na troca de canal/stop/unmount e nunca chama load() antes de atribuir src na troca', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const errors: PlayerError[] = [];
    adapter.onError((e) => errors.push(e));

    const loadSpy = vi.fn();
    const removeAttributeSpy = vi.fn();
    const firstPlayDeferred: { reject: ((err: unknown) => void) | null } = { reject: null };
    let playCount = 0;

    const video = createFakeVideoElement({
      load: loadSpy,
      removeAttribute: removeAttributeSpy,
      play: () => {
        playCount += 1;
        if (playCount === 1) {
          return new Promise<void>((_resolve, reject) => {
            firstPlayDeferred.reject = reject;
          });
        }
        return Promise.resolve();
      },
    });

    adapter.attachVideoElement(video);
    await adapter.play({
      channelId: 'ch-1',
      title: 'Canal 1',
      streamUrl: 'https://cdn.autorizado.example/ch1.mp4',
      isLive: true,
      sourceType: 'user_playlist',
    });

    // Troca rápida para Canal 2 antes da Promise do Canal 1 rejeitar com AbortError
    await adapter.play({
      channelId: 'ch-2',
      title: 'Canal 2',
      streamUrl: 'https://cdn.autorizado.example/ch2.mp4',
      isLive: true,
      sourceType: 'user_playlist',
    });

    expect(loadSpy).not.toHaveBeenCalled();
    expect(removeAttributeSpy).not.toHaveBeenCalled();

    firstPlayDeferred.reject?.(new DOMException('The play() request was interrupted.', 'AbortError'));
    await flushMicrotasks();
    expect(errors).toHaveLength(0);

    // stop() explícito incrementa geração, limpa handlers (inclusive oncanplay) e chama removeAttribute + load
    video.oncanplay = () => {};
    await adapter.stop();
    expect(video.oncanplay).toBeNull();
    expect(removeAttributeSpy).toHaveBeenCalledWith('src');
    expect(loadSpy).toHaveBeenCalledTimes(1);
  });

  it('resume() emite AUTOPLAY_BLOCKED em NotAllowedError e suprime AbortError obsoleto após stop()', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const errors: PlayerError[] = [];
    const states: string[] = [];
    adapter.onError((e) => errors.push(e));
    adapter.onStateChange((s) => states.push(s.state));

    let mode: 'ok' | 'blocked' | 'deferred_abort' = 'ok';
    const deferred: { reject: ((err: unknown) => void) | null } = { reject: null };
    const video = createFakeVideoElement({
      play: () => {
        if (mode === 'blocked') {
          return Promise.reject(new DOMException('user gesture required', 'NotAllowedError'));
        }
        if (mode === 'deferred_abort') {
          return new Promise<void>((_resolve, reject) => {
            deferred.reject = reject;
          });
        }
        return Promise.resolve();
      },
    });

    adapter.attachVideoElement(video);
    await adapter.play({
      channelId: 'ch-resume',
      title: 'Canal Resume',
      streamUrl: 'https://cdn.autorizado.example/resume.mp4',
      isLive: true,
      sourceType: 'user_playlist',
    });

    mode = 'blocked';
    await adapter.resume();
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('AUTOPLAY_BLOCKED');
    expect(states[states.length - 1]).toBe('paused');

    mode = 'deferred_abort';
    const pendingResume = adapter.resume();
    await adapter.stop();
    deferred.reject?.(new DOMException('interrupted by stop', 'AbortError'));
    await pendingResume;
    expect(errors).toHaveLength(1);
  });

  it.each(['startup', 'resume'] as const)(
    'ignora AbortError de %s após trocar de sessão no mesmo vídeo',
    async (phase) => {
      const adapter = createUnifiedPlayerAdapter();
      const errors = vi.fn();
      adapter.onError(errors);
      let rejectOldPlay!: (error: DOMException) => void;
      const oldPlay = new Promise<void>((_, reject) => {
        rejectOldPlay = reject;
      });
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
        await adapter.play({
          ...stream,
          channelId: 'fixture-b',
          streamUrl: 'https://vito-r09.example/b.mp4',
        });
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

  it('tenta 1 retry limpo em AbortError enquanto ainda ativo antes de emitir PLAYBACK_ABORTED', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const errors: PlayerError[] = [];
    adapter.onError((e) => errors.push(e));

    let attempts = 0;
    const video = createFakeVideoElement({
      play: () => {
        attempts += 1;
        return Promise.reject(new DOMException('aborted by media engine', 'AbortError'));
      },
    });

    adapter.attachVideoElement(video);
    await adapter.play({
      channelId: 'ch-abort',
      title: 'Canal Abort',
      streamUrl: 'https://cdn.autorizado.example/abort.mp4',
      isLive: true,
      sourceType: 'user_playlist',
    });
    await flushMicrotasks();

    expect(attempts).toBe(2);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('PLAYBACK_ABORTED');
    expect(errors[0]?.recoverable).toBe(true);
    expect(errors[0]?.message).toBe('Reprodução cancelada ou interrompida antes de iniciar.');
  });

  it('seleciona HLS nativo corretamente em iPhone Safari, iPad, iPadOS desktop mode e Safari macOS, mantendo HLS.js em Chrome/Firefox/Android', async () => {
    const nativeVideo = createFakeVideoElement({ canPlayType: () => 'maybe' });
    const noNativeVideo = createFakeVideoElement({ canPlayType: () => '' });

    const iphoneSafari =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    const ipadSafari =
      'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';
    const ipadDesktopMode =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    const macSafari =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    const iosChrome =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1';
    const desktopChrome =
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const desktopFirefox =
      'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0';
    const androidWebView =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';

    expect(shouldPreferNativeHls(nativeVideo, iphoneSafari, 5, 'Apple Computer, Inc.')).toBe(true);
    expect(shouldPreferNativeHls(nativeVideo, iphoneSafari, 5, 'Google Inc.')).toBe(false);
    expect(shouldPreferNativeHls(nativeVideo, ipadSafari, 5)).toBe(true);
    expect(shouldPreferNativeHls(nativeVideo, ipadDesktopMode, 5)).toBe(true);
    expect(shouldPreferNativeHls(nativeVideo, macSafari, 0)).toBe(true);
    expect(shouldPreferNativeHls(noNativeVideo, iphoneSafari, 5)).toBe(false);
    expect(shouldPreferNativeHls(nativeVideo, iosChrome, 5)).toBe(false);
    expect(shouldPreferNativeHls(nativeVideo, desktopChrome, 0)).toBe(false);
    expect(shouldPreferNativeHls(nativeVideo, desktopFirefox, 0)).toBe(false);
    expect(shouldPreferNativeHls(nativeVideo, androidWebView, 5)).toBe(false);

    // Mesmo quando Hls.isSupported() === true, iPhone Safari prefere HLS nativo e chama play() sincronamente
    hlsControl.supported = true;
    vi.stubGlobal('navigator', { userAgent: iphoneSafari, maxTouchPoints: 5, vendor: 'Apple Computer, Inc.' });
    let playedSync = false;
    const iosVideo = createFakeVideoElement({
      canPlayType: () => 'probably',
      play: () => {
        playedSync = true;
        return Promise.resolve();
      },
    });
    const adapter = createUnifiedPlayerAdapter();
    adapter.attachVideoElement(iosVideo);
    await adapter.play({
      channelId: 'ios-hls',
      title: 'HLS iPhone',
      streamUrl: 'https://cdn.autorizado.example/live/master.m3u8',
      isLive: true,
      sourceType: 'user_playlist',
    });

    expect(hlsControl.instances).toHaveLength(0);
    expect(iosVideo.src).toBe('https://cdn.autorizado.example/live/master.m3u8');
    expect(playedSync).toBe(true);
  });

  it('executa recuperação limitada no HLS.js: 1 startLoad() para NETWORK_ERROR transitório, 0 para 401/403/404/410/451 e 1 recoverMediaError() para MEDIA_ERROR', async () => {
    hlsControl.supported = true;
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      maxTouchPoints: 0,
    });

    const adapter = createUnifiedPlayerAdapter();
    const errors: PlayerError[] = [];
    adapter.onError((e) => errors.push(e));
    const video = createFakeVideoElement();
    adapter.attachVideoElement(video);

    // 1) Transient network error -> 1 retry via startLoad(), 2nd failure emits error
    await adapter.play({
      channelId: 'hls-net',
      title: 'HLS Net',
      streamUrl: 'https://cdn.autorizado.example/live/net.m3u8',
      isLive: true,
      sourceType: 'user_playlist',
    });
    const hlsNet = hlsControl.instances[0]!;
    hlsNet.emit(Hls.Events.ERROR, {
      type: Hls.ErrorTypes.NETWORK_ERROR,
      details: Hls.ErrorDetails.FRAG_LOAD_ERROR,
      fatal: true,
      response: { code: 503, text: 'Service Unavailable', url: '' },
    });
    expect(hlsNet.startLoad).toHaveBeenCalledTimes(1);
    expect(errors).toHaveLength(0);

    hlsNet.emit(Hls.Events.ERROR, {
      type: Hls.ErrorTypes.NETWORK_ERROR,
      details: Hls.ErrorDetails.FRAG_LOAD_ERROR,
      fatal: true,
      response: { code: 503, text: 'Service Unavailable', url: '' },
    });
    expect(hlsNet.startLoad).toHaveBeenCalledTimes(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('SOURCE_UNAVAILABLE');

    // 2) HTTP 403 / 401 / 404 / 410 / 451 -> ZERO retries
    for (const status of [401, 403, 404, 410, 451]) {
      const prevErrLen = errors.length;
      await adapter.play({
        channelId: `hls-${status}`,
        title: `HLS ${status}`,
        streamUrl: `https://cdn.autorizado.example/live/${status}.m3u8`,
        isLive: true,
        sourceType: 'user_playlist',
      });
      const inst = hlsControl.instances[hlsControl.instances.length - 1]!;
      inst.emit(Hls.Events.ERROR, {
        type: Hls.ErrorTypes.NETWORK_ERROR,
        details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
        fatal: true,
        response: { code: status, text: 'denied', url: '' },
      });
      expect(inst.startLoad).not.toHaveBeenCalled();
      expect(errors).toHaveLength(prevErrLen + 1);
    }

    // 3) MEDIA_ERROR -> 1 retry via recoverMediaError(), 2nd failure emits CODEC_UNSUPPORTED
    const beforeMedia = errors.length;
    await adapter.play({
      channelId: 'hls-media',
      title: 'HLS Media',
      streamUrl: 'https://cdn.autorizado.example/live/media.m3u8',
      isLive: true,
      sourceType: 'user_playlist',
    });
    const hlsMedia = hlsControl.instances[hlsControl.instances.length - 1]!;
    hlsMedia.emit(Hls.Events.ERROR, {
      type: Hls.ErrorTypes.MEDIA_ERROR,
      details: Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR,
      fatal: true,
    });
    expect(hlsMedia.recoverMediaError).toHaveBeenCalledTimes(1);
    expect(errors).toHaveLength(beforeMedia);

    hlsMedia.emit(Hls.Events.ERROR, {
      type: Hls.ErrorTypes.MEDIA_ERROR,
      details: Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR,
      fatal: true,
    });
    expect(hlsMedia.recoverMediaError).toHaveBeenCalledTimes(1);
    expect(errors).toHaveLength(beforeMedia + 1);
    expect(errors[errors.length - 1]?.code).toBe('CODEC_UNSUPPORTED');

    // 4) MANIFEST_INCOMPATIBLE_CODECS_ERROR -> 0 retries, FORMAT_UNSUPPORTED
    const beforeFmt = errors.length;
    await adapter.play({
      channelId: 'hls-fmt',
      title: 'HLS Format',
      streamUrl: 'https://cdn.autorizado.example/live/fmt.m3u8',
      isLive: true,
      sourceType: 'user_playlist',
    });
    const hlsFmt = hlsControl.instances[hlsControl.instances.length - 1]!;
    hlsFmt.emit(Hls.Events.ERROR, {
      type: Hls.ErrorTypes.MEDIA_ERROR,
      details: Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR,
      fatal: true,
    });
    expect(hlsFmt.recoverMediaError).not.toHaveBeenCalled();
    expect(errors).toHaveLength(beforeFmt + 1);
    expect(errors[errors.length - 1]?.code).toBe('FORMAT_UNSUPPORTED');
  });

  it('classifica NotSupportedError em video.play() como FORMAT_UNSUPPORTED com estado error', async () => {
    const adapter = createUnifiedPlayerAdapter();
    const errors: PlayerError[] = [];
    const states: string[] = [];
    adapter.onError((e) => errors.push(e));
    adapter.onStateChange((s) => states.push(s.state));

    const video = createFakeVideoElement({
      play: () =>
        Promise.reject(
          new DOMException('Failed to load because no supported source was found.', 'NotSupportedError'),
        ),
    });

    adapter.attachVideoElement(video);
    await adapter.play({
      channelId: 'ch-not-supported',
      title: 'Canal Não Suportado',
      streamUrl: 'https://cdn.autorizado.example/video.mp4',
      isLive: false,
      sourceType: 'user_playlist',
    });
    await flushMicrotasks();

    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('FORMAT_UNSUPPORTED');
    expect(errors[0]?.recoverable).toBe(false);
    expect(states[states.length - 1]).toBe('error');
  });
});
