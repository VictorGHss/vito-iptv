import React, { useState } from 'react';
import type { ApprovedChannelOrigin, DeviceCapabilities, InputMode } from '../../../packages/platform-ports/src/index.js';
import { parseHttpsM3u, validateStreamUrl } from '../../../packages/core/src/index.js';

interface SecurityLabPanelProps {
  readonly capabilities: DeviceCapabilities | null;
  readonly inputMode: InputMode;
  readonly allowlist: readonly ApprovedChannelOrigin[];
  readonly onToggleManualTv: () => void;
  readonly onClose: () => void;
}

/**
 * Laboratório Técnico de Segurança (isolado do catálogo público principal).
 * Listas M3U analisadas aqui permanecem exclusivamente em memória local do laboratório
 * e NUNCA são promovidas para a allowlist ou catálogo público do player.
 */
export const SecurityLabPanel: React.FC<SecurityLabPanelProps> = ({
  capabilities,
  inputMode,
  allowlist,
  onToggleManualTv,
  onClose,
}) => {
  const [testUrl, setTestUrl] = useState('http://insecure.example.com/live.m3u8');
  const [testChannel, setTestChannel] = useState('tv-camara');
  const [guardOutput, setGuardOutput] = useState<string>('');
  const [m3uInput, setM3uInput] = useState('');
  const [m3uSummary, setM3uSummary] = useState('');

  const runPolicyCheck = () => {
    const res = validateStreamUrl(testChannel, testUrl, allowlist);
    setGuardOutput(
      res.ok
        ? `PERMITIDO — origem expressamente autorizada: ${res.origin}`
        : `BLOQUEADO [${res.error.code}] — ${res.error.message}`,
    );
  };

  const runM3uCheck = () => {
    const preview = parseHttpsM3u(m3uInput, 'lab-isolated');
    setM3uSummary(
      `Análise isolada concluída: ${preview.accepted.length} entradas HTTPS sintaticamente válidas (não promovidas ao catálogo público), ${preview.rejectedInsecureCount} HTTP cleartext rejeitadas, ${preview.rejectedInvalidCount} inválidas.`,
    );
  };

  return (
    <section className="vito-surface-block mx-auto max-w-4xl p-6 text-slate-100">
      <div className="vito-section-header mb-5 flex flex-wrap items-center justify-between">
        <div>
          <span className="vito-kicker vito-kicker--accent">Laboratório Técnico de Segurança</span>
          <h2 className="mt-2 font-heading text-xl font-bold text-slate-50">
            Diagnóstico de Rede, Origem e Capacidades — Vito IPTV
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="vito-focus-ring vito-btn-secondary mt-2 px-4 py-2 text-xs"
        >
          <span>Voltar ao Catálogo</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
            Capacidades Detectadas (DevicePort)
          </h3>
          <dl className="mt-3 space-y-1 text-sm text-slate-300">
            <div>Plataforma: <strong className="text-white">{capabilities?.platform ?? 'carregando'}</strong></div>
            <div>Formato: <strong className="text-white">{capabilities?.formFactor ?? '-'}</strong></div>
            <div>Entrada ativa: <strong className="text-white">{inputMode}</strong></div>
            <div>Player nativo Media3: <strong className="text-white">{capabilities?.supportsNativeMedia3 ? 'Sim' : 'Não (Web/HLS.js)'}</strong></div>
            <div>Perfil Low-RAM: <strong className="text-white">{capabilities?.isLowRamDevice ? 'Ativo' : 'Padrão'}</strong></div>
            <div>Origens autorizadas na allowlist: <strong className="text-white">{allowlist.length}</strong></div>
            {capabilities?.androidApiLevel && (
              <div>Android API: <strong className="text-white">{capabilities.androidApiLevel}</strong></div>
            )}
            {capabilities?.webViewMajorVersion && (
              <div>System WebView: <strong className="text-white">v{capabilities.webViewMajorVersion}</strong></div>
            )}
          </dl>
          <button
            type="button"
            onClick={onToggleManualTv}
            className="vito-focus-ring vito-btn-primary mt-4 px-3 py-2 text-xs"
          >
            <span>{capabilities?.manualTvModeEnabled ? 'Desativar Modo TV Manual' : 'Forçar Modo TV (10-Foot)'}</span>
          </button>
        </div>

        <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
            Validador de Política de Origem (HTTPS / Allowlist)
          </h3>
          <div className="mt-3 space-y-2">
            <input
              type="text"
              value={testChannel}
              onChange={(e) => setTestChannel(e.target.value)}
              placeholder="channelId (ex.: tv-camara)"
              className="w-full border border-vito-cyan/35 bg-vito-surface px-3 py-2 font-mono text-xs text-white"
            />
            <input
              type="text"
              value={testUrl}
              onChange={(e) => setTestUrl(e.target.value)}
              placeholder="URL para testar política"
              className="w-full border border-vito-cyan/35 bg-vito-surface px-3 py-2 font-mono text-xs text-white"
            />
            <button
              type="button"
              onClick={runPolicyCheck}
              className="vito-focus-ring vito-btn-primary px-3 py-2 text-xs"
            >
              <span>Validar URL na Política</span>
            </button>
            {guardOutput && (
              <p className="border-l-2 border-vito-cyan bg-vito-surface p-2 font-mono text-xs text-vito-cyan">
                {guardOutput}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 border border-vito-cyan/25 bg-vito-canvas p-4">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
          Validador M3U Isolado (Não promove ao catálogo público)
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Use este painel apenas para inspecionar sintaxe e esquema HTTPS de playlists M3U. Nenhuma entrada é adicionada ao catálogo principal nem habilitada no player.
        </p>
        <textarea
          rows={4}
          value={m3uInput}
          onChange={(e) => setM3uInput(e.target.value)}
          placeholder="#EXTM3U&#10;#EXTINF:-1 group-title=&quot;Teste&quot;,Canal Exemplo&#10;https://cdn.exemplo.com/live.m3u8"
          className="mt-2 w-full border border-vito-cyan/35 bg-vito-surface p-2 font-mono text-xs text-slate-100"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between">
          <button
            type="button"
            onClick={runM3uCheck}
            className="vito-focus-ring vito-btn-secondary px-3 py-2 text-xs"
          >
            <span>Analisar M3U no Sandbox do Lab</span>
          </button>
          {m3uSummary && <span className="mt-2 font-mono text-xs text-vito-cyan">{m3uSummary}</span>}
        </div>
      </div>
    </section>
  );
};
