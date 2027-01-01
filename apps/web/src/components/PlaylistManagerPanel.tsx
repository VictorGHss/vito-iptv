import React, { useState } from 'react';
import {
  parseUserM3uPlaylist,
  isPrivateOrLoopbackHost,
  type PrivatePlaylistRecord,
} from '../../../../packages/core/src/index.js';
import { R04_SAMPLE_M3U_CONTENT, R04_SAMPLE_M3U_NAME } from '../fixtures/r04LocalFixture.js';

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
      text: `Playlist "${cleanName}" salva localmente com ${parsed.accepted.length} canais HTTPS.` +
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
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Arquivo M3U inválido.'));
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
      if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password || isPrivateOrLoopbackHost(parsedUrl.hostname)) throw new Error('blocked');
    } catch {
      setFeedback({ kind: 'err', text: 'Use uma URL HTTPS pública, sem credenciais ou endereços de rede local.' });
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
        text: 'Falha de rede ou bloqueio de CORS ao baixar a URL no navegador. Baixe o arquivo .m3u e importe via "Arquivo" ou "Colar M3U".',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="vito-surface-block mb-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vito-cyan/20 pb-3">
        <div>
          <span className="vito-kicker vito-kicker--accent">ARMAZENAMENTO LOCAL • DISPOSITIVO</span>
          <h2 className="mt-2 font-heading text-xl font-bold uppercase text-white">
            Playlists Particulares (M3U / M3U8)
          </h2>
          <p className="mt-1 font-mono text-xs text-slate-300">
            Suas listas ficam salvas apenas neste dispositivo e nunca são enviadas ao catálogo integrado.
          </p>
        </div>

        <button
          type="button"
          onClick={() => finalizeImport(R04_SAMPLE_M3U_NAME, R04_SAMPLE_M3U_CONTENT, 'paste', 'fixture-r04')}
          className="vito-focus-ring vito-btn-secondary px-3 py-2 text-xs"
        >
          <span>Carregar Exemplo HTTPS</span>
        </button>
      </div>

      {playlists.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectPlaylist('all')}
            className={`vito-focus-ring px-3 py-1.5 font-mono text-xs font-bold uppercase ${
              selectedPlaylistId === 'all'
                ? 'bg-vito-cyan text-vito-canvas'
                : 'border border-vito-cyan/30 bg-vito-canvas text-slate-200'
            }`}
          >
            Todas ({playlists.reduce((acc, p) => acc + p.channels.length, 0)})
          </button>
          {playlists.map((pl) => (
            <div key={pl.id} className="flex items-center border border-vito-cyan/30 bg-vito-canvas">
              <button
                type="button"
                onClick={() => onSelectPlaylist(pl.id)}
                className={`vito-focus-ring px-3 py-1.5 font-mono text-xs font-bold ${
                  selectedPlaylistId === pl.id ? 'bg-vito-electric text-white' : 'text-slate-200'
                }`}
              >
                {pl.name} ({pl.channels.length})
              </button>
              <button
                type="button"
                aria-label={`Remover playlist ${pl.name}`}
                onClick={() => onDeletePlaylist(pl.id)}
                className="px-2 py-1.5 font-mono text-xs text-vito-accent hover:bg-red-950/60"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap gap-2">
            {([
              ['file', 'Arquivo .m3u/.m3u8'],
              ['paste', 'Colar Texto M3U'],
              ['url', 'URL HTTPS'],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setImportMode(mode);
                  setFeedback(null);
                }}
                className={`vito-focus-ring px-3 py-1.5 font-mono text-xs font-bold uppercase ${
                  importMode === mode
                    ? 'bg-vito-white text-vito-canvas'
                    : 'border border-vito-cyan/30 bg-vito-canvas text-slate-300'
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
            className="vito-focus-ring mb-3 w-full border border-vito-cyan/40 bg-vito-canvas px-3 py-2 font-mono text-xs text-white placeholder-slate-400"
          />

          {importMode === 'file' && (
            <label className="vito-focus-ring block cursor-pointer border border-dashed border-vito-cyan/50 bg-vito-canvas p-4 text-center font-mono text-xs text-vito-cyan hover:border-vito-cyan">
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
                className="vito-focus-ring w-full border border-vito-cyan/40 bg-vito-canvas p-3 font-mono text-xs text-white placeholder-slate-500"
              />
              <button
                type="button"
                onClick={() => finalizeImport(playlistName, rawM3u, 'paste')}
                className="vito-focus-ring vito-btn-primary mt-2 px-4 py-2 text-xs"
              >
                <span>Importar Texto M3U</span>
              </button>
            </div>
          )}

          {importMode === 'url' && (
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                placeholder="https://servidor.autorizado/minha-lista.m3u8"
                className="vito-focus-ring flex-1 border border-vito-cyan/40 bg-vito-canvas px-3 py-2 font-mono text-xs text-white placeholder-slate-400"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleUrlImport}
                className="vito-focus-ring vito-btn-primary px-4 py-2 text-xs"
              >
                <span>{busy ? 'Importando...' : 'Importar URL'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="border border-vito-cyan/25 bg-vito-canvas p-3 font-mono text-xs text-slate-300">
          <p className="font-bold uppercase text-vito-cyan">Segurança e Privacidade</p>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed">
            <li>• Apenas streams HTTPS públicos são aceitos (HTTP e hosts locais bloqueados).</li>
            <li>• Diretivas de cabeçalho arbitrário (#EXTVLCOPT/#EXTHTTP) são ignoradas.</li>
            <li>• Nenhum contorno de DRM ou autenticação é realizado.</li>
          </ul>
          <label className="mt-3 flex items-start gap-2 text-[11px] text-white">
            <input
              type="checkbox"
              checked={authorizedConfirmed}
              onChange={(e) => setAuthorizedConfirmed(e.target.checked)}
              className="mt-0.5"
            />
            <span>Confirmo possuir autorização de acesso para a playlist importada.</span>
          </label>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-3 border-l-4 px-3 py-2 font-mono text-xs ${
            feedback.kind === 'ok'
              ? 'border-vito-cyan bg-vito-canvas text-vito-cyan'
              : 'border-vito-accent bg-red-950/80 text-red-100'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
};
