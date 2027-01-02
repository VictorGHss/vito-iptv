import React, { useState } from 'react';
import {
  isPrivateOrLoopbackHost,
  parseUserM3uPlaylist,
  type PrivatePlaylistRecord,
} from '../../../../packages/core/src/index.js';
import { R04_SAMPLE_M3U_CONTENT, R04_SAMPLE_M3U_NAME } from '../fixtures/r04LocalFixture.js';
import { CloseIcon } from './SectionIcons.js';

interface PlaylistManagerPanelProps {
  readonly playlists: readonly PrivatePlaylistRecord[];
  readonly selectedPlaylistId: string | 'all';
  readonly onSelectPlaylist: (playlistId: string | 'all') => void;
  readonly onImportPlaylist: (record: PrivatePlaylistRecord) => void;
  readonly onDeletePlaylist: (playlistId: string) => void;
}

export const PlaylistManagerPanel: React.FC<PlaylistManagerPanelProps> = ({
  playlists,
  selectedPlaylistId,
  onSelectPlaylist,
  onImportPlaylist,
  onDeletePlaylist,
}) => {
  const [importMode, setImportMode] = useState<'file' | 'paste' | 'url'>('file');
  const [playlistName, setPlaylistName] = useState<string>('');
  const [rawM3u, setRawM3u] = useState<string>('');
  const [remoteUrl, setRemoteUrl] = useState<string>('');
  const [authorizedConfirmed, setAuthorizedConfirmed] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const finalizeImport = (
    name: string,
    content: string,
    sourceKind: 'file' | 'paste' | 'url',
    sourceHint?: string | null,
  ) => {
    if (!authorizedConfirmed) {
      setFeedback({
        kind: 'err',
        text: 'Confirme que você possui autorização para acessar esta playlist antes de importar.',
      });
      return;
    }
    const cleanName = name.trim() || `Minha Lista ${playlists.length + 1}`;
    const id = `pl-${Date.now().toString(36)}`;
    const parsed = parseUserM3uPlaylist(content, id, cleanName);

    if (parsed.accepted.length === 0) {
      setFeedback({
        kind: 'err',
        text: `Nenhum canal HTTPS público válido encontrado (HTTP rejeitados: ${parsed.rejectedInsecureCount}, hosts privados: ${parsed.rejectedPrivateHostCount}, inválidos: ${parsed.rejectedInvalidCount}).`,
      });
      return;
    }

    const record: PrivatePlaylistRecord = {
      id,
      name: cleanName,
      importedAt: new Date().toISOString(),
      sourceKind,
      sourceHint: sourceHint ?? null,
      channels: parsed.accepted,
      stats: {
        accepted: parsed.accepted.length,
        rejectedInsecure: parsed.rejectedInsecureCount,
        rejectedPrivateHost: parsed.rejectedPrivateHostCount,
        rejectedInvalid: parsed.rejectedInvalidCount,
        ignoredHeaderDirectives: parsed.ignoredHeaderDirectivesCount,
      },
    };

    onImportPlaylist(record);
    onSelectPlaylist(id);
    setPlaylistName('');
    setRawM3u('');
    setRemoteUrl('');
    setFeedback({
      kind: 'ok',
      text:
        `Playlist "${cleanName}" salva localmente com ${parsed.accepted.length} canais HTTPS.` +
        (parsed.rejectedInsecureCount > 0
          ? ` (${parsed.rejectedInsecureCount} entradas HTTP ignoradas por segurança.)`
          : ''),
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('Playlist excede o limite de 2 MB.');
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Arquivo M3U inválido.'));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsText(file);
      });
      const baseName = playlistName.trim() || file.name.replace(/\.(m3u8?|txt)$/i, '');
      finalizeImport(baseName, text, 'file', file.name);
    } catch {
      setFeedback({ kind: 'err', text: 'Não foi possível ler o arquivo selecionado.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleUrlImport = async () => {
    const url = remoteUrl.trim();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
      if (
        parsedUrl.protocol !== 'https:' ||
        parsedUrl.username ||
        parsedUrl.password ||
        isPrivateOrLoopbackHost(parsedUrl.hostname)
      ) {
        throw new Error('blocked');
      }
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Use uma URL HTTPS pública, sem credenciais ou endereços de rede local.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) {
        setFeedback({
          kind: 'err',
          text: `Servidor retornou HTTP ${res.status} ao baixar a playlist.`,
        });
        return;
      }
      const text = await res.text();
      finalizeImport(playlistName.trim() || parsedUrl.hostname, text, 'url', url);
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Falha de rede ou bloqueio de CORS ao baixar a URL no navegador. Baixe o arquivo .m3u e importe via "Arquivo" ou "Colar Texto M3U".',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="vito-surface-block mb-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(148,184,232,0.12)] pb-4">
        <div>
          <h2 className="font-heading text-xl font-bold tracking-tight text-white">
            Playlists particulares (M3U / M3U8)
          </h2>
          <p className="mt-1 text-xs text-[#9cb4d4]">
            Suas listas ficam salvas apenas neste dispositivo e não são enviadas ao catálogo público.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            finalizeImport(R04_SAMPLE_M3U_NAME, R04_SAMPLE_M3U_CONTENT, 'paste', 'fixture-r04')
          }
          className="vito-focus-ring vito-btn-secondary min-h-[38px] px-3.5 text-xs"
        >
          <span>Carregar exemplo HTTPS</span>
        </button>
      </div>

      {playlists.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectPlaylist('all')}
            className={`vito-focus-ring rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              selectedPlaylistId === 'all'
                ? 'bg-[#0e7cff] text-white'
                : 'border border-[rgba(148,184,232,0.16)] bg-[#081324] text-[#c7d7eb] hover:bg-[#122340]'
            }`}
          >
            Todas ({playlists.reduce((acc, p) => acc + p.channels.length, 0)})
          </button>
          {playlists.map((pl) => (
            <div
              key={pl.id}
              className="flex items-center overflow-hidden rounded-full border border-[rgba(148,184,232,0.16)] bg-[#081324]"
            >
              <button
                type="button"
                onClick={() => onSelectPlaylist(pl.id)}
                className={`vito-focus-ring px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedPlaylistId === pl.id
                    ? 'bg-[#0e7cff] text-white'
                    : 'text-[#c7d7eb] hover:bg-[#122340]'
                }`}
              >
                {pl.name} ({pl.channels.length})
              </button>
              <button
                type="button"
                aria-label={`Remover playlist ${pl.name}`}
                onClick={() => onDeletePlaylist(pl.id)}
                className="vito-focus-ring px-2.5 py-1.5 text-[#8ea7c7] hover:bg-[#122340] hover:text-white"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 inline-flex flex-wrap gap-1 rounded-xl border border-[rgba(148,184,232,0.14)] bg-[#081324] p-1">
            {(
              [
                ['file', 'Arquivo .m3u/.m3u8'],
                ['paste', 'Colar Texto M3U'],
                ['url', 'URL HTTPS'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setImportMode(mode);
                  setFeedback(null);
                }}
                className={`vito-focus-ring rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  importMode === mode
                    ? 'bg-[#0e7cff] text-white'
                    : 'text-[#9cb4d4] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={playlistName}
            onChange={(e) => setPlaylistName(e.target.value)}
            placeholder="Nome da playlist (opcional, ex.: Minha Operadora)"
            className="vito-focus-ring mb-3 w-full rounded-xl border border-[rgba(148,184,232,0.18)] bg-[#081324] px-3.5 py-2.5 text-sm text-white placeholder-[#7c95b8]"
          />

          {importMode === 'file' && (
            <label className="vito-focus-ring flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-[rgba(56,189,248,0.4)] bg-[#081324] px-4 py-6 text-center text-sm font-medium text-[#38bdf8] transition-colors hover:border-[#38bdf8] hover:bg-[#0e203d]">
              <span>Selecionar arquivo .m3u ou .m3u8 do dispositivo</span>
              <input
                type="file"
                accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          )}

          {importMode === 'paste' && (
            <div>
              <textarea
                rows={4}
                value={rawM3u}
                onChange={(e) => setRawM3u(e.target.value)}
                placeholder={'#EXTM3U\n#EXTINF:-1 group-title="Notícias" tvg-country="BR" tvg-language="por",Canal Exemplo\nhttps://exemplo.com/live/stream.m3u8'}
                className="vito-focus-ring w-full rounded-xl border border-[rgba(148,184,232,0.18)] bg-[#081324] p-3 font-mono text-xs text-white placeholder-[#6b84a6]"
              />
              <button
                type="button"
                onClick={() => finalizeImport(playlistName, rawM3u, 'paste')}
                className="vito-focus-ring vito-btn-primary mt-2.5 min-h-[40px] px-4 text-xs"
              >
                <span>Importar Texto M3U</span>
              </button>
            </div>
          )}

          {importMode === 'url' && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                placeholder="https://servidor.autorizado/minha-lista.m3u8"
                className="vito-focus-ring flex-1 rounded-xl border border-[rgba(148,184,232,0.18)] bg-[#081324] px-3.5 py-2.5 text-sm text-white placeholder-[#7c95b8]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleUrlImport}
                className="vito-focus-ring vito-btn-primary min-h-[42px] px-4 text-xs"
              >
                <span>{busy ? 'Importando...' : 'Importar URL'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] p-4 text-xs text-[#9cb4d4]">
          <p className="font-heading text-sm font-semibold text-white">Segurança e privacidade</p>
          <ul className="mt-2 space-y-1.5 leading-relaxed">
            <li>• Apenas streams HTTPS públicos são aceitos (HTTP e hosts locais bloqueados).</li>
            <li>• Cabeçalhos arbitrários (#EXTVLCOPT/#EXTHTTP) são ignorados.</li>
            <li>• Nenhum contorno de DRM ou autenticação é realizado.</li>
          </ul>
          <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 rounded-lg border border-[rgba(148,184,232,0.12)] bg-[#0b1629] p-2.5 text-xs text-[#e6f3ff]">
            <input
              type="checkbox"
              checked={authorizedConfirmed}
              onChange={(e) => setAuthorizedConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#0e7cff]"
            />
            <span>Confirmo possuir autorização de acesso para a playlist importada.</span>
          </label>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-[#38bdf8]/35 bg-[#0e2240] text-[#cbe6ff]'
              : 'border-[rgba(255,46,84,0.35)] bg-[#231422] text-[#ffc0cc]'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
};
