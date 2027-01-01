import React, { useState } from 'react';
import type { ApprovedChannelOrigin, DeviceCapabilities, InputMode } from '../../../packages/platform-ports/src/index.js';
import { parseHttpsM3u, validateStreamUrl } from '../../../packages/core/src/index.js';

interface SecurityLabPanelProps {
  readonly capabilities: DeviceCapabilities | null;
  readonly inputMode: InputMode;
  readonly allowlist: readonly ApprovedChannelOrigin[];
  readonly onToggleManualTv: () => void;
  readonly onImportM3u: (rawText: string) => { accepted: number; rejectedInsecure: number; rejectedInvalid: number };
  readonly onClose: () => void;
}

/**
 * Laboratório Técnico de Segurança (módulo separado da interface principal do player).
 */
export const SecurityLabPanel: React.FC<SecurityLabPanelProps> = ({
  capabilities,
  inputMode,
  allowlist,
  onToggleManualTv,
  onImportM3u,
  onClose,
}) => {
  const [testUrl, setTestUrl] = useState('http://insecure.example.com/live.m3u8');
  const [testChannel, setTestChannel] = useState('rede-minas');
  const [guardOutput, setGuardOutput] = useState<string>('');
  const [m3uInput, setM3uInput] = useState('');
  const [m3uSummary, setM3uSummary] = useState('');

  const runPolicyCheck = () => {
    const res = validateStreamUrl(testChannel, testUrl, allowlist);
    setGuardOutput(
      res.ok
        ? `PERMITIDO — origem aprovada: ${res.origin}`
        : `BLOQUEADO [${res.error.code}] — ${res.error.message}`,
    );
  };

  const runM3uCheck = () => {
    const preview = parseHttpsM3u(m3uInput, 'lab-import');
    if (preview.accepted.length > 0) {
      const stats = onImportM3u(m3uInput);
      setM3uSummary(
        `Importados ${stats.accepted} canais HTTPS. Rejeitados: ${stats.rejectedInsecure} HTTP cleartext, ${stats.rejectedInvalid} inválidos.`,
      );
    } else {
      setM3uSummary(
        `Nenhum canal HTTPS válido encontrado. Rejeitados: ${preview.rejectedInsecureCount} HTTP cleartext, ${preview.rejectedInvalidCount} inválidos.`,
      );
    }
  };

  return (
    <section className="mx-auto max-w-4xl rounded-xl border border-slate-700 bg-vito-surface p-6 text-slate-100">
      <div className="mb-5 flex items-center justify-between border-b border-slate-700 pb-4">
        <div>
          <span className="inline-block rounded bg-sky-600 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
            Laboratório Técnico de Segurança
          </span>
          <h2 className="mt-1 text-xl font-bold text-slate-50">
            Diagnóstico de Rede, Origem e Capacidades — Vito IPTV
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="vito-focus-ring rounded-lg border border-slate-600 bg-vito-elevated px-4 py-2 text-sm font-semibold text-slate-100 hover:border-sky-400"
        >
          Voltar ao Catálogo
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-700 bg-vito-canvas p-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-sky-400">
            Capacidades Detectadas (DevicePort)
          </h3>
          <dl className="mt-3 space-y-1 text-sm text-slate-300">
            <div>Plataforma: <strong className="text-white">{capabilities?.platform ?? 'carregando'}</strong></div>
            <div>Formato: <strong className="text-white">{capabilities?.formFactor ?? '-'}</strong></div>
            <div>Entrada ativa: <strong className="text-white">{inputMode}</strong></div>
            <div>Player nativo Media3: <strong className="text-white">{capabilities?.supportsNativeMedia3 ? 'Sim' : 'Não (Web/HLS.js)'}</strong></div>
            <div>Perfil Low-RAM: <strong className="text-white">{capabilities?.isLowRamDevice ? 'Ativo' : 'Padrão'}</strong></div>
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
            className="vito-focus-ring mt-4 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            {capabilities?.manualTvModeEnabled ? 'Desativar Modo TV Manual' : 'Forçar Modo TV (10-Foot)'}
          </button>
        </div>

        <div className="rounded-lg border border-slate-700 bg-vito-canvas p-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-sky-400">
            Validador de Política de Origem (HTTPS / Allowlist)
          </h3>
          <div className="mt-3 space-y-2">
            <input
              type="text"
              value={testChannel}
              onChange={(e) => setTestChannel(e.target.value)}
              placeholder="channelId (ex.: rede-minas)"
              className="w-full rounded border border-slate-600 bg-vito-surface px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              value={testUrl}
              onChange={(e) => setTestUrl(e.target.value)}
              placeholder="URL para testar política"
              className="w-full rounded border border-slate-600 bg-vito-surface px-3 py-2 text-sm text-white"
            />
            <button
              type="button"
              onClick={runPolicyCheck}
              className="vito-focus-ring rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              Validar URL na Política
            </button>
            {guardOutput && (
              <p className="rounded bg-slate-900 p-2 text-xs font-mono text-sky-300">{guardOutput}</p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-700 bg-vito-canvas p-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-sky-400">
          Validador e Importador M3U (Somente HTTPS)
        </h3>
        <textarea
          rows={4}
          value={m3uInput}
          onChange={(e) => setM3uInput(e.target.value)}
          placeholder="#EXTM3U&#10;#EXTINF:-1 group-title=&quot;Aberta&quot;,Canal Exemplo&#10;https://cdn.exemplo.com/live.m3u8"
          className="mt-2 w-full rounded border border-slate-600 bg-vito-surface p-2 font-mono text-xs text-slate-100"
        />
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={runM3uCheck}
            className="vito-focus-ring rounded-lg border border-sky-500 bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-600"
          >
            Validar e Mesclar Canais HTTPS
          </button>
          {m3uSummary && <span className="text-xs text-slate-300">{m3uSummary}</span>}
        </div>
      </div>
    </section>
  );
};
