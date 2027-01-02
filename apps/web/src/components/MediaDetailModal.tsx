import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  channelToPlaybackSource,
  type MediaItem,
  type PlaybackSource,
  type SeriesEpisode,
  type WatchHistory,
} from '../../../../packages/core/src/index.js';
import type { InstalledAddonRecord } from '../../../../packages/platform-ports/src/index.js';
import { getAddonAdapterBundle, type SafeResolvedSources } from '../adapters/addonAdapter.js';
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

  const [detail, setDetail] = useState<MediaItem>(item);
  const [metaLoading, setMetaLoading] = useState<boolean>(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedEpisode, setSelectedEpisode] = useState<SeriesEpisode | null>(null);
  const [resolved, setResolved] = useState<SafeResolvedSources>({
    playable: [],
    external: [],
    blocked: [],
  });
  const [streamsLoading, setStreamsLoading] = useState<boolean>(false);
  const [streamsError, setStreamsError] = useState<string | null>(null);
  const [showBlocked, setShowBlocked] = useState<boolean>(false);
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

  // Busca metadados completos (incluindo temporadas/episódios) para itens de addon
  useEffect(() => {
    setDetail(item);
    setSelectedEpisode(null);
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

  // Resolve fontes de reprodução para o item/episódio selecionado
  useEffect(() => {
    setStreamsError(null);
    setShowBlocked(false);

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

    const isEpisodic = detail.kind === 'series' || detail.kind === 'anime';
    if (isEpisodic && metaLoading) return;
    const targetRawId = isEpisodic && selectedEpisode ? selectedEpisode.videoId : detail.rawId;
    const targetType = detail.kind;

    let active = true;
    setStreamsLoading(true);
    addonBundle.port
      .getStreams(owningAddon, targetType, targetRawId)
      .then((candidates) => {
        if (!active) return;
        setResolved(
          addonBundle.resolveSafeStreamCandidates(candidates, owningAddon, targetType === 'live'),
        );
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
  }, [item.providerKind, owningAddon, detail, selectedEpisode, metaLoading, addonBundle]);

  const historyEntry = useMemo(() => {
    const targetId = selectedEpisode ? selectedEpisode.id : detail.id;
    return watchHistory.find((h) => h.id === targetId || h.channelId === (detail.channel?.channelId ?? '')) ?? null;
  }, [watchHistory, selectedEpisode, detail]);

  const resumePositionMs =
    historyEntry && !historyEntry.isLive && !historyEntry.completed && historyEntry.positionMs >= 5000
      ? historyEntry.positionMs
      : 0;

  const firstPlayable = resolved.playable[0] ?? null;
  const artUrl = detail.backdropUrl ?? detail.posterUrl ?? detail.logoUrl ?? null;
  const favKey = detail.channel?.channelId ?? detail.id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6"
      style={{ backgroundColor: 'var(--vito-scrim)' }}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="vito-animate-in vito-surface-block relative my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto p-4 sm:p-6"
      >
        {/* Cabeçalho Hero do Modal */}
        <div className="flex flex-col gap-4 border-b border-vito-cyan/20 pb-5 sm:flex-row">
          <div className="relative h-44 w-full shrink-0 overflow-hidden border border-vito-cyan/30 bg-vito-canvas sm:h-52 sm:w-40">
            {artUrl && !isImageBlocked(artUrl) ? (
              <img
                src={artUrl}
                alt={detail.title}
                referrerPolicy="no-referrer"
                onError={() => {
                  recordImageFailure(artUrl);
                  setImageFailureTick((tick) => tick + 1);
                }}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, #0b234a 0%, #102b57 52%, #0e7cff 100%)',
                }}
              >
                <span className="vito-card-initials">{buildTitleInitials(detail.title)}</span>
                <span className="mt-1 font-mono text-[10px] uppercase text-vito-cyan">
                  {getKindLabel(detail.kind)}
                </span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="vito-kicker vito-kicker--accent">{getKindLabel(detail.kind)}</span>
                {detail.year && (
                  <span className="border border-vito-cyan/30 px-2 py-0.5 font-mono text-[10px] text-slate-200">
                    {detail.year}
                  </span>
                )}
                {detail.rating && (
                  <span className="border border-vito-cyan/30 px-2 py-0.5 font-mono text-[10px] text-vito-cyan">
                    {detail.rating}
                  </span>
                )}
                {detail.runtime && (
                  <span className="border border-vito-cyan/30 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    {detail.runtime}
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Fechar detalhes"
                onClick={onClose}
                className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
              >
                <span>Fechar ✕</span>
              </button>
            </div>

            <h2 id={titleId} className="vito-display-title mt-3 text-3xl text-white sm:text-4xl">
              {detail.title}
            </h2>

            {detail.genres.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {detail.genres.map((g) => (
                  <span
                    key={g}
                    className="bg-vito-canvas px-2 py-0.5 font-mono text-[10px] uppercase text-vito-cyan"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}

            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              {detail.description ??
                detail.channel?.authorizationEvidence ??
                'Sem sinopse fornecida pelo catálogo.'}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {firstPlayable && (
                <button
                  type="button"
                  onClick={() =>
                    onPlaySource({
                      item: detail,
                      source: firstPlayable,
                      episode: selectedEpisode,
                      startPositionMs: resumePositionMs,
                    })
                  }
                  className="vito-focus-ring vito-btn-primary min-h-[42px] px-4 py-2 text-xs"
                >
                  <span>
                    {resumePositionMs > 0
                      ? `▶ Retomar (${formatDurationMs(resumePositionMs)})`
                      : selectedEpisode
                        ? `▶ Assistir T${selectedEpisode.season}E${selectedEpisode.episode}`
                        : '▶ Reproduzir Agora'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleFavorite(favKey)}
                aria-pressed={isFavorite}
                className="vito-focus-ring vito-btn-secondary min-h-[42px] px-4 py-2 text-xs"
              >
                <span>{isFavorite ? '★ Favoritado' : '☆ Favoritar'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Temporadas e Episódios (Séries / Anime) */}
        {(detail.kind === 'series' || detail.kind === 'anime') && (
          <section className="mt-5 border-b border-vito-cyan/20 pb-5">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
              Temporadas &amp; Episódios
            </h3>

            {metaLoading && (
              <p className="mt-2 font-mono text-xs text-slate-300">Carregando episódios...</p>
            )}

            {!metaLoading && seasons.length === 0 && (
              <p className="mt-2 font-mono text-xs text-slate-400">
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
                      className={`vito-focus-ring px-3 py-1.5 font-mono text-xs font-bold uppercase ${
                        selectedSeason === season
                          ? 'bg-vito-cyan text-vito-canvas'
                          : 'border border-vito-cyan/35 bg-vito-canvas text-slate-200'
                      }`}
                    >
                      Temporada {season}
                    </button>
                  ))}
                </div>

                <div className="mt-3 space-y-2">
                  {seasonEpisodes.map((ep) => {
                    const isSelected = selectedEpisode?.id === ep.id;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => setSelectedEpisode(ep)}
                        className={`vito-focus-ring flex w-full flex-col items-start justify-between gap-1 border p-3 text-left sm:flex-row sm:items-center ${
                          isSelected
                            ? 'border-vito-cyan bg-vito-deep'
                            : 'border-vito-cyan/20 bg-vito-canvas hover:border-vito-cyan/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-xs font-bold text-vito-cyan">
                            T{ep.season} • E{String(ep.episode).padStart(2, '0')}
                          </span>
                          <span className="ml-2 font-heading text-sm font-bold text-white">
                            {ep.title}
                          </span>
                          {ep.overview && (
                            <p className="mt-0.5 line-clamp-2 font-sans text-xs text-slate-300">
                              {ep.overview}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[11px] uppercase text-slate-300">
                          {isSelected ? 'Selecionado' : 'Selecionar'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}

        {/* Fontes de Reprodução */}
        <section className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
              Fontes de Reprodução
              {selectedEpisode ? ` • T${selectedEpisode.season}E${selectedEpisode.episode}` : ''}
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              Provedor: {detail.providerName}
            </span>
          </div>

          {streamsLoading && (
            <div className="mt-3 border border-vito-cyan/20 bg-vito-canvas p-4 font-mono text-xs text-slate-300">
              Consultando fontes HTTPS autorizadas...
            </div>
          )}

          {streamsError && (
            <div className="mt-3 border-l-4 border-vito-accent bg-red-950/85 p-3 font-mono text-xs text-red-100">
              {streamsError}
            </div>
          )}

          {!streamsLoading && (
            <div className="mt-3 space-y-3">
              {resolved.playable.length > 0 ? (
                <div className="space-y-2">
                  {resolved.playable.map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-wrap items-center justify-between gap-3 border border-vito-cyan/35 bg-vito-canvas p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="vito-kicker vito-kicker--accent !text-[10px]">
                            {src.kind === 'direct-mp4'
                              ? 'MP4 / WEBM'
                              : src.kind === 'official-embed'
                                ? 'EMBED OFICIAL'
                                : 'HLS HTTPS'}
                          </span>
                          <span className="font-heading text-sm font-bold text-white">
                            {src.label}
                          </span>
                        </div>
                        {src.quality && (
                          <p className="mt-1 font-mono text-[11px] text-slate-300">{src.quality}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onPlaySource({
                            item: detail,
                            source: src,
                            episode: selectedEpisode,
                            startPositionMs: resumePositionMs,
                          })
                        }
                        className="vito-focus-ring vito-btn-primary px-4 py-2 text-xs"
                      >
                        <span>
                          {resumePositionMs > 0
                            ? `Retomar ${formatDurationMs(resumePositionMs)}`
                            : 'Reproduzir'}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                !streamsError && (
                  <div className="border border-vito-cyan/20 bg-vito-canvas p-3 font-mono text-xs text-slate-300">
                    Nenhuma fonte HTTPS direta reproduzível no app encontrada para este item.
                  </div>
                )
              )}

              {resolved.external.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-[11px] font-bold uppercase text-slate-300">
                    Links Oficiais Externos
                  </p>
                  {resolved.external.map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-wrap items-center justify-between gap-2 border border-vito-cyan/20 bg-vito-canvas p-3"
                    >
                      <span className="font-mono text-xs text-slate-200">{src.label}</span>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <span>Abrir Portal Oficial ↗</span>
                      </a>
                    </div>
                  ))}
                </div>
              )}

              {resolved.blocked.length > 0 && (
                <div className="border border-vito-accent/40 bg-vito-canvas p-3">
                  <button
                    type="button"
                    aria-expanded={showBlocked}
                    onClick={() => setShowBlocked((v) => !v)}
                    className="flex w-full items-center justify-between font-mono text-xs font-bold uppercase text-vito-accent"
                  >
                    <span>
                      {resolved.blocked.length} fonte(s) bloqueada(s) por política de segurança (P2P/HTTP/SSRF)
                    </span>
                    <span>{showBlocked ? '▲' : '▼'}</span>
                  </button>
                  {showBlocked && (
                    <ul className="mt-2 space-y-1.5 border-t border-vito-accent/25 pt-2 font-mono text-[11px] text-slate-300">
                      {resolved.blocked.map((b, i) => (
                        <li key={i}>
                          <strong className="text-white">{b.label}:</strong> {b.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
