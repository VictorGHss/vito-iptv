import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  channelToPlaybackSource,
  type MediaItem,
  type PlaybackSource,
  type SeriesEpisode,
  type WatchHistory,
} from '../../../../packages/core/src/index.js';
import type {
  InstalledAddonRecord,
  SubtitleTrackRef,
} from '../../../../packages/platform-ports/src/index.js';
import {
  AUTHORIZED_VOD_PROVIDER_ID,
  getAddonAdapterBundle,
  type SafeResolvedSources,
} from '../adapters/addonAdapter.js';
import { isImageBlocked, recordImageFailure } from '../utils/imageFallbackCache.js';
import { buildTitleInitials, formatDurationMs, getKindLabel } from '../utils/streaming.js';

interface MediaDetailModalProps {
  readonly item: MediaItem;
  readonly installedAddons: readonly InstalledAddonRecord[];
  readonly watchHistory: WatchHistory;
  readonly isFavorite: boolean;
  readonly onClose: () => void;
  readonly onToggleFavorite: (favKey: string) => void;
  readonly onPlaySource: (params: {
    readonly item: MediaItem;
    readonly source: PlaybackSource;
    readonly episode?: SeriesEpisode | null;
    readonly startPositionMs?: number;
  }) => void;
}

function formatLanguageLabel(code: string): string {
  const lower = code.trim().toLowerCase();
  if (lower === 'pt-br' || lower === 'por' || lower === 'pt') return 'Português (BR)';
  if (lower === 'en' || lower === 'eng') return 'Inglês';
  if (lower === 'es' || lower === 'spa') return 'Espanhol';
  if (lower === 'fr' || lower === 'fre' || lower === 'fra') return 'Francês';
  if (lower === 'it' || lower === 'ita') return 'Italiano';
  if (lower === 'ja' || lower === 'jpn') return 'Japonês';
  if (lower === 'silent' || lower === 'zxx') return 'Sem diálogo';
  return code.toUpperCase();
}

function enrichPlaybackSource(
  source: PlaybackSource,
  item: MediaItem,
  fallbackSubtitles: readonly SubtitleTrackRef[],
  fallbackAudioLanguages: readonly string[],
): PlaybackSource {
  const subtitles =
    source.subtitles && source.subtitles.length > 0
      ? source.subtitles
      : fallbackSubtitles.length > 0
        ? fallbackSubtitles
        : undefined;
  const audioLanguages =
    source.audioLanguages && source.audioLanguages.length > 0
      ? source.audioLanguages
      : fallbackAudioLanguages.length > 0
        ? fallbackAudioLanguages
        : undefined;
  return {
    ...source,
    ...(subtitles ? { subtitles } : {}),
    ...(audioLanguages ? { audioLanguages } : {}),
    ...(source.license ?? item.license ? { license: source.license ?? item.license } : {}),
    ...(source.authorizationNote ?? item.authorizationNote
      ? { authorizationNote: source.authorizationNote ?? item.authorizationNote }
      : {}),
  };
}

function computeProgressPercent(positionMs: number, durationMs: number | null, completed: boolean): number {
  if (completed) return 100;
  if (!durationMs || durationMs <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((positionMs / durationMs) * 100)));
}

function getSourceFormatLabel(src: PlaybackSource): string {
  if (src.kind === 'direct-hls') return 'HLS HTTPS';
  if (src.kind === 'direct-mp4') {
    return src.mimeType === 'video/webm' ? 'WebM HTTPS' : 'MP4 HTTPS';
  }
  if (src.kind === 'official-embed') return 'Embed oficial';
  return 'Link oficial';
}

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
  item,
  installedAddons,
  watchHistory,
  isFavorite,
  onClose,
  onToggleFavorite,
  onPlaySource,
}) => {
  const titleId = useId();
  const addonBundle = useMemo(() => getAddonAdapterBundle(), []);
  const resolvedIaIdRef = useRef<string | null>(null);

  const [detail, setDetail] = useState<MediaItem>(item);
  const [metaLoading, setMetaLoading] = useState<boolean>(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedEpisode, setSelectedEpisode] = useState<SeriesEpisode | null>(null);
  const [resolved, setResolved] = useState<SafeResolvedSources>({
    playable: [],
    external: [],
    blocked: [],
  });
  const [resolvedSubtitles, setResolvedSubtitles] = useState<readonly SubtitleTrackRef[]>(
    item.subtitles ?? [],
  );
  const [streamsLoading, setStreamsLoading] = useState<boolean>(false);
  const [streamsError, setStreamsError] = useState<string | null>(null);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState<boolean>(false);
  const [, setImageFailureTick] = useState<number>(0);

  const owningAddon = useMemo(
    () =>
      item.providerKind === 'addon'
        ? installedAddons.find((a) => a.id === item.providerId) ?? null
        : null,
    [item.providerKind, item.providerId, installedAddons],
  );

  // Fechar com Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Inicializa detalhe e episódio selecionado (inclusive para séries autorizadas locais)
  useEffect(() => {
    setDetail(item);
    setResolvedSubtitles(item.subtitles ?? []);
    if (item.episodes && item.episodes.length > 0) {
      const sortedSeasons = Array.from(new Set(item.episodes.map((ep) => ep.season))).sort(
        (a, b) => a - b,
      );
      const firstSeason = sortedSeasons[0] ?? 1;
      setSelectedSeason(firstSeason);
      const firstEp = item.episodes.find((ep) => ep.season === firstSeason) ?? null;
      setSelectedEpisode(firstEp);
    } else {
      setSelectedEpisode(null);
    }

    if (!owningAddon) return;
    let active = true;
    setMetaLoading(true);
    addonBundle.port
      .getMeta(owningAddon, item.kind, item.rawId)
      .then((meta) => {
        if (!active || !meta) return;
        const enriched = addonBundle.addonMetaToMediaItem(owningAddon, meta);
        setDetail(enriched);
        if (enriched.episodes && enriched.episodes.length > 0) {
          const seasons = Array.from(new Set(enriched.episodes.map((ep) => ep.season))).sort(
            (a, b) => a - b,
          );
          const firstSeason = seasons[0] ?? 1;
          setSelectedSeason(firstSeason);
          const firstEp = enriched.episodes.find((ep) => ep.season === firstSeason) ?? null;
          setSelectedEpisode(firstEp);
        }
      })
      .catch(() => {
        // Mantém metadados de preview se o meta detalhado falhar
      })
      .finally(() => {
        if (active) setMetaLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item, owningAddon, addonBundle]);

  const seasons = useMemo(() => {
    const eps = detail.episodes ?? [];
    return Array.from(new Set(eps.map((ep) => ep.season))).sort((a, b) => a - b);
  }, [detail.episodes]);

  const seasonEpisodes = useMemo(() => {
    return (detail.episodes ?? [])
      .filter((ep) => ep.season === selectedSeason)
      .sort((a, b) => a.episode - b.episode);
  }, [detail.episodes, selectedSeason]);

  const fallbackAudioLanguages = useMemo(
    () => detail.audioLanguages ?? detail.languages ?? [],
    [detail.audioLanguages, detail.languages],
  );

  // Resolve fontes de reprodução para o item/episódio selecionado
  useEffect(() => {
    setStreamsError(null);
    setShowTechnicalDetails(false);

    const isEpisodic = detail.kind === 'series' || detail.kind === 'anime';

    // 1) Séries/animações embutidas no catálogo VOD autorizado
    if (isEpisodic && selectedEpisode && item.providerKind !== 'addon') {
      const epSources = addonBundle.getAuthorizedVodEpisodeSources(detail.id, selectedEpisode.id);
      if (epSources.length > 0) {
        setResolved({ playable: epSources, external: [], blocked: [] });
        setResolvedSubtitles(epSources[0]?.subtitles ?? detail.subtitles ?? []);
        return;
      }
    }

    // 2) Filmes/documentários com playbackSources pré-carregados (data/vod.authorized.json)
    if (item.providerKind !== 'addon' && detail.playbackSources && detail.playbackSources.length > 0) {
      const playable = detail.playbackSources
        .filter((src) => src.kind === 'direct-hls' || src.kind === 'direct-mp4')
        .map((src) => enrichPlaybackSource(src, detail, detail.subtitles ?? [], fallbackAudioLanguages));
      const external = detail.playbackSources.filter(
        (src) => src.kind === 'external-link' || src.kind === 'official-embed',
      );
      setResolved({ playable, external, blocked: [] });
      setResolvedSubtitles(playable[0]?.subtitles ?? detail.subtitles ?? []);
      return;
    }

    // 3) Resolução sob demanda no Internet Archive quando não há fontes pré-carregadas
    if (
      item.providerKind !== 'addon' &&
      detail.providerId === AUTHORIZED_VOD_PROVIDER_ID &&
      !detail.channel
    ) {
      const targetIaId =
        isEpisodic && selectedEpisode?.videoId ? selectedEpisode.videoId : detail.rawId;
      let active = true;
      setStreamsLoading(true);
      addonBundle
        .resolveInternetArchive(targetIaId)
        .then((res) => {
          if (!active) return;
          if (!res.ok) {
            setStreamsError(res.error ?? 'Falha ao consultar o Internet Archive.');
            setResolved({ playable: [], external: [], blocked: [] });
            return;
          }
          const enrichedSources = res.sources.map((src) =>
            enrichPlaybackSource(src, detail, res.subtitles, res.item?.audioLanguages ?? fallbackAudioLanguages),
          );
          setResolved({ playable: enrichedSources, external: [], blocked: [] });
          setResolvedSubtitles(res.subtitles);
          if (res.item) {
            setDetail((prev) => ({
              ...prev,
              description: prev.description ?? res.item?.description ?? null,
              license: prev.license ?? res.item?.license ?? null,
              authorizationNote: prev.authorizationNote ?? res.item?.authorizationNote ?? null,
              subtitles: res.subtitles.length > 0 ? res.subtitles : prev.subtitles,
              audioLanguages:
                prev.audioLanguages && prev.audioLanguages.length > 0
                  ? prev.audioLanguages
                  : res.item?.audioLanguages,
            }));
          }
        })
        .catch(() => {
          if (!active) return;
          setStreamsError('Internet Archive indisponível no momento.');
          setResolved({ playable: [], external: [], blocked: [] });
        })
        .finally(() => {
          if (active) setStreamsLoading(false);
        });
      return () => {
        active = false;
      };
    }

    // 4) Canais ao vivo / playlists particulares
    if (item.providerKind !== 'addon' || !owningAddon) {
      const ch = detail.channel;
      if (ch) {
        const src = channelToPlaybackSource(ch);
        if (src) {
          const playable = src.kind === 'external-link' ? [] : [src];
          const external = src.kind === 'external-link' ? [src] : [];
          setResolved({ playable, external, blocked: [] });
          return;
        }
      }
      setResolved({ playable: [], external: [], blocked: [] });
      return;
    }

    // 5) Addons Stremio externos / fixture
    if (isEpisodic && metaLoading) return;
    const targetRawId = isEpisodic && selectedEpisode ? selectedEpisode.videoId : detail.rawId;
    const targetType = detail.kind;

    let active = true;
    setStreamsLoading(true);
    addonBundle.port
      .getStreams(owningAddon, targetType, targetRawId)
      .then((candidates) => {
        if (!active) return;
        const safe = addonBundle.resolveSafeStreamCandidates(
          candidates,
          owningAddon,
          targetType === 'live',
        );
        setResolved(safe);
        const subs = safe.playable.find((s) => s.subtitles && s.subtitles.length > 0)?.subtitles;
        if (subs) setResolvedSubtitles(subs);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Falha ao consultar fontes no addon.';
        setStreamsError(message);
        setResolved({ playable: [], external: [], blocked: [] });
      })
      .finally(() => {
        if (active) setStreamsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    item.providerKind,
    owningAddon,
    detail,
    selectedEpisode,
    metaLoading,
    addonBundle,
    fallbackAudioLanguages,
  ]);

  const historyByTarget = useMemo(() => {
    const map = new Map<string, WatchHistory[number]>();
    for (const h of watchHistory) {
      map.set(h.id, h);
      if (h.episodeId) map.set(h.episodeId, h);
    }
    return map;
  }, [watchHistory]);

  const historyEntry = useMemo(() => {
    if (selectedEpisode) {
      return historyByTarget.get(selectedEpisode.id) ?? null;
    }
    return (
      historyByTarget.get(detail.id) ??
      watchHistory.find((h) => detail.channel && h.channelId === detail.channel.channelId) ??
      null
    );
  }, [historyByTarget, watchHistory, selectedEpisode, detail]);

  const resumePositionMs =
    historyEntry && !historyEntry.isLive && !historyEntry.completed && historyEntry.positionMs >= 5000
      ? historyEntry.positionMs
      : 0;

  const firstPlayable = resolved.playable[0] ?? null;
  const posterUrl = detail.posterUrl ?? detail.backdropUrl ?? detail.logoUrl ?? null;
  const favKey = detail.channel?.channelId ?? detail.id;

  const subtitleLanguageLabels = useMemo(() => {
    const unique = new Set<string>();
    for (const sub of resolvedSubtitles) {
      unique.add(formatLanguageLabel(sub.lang));
    }
    return Array.from(unique);
  }, [resolvedSubtitles]);

  const audioLanguageLabels = useMemo(() => {
    const sourceAudio = firstPlayable?.audioLanguages ?? fallbackAudioLanguages;
    const unique = new Set<string>();
    for (const code of sourceAudio) {
      unique.add(formatLanguageLabel(code));
    }
    return Array.from(unique);
  }, [firstPlayable, fallbackAudioLanguages]);

  const handlePlay = (source: PlaybackSource) => {
    const enriched = enrichPlaybackSource(
      source,
      detail,
      resolvedSubtitles,
      source.audioLanguages ?? fallbackAudioLanguages,
    );
    onPlaySource({
      item: detail,
      source: enriched,
      episode: selectedEpisode,
      startPositionMs: resumePositionMs,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/85 p-3 font-sans sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700/50 bg-[#0b1322] p-4 shadow-2xl sm:p-6"
      >
        {/* Cabeçalho Hero com pôster 2:3 */}
        <div className="flex flex-col gap-5 border-b border-slate-700/50 pb-6 sm:flex-row">
          <div className="relative mx-auto aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-xl border border-slate-700/50 bg-slate-900 sm:mx-0 sm:w-48">
            {posterUrl && !isImageBlocked(posterUrl) ? (
              <img
                src={posterUrl}
                alt={detail.title}
                referrerPolicy="no-referrer"
                onError={() => {
                  recordImageFailure(posterUrl);
                  setImageFailureTick((tick) => tick + 1);
                }}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-cyan-950 p-3 text-center">
                <span className="font-heading text-3xl font-semibold tracking-tight text-white">
                  {buildTitleInitials(detail.title)}
                </span>
                <span className="mt-2 text-xs text-cyan-200/80">{getKindLabel(detail.kind)}</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-xs font-medium text-cyan-200">
                  {getKindLabel(detail.kind)}
                </span>
                {detail.year && (
                  <span className="rounded-full border border-slate-700/60 bg-slate-800/80 px-2.5 py-0.5 text-xs text-slate-200">
                    {detail.year}
                  </span>
                )}
                {detail.runtime && (
                  <span className="rounded-full border border-slate-700/60 bg-slate-800/80 px-2.5 py-0.5 text-xs text-slate-300">
                    {detail.runtime}
                  </span>
                )}
                {detail.rating && (
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-200">
                    {detail.rating}
                  </span>
                )}
                {detail.license && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                    {detail.license}
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Fechar detalhes"
                onClick={onClose}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800/80 text-sm text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
              >
                ✕
              </button>
            </div>

            <h2
              id={titleId}
              className="mt-3 font-heading text-2xl font-semibold tracking-tight text-white sm:text-3xl"
            >
              {detail.title}
            </h2>
            {detail.originalTitle && detail.originalTitle !== detail.title && (
              <p className="mt-0.5 text-xs text-slate-400">{detail.originalTitle}</p>
            )}

            {detail.genres.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {detail.genres.map((g) => (
                  <span
                    key={g}
                    className="rounded-lg bg-slate-800/80 px-2.5 py-1 text-xs text-slate-200"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}

            <p className="mt-3.5 text-sm leading-relaxed text-slate-200">
              {detail.description ??
                detail.channel?.authorizationEvidence ??
                'Sem sinopse fornecida pelo catálogo.'}
            </p>

            {/* Badges de idioma de áudio e legendas */}
            {(audioLanguageLabels.length > 0 || subtitleLanguageLabels.length > 0) && (
              <div className="mt-3.5 flex flex-wrap gap-2 text-xs">
                {audioLanguageLabels.length > 0 && (
                  <span className="rounded-lg border border-slate-700/50 bg-slate-900/90 px-2.5 py-1 text-slate-300">
                    Áudio: <strong className="font-medium text-white">{audioLanguageLabels.join(', ')}</strong>
                  </span>
                )}
                {subtitleLanguageLabels.length > 0 && (
                  <span className="rounded-lg border border-slate-700/50 bg-slate-900/90 px-2.5 py-1 text-slate-300">
                    Legendas:{' '}
                    <strong className="font-medium text-cyan-200">
                      {subtitleLanguageLabels.join(', ')}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {detail.authorizationNote && (
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                {detail.authorizationNote}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {firstPlayable && (
                <button
                  type="button"
                  onClick={() => handlePlay(firstPlayable)}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-300 focus:ring-offset-2 focus:ring-offset-[#0b1322]"
                >
                  <span aria-hidden="true">▶</span>
                  <span>
                    {resumePositionMs > 0
                      ? `Continuar de ${formatDurationMs(resumePositionMs)}`
                      : selectedEpisode
                        ? `Assistir T${selectedEpisode.season} E${selectedEpisode.episode}`
                        : 'Assistir agora'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleFavorite(favKey)}
                aria-pressed={isFavorite}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700/60 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-100 transition hover:border-slate-500 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400"
              >
                <span aria-hidden="true">{isFavorite ? '★' : '☆'}</span>
                <span>{isFavorite ? 'Nos favoritos' : 'Favoritar'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Temporadas e Episódios (Séries / Animações) */}
        {(detail.kind === 'series' || detail.kind === 'anime') && (
          <section className="mt-6 border-b border-slate-700/50 pb-6">
            <h3 className="font-heading text-base font-semibold text-white">
              Temporadas e episódios
            </h3>

            {metaLoading && (
              <p className="mt-3 text-sm text-slate-400">Carregando episódios...</p>
            )}

            {!metaLoading && seasons.length === 0 && (
              <p className="mt-3 text-sm text-slate-400">
                Nenhum episódio detalhado disponível para este item.
              </p>
            )}

            {seasons.length > 0 && (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {seasons.map((season) => (
                    <button
                      key={season}
                      type="button"
                      onClick={() => {
                        setSelectedSeason(season);
                        const first =
                          (detail.episodes ?? []).find((ep) => ep.season === season) ?? null;
                        setSelectedEpisode(first);
                      }}
                      className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-cyan-400 ${
                        selectedSeason === season
                          ? 'bg-cyan-400 text-slate-950'
                          : 'border border-slate-700/60 bg-slate-900 text-slate-200 hover:border-slate-500'
                      }`}
                    >
                      Temporada {season}
                    </button>
                  ))}
                </div>

                <div className="mt-3.5 space-y-2.5">
                  {seasonEpisodes.map((ep) => {
                    const isSelected = selectedEpisode?.id === ep.id;
                    const epHistory = historyByTarget.get(ep.id) ?? null;
                    const epProgress = epHistory
                      ? computeProgressPercent(
                          epHistory.positionMs,
                          epHistory.durationMs,
                          epHistory.completed,
                        )
                      : 0;

                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => setSelectedEpisode(ep)}
                        className={`flex w-full items-start gap-3.5 rounded-xl border p-3 text-left transition focus:outline-none focus:ring-2 focus:ring-cyan-400 ${
                          isSelected
                            ? 'border-cyan-400/70 bg-slate-800/80'
                            : 'border-slate-700/40 bg-slate-900/70 hover:border-slate-600'
                        }`}
                      >
                        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg border border-slate-700/40 bg-slate-950 sm:w-32">
                          {ep.thumbnailUrl || posterUrl ? (
                            <img
                              src={ep.thumbnailUrl ?? posterUrl ?? ''}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-xs font-medium text-slate-400">
                              E{String(ep.episode).padStart(2, '0')}
                            </div>
                          )}
                          {epProgress > 0 && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-900/90">
                              <div
                                className="h-full bg-cyan-400"
                                style={{ width: `${epProgress}%` }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-cyan-300">
                              T{ep.season} E{String(ep.episode).padStart(2, '0')}
                            </span>
                            {ep.runtimeMinutes && (
                              <span className="text-xs text-slate-400">
                                {ep.runtimeMinutes} min
                              </span>
                            )}
                            {epHistory?.completed ? (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                                Assistido
                              </span>
                            ) : epHistory && epHistory.positionMs >= 5000 ? (
                              <span className="rounded-full bg-cyan-400/15 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
                                Parou em {formatDurationMs(epHistory.positionMs)}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 font-heading text-sm font-semibold text-white">
                            {ep.title}
                          </p>
                          {ep.overview && (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-300">
                              {ep.overview}
                            </p>
                          )}
                        </div>

                        <span
                          className={`hidden shrink-0 self-center rounded-lg px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                            isSelected
                              ? 'bg-cyan-400/20 text-cyan-200'
                              : 'bg-slate-800/80 text-slate-400'
                          }`}
                        >
                          {isSelected ? 'Selecionado' : 'Escolher'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}

        {/* Fontes de reprodução */}
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-base font-semibold text-white">
              Fontes disponíveis
              {selectedEpisode
                ? ` — T${selectedEpisode.season} E${selectedEpisode.episode}`
                : ''}
            </h3>
            <span className="text-xs text-slate-400">{detail.providerName}</span>
          </div>

          {streamsLoading && (
            <div className="rounded-xl border border-slate-700/40 bg-slate-900/70 p-4 text-sm text-slate-300">
              Consultando fontes HTTPS autorizadas...
            </div>
          )}

          {streamsError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-100">
              {streamsError}
            </div>
          )}

          {!streamsLoading && (
            <div className="space-y-3">
              {resolved.playable.length > 0 ? (
                <div className="space-y-2.5">
                  {resolved.playable.map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/50 bg-slate-900/80 p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                            {getSourceFormatLabel(src)}
                          </span>
                          {src.quality && (
                            <span className="rounded-full border border-slate-600/50 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">
                              {src.quality}
                            </span>
                          )}
                          <span className="font-medium text-white">{src.label}</span>
                        </div>
                        {(src.subtitles?.length || src.audioLanguages?.length) ? (
                          <p className="mt-1 text-xs text-slate-400">
                            {[
                              src.audioLanguages?.length
                                ? `Áudio: ${src.audioLanguages.map(formatLanguageLabel).join(', ')}`
                                : null,
                              src.subtitles?.length
                                ? `${src.subtitles.length} legenda(s)`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePlay(src)}
                        className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-300"
                      >
                        {resumePositionMs > 0
                          ? `Continuar (${formatDurationMs(resumePositionMs)})`
                          : 'Reproduzir'}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                !streamsError && (
                  <div className="rounded-xl border border-slate-700/40 bg-slate-900/70 p-4 text-sm text-slate-300">
                    Nenhuma fonte HTTPS direta reproduzível encontrada para este título.
                  </div>
                )
              )}

              {resolved.external.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-400">Links oficiais externos</p>
                  {resolved.external.map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/40 bg-slate-900/60 p-3.5"
                    >
                      <span className="text-sm text-slate-200">{src.label}</span>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-white transition hover:border-slate-500 hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                      >
                        Abrir portal oficial ↗
                      </a>
                    </div>
                  ))}
                </div>
              )}

              {/* Seção colapsável: fontes bloqueadas / detalhes técnicos */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60">
                <button
                  type="button"
                  aria-expanded={showTechnicalDetails}
                  onClick={() => setShowTechnicalDetails((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-medium text-slate-300 hover:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                >
                  <span>
                    {resolved.blocked.length > 0
                      ? `Fontes bloqueadas (${resolved.blocked.length}) e detalhes técnicos`
                      : 'Fontes bloqueadas / Detalhes técnicos'}
                  </span>
                  <span>{showTechnicalDetails ? 'Ocultar' : 'Mostrar'}</span>
                </button>

                {showTechnicalDetails && (
                  <div className="space-y-3 border-t border-slate-800 px-4 py-3.5 text-xs text-slate-300">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <span className="text-slate-400">Identificador:</span>{' '}
                        <span className="break-all text-slate-200">{detail.id}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Provedor:</span>{' '}
                        <span className="text-slate-200">{detail.providerId}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Licença:</span>{' '}
                        <span className="text-slate-200">{detail.license ?? 'Conforme provedor'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Legendas detectadas:</span>{' '}
                        <span className="text-slate-200">{resolvedSubtitles.length}</span>
                      </div>
                    </div>

                    {resolved.blocked.length > 0 ? (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
                        <p className="font-medium text-rose-200">
                          {resolved.blocked.length} fonte(s) bloqueada(s) por política de segurança
                        </p>
                        <ul className="mt-1.5 space-y-1 text-rose-100/90">
                          {resolved.blocked.map((b, i) => (
                            <li key={i}>
                              <strong className="font-medium text-white">{b.label}:</strong>{' '}
                              {b.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="text-slate-400">
                        Nenhuma fonte bloqueada para este item. Todas as reproduções exigem HTTPS
                        público sem proxy de terceiros.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
