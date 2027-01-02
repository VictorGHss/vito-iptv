import React, { useState } from 'react';
import type { InstalledAddonRecord } from '../../../../packages/platform-ports/src/index.js';
import { getAddonAdapterBundle } from '../adapters/addonAdapter.js';

interface AddonManagerPanelProps {
  readonly installedAddons: readonly InstalledAddonRecord[];
  readonly fixtureEnabled: boolean;
  readonly catalogLoading: boolean;
  readonly onInstallAddon: (record: InstalledAddonRecord) => void;
  readonly onToggleAddon: (addonId: string, enabled: boolean) => void;
  readonly onRemoveAddon: (addonId: string) => void;
  readonly onToggleFixture: (enabled: boolean) => void;
  readonly onRefreshCatalogs: () => void;
}

export const AddonManagerPanel: React.FC<AddonManagerPanelProps> = ({
  installedAddons,
  fixtureEnabled,
  catalogLoading,
  onInstallAddon,
  onToggleAddon,
  onRemoveAddon,
  onToggleFixture,
  onRefreshCatalogs,
}) => {
  const addonBundle = getAddonAdapterBundle();
  const [manifestUrl, setManifestUrl] = useState('');
  const [authorizedConsent, setAuthorizedConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!authorizedConsent) {
      setFeedback({
        kind: 'err',
        text: 'Confirme que possui autorização para acessar os conteúdos deste addon antes de instalar.',
      });
      return;
    }

    const normalized = addonBundle.normalizeManifestUrl(manifestUrl);
    if (!normalized.ok) {
      setFeedback({ kind: 'err', text: `[${normalized.error.code}] ${normalized.error.message}` });
      return;
    }

    setBusy(true);
    try {
      const manifest = await addonBundle.port.fetchManifest(normalized.manifestUrl);
      const now = new Date().toISOString();
      const record: InstalledAddonRecord = {
        id: manifest.id,
        manifestUrl: normalized.manifestUrl,
        baseUrl: normalized.baseUrl,
        manifest,
        enabled: true,
        installedAt: now,
        userAuthorizedAt: now,
      };
      onInstallAddon(record);
      setManifestUrl('');
      setAuthorizedConsent(false);
      setFeedback({
        kind: 'ok',
        text: `Addon "${manifest.name}" v${manifest.version} instalado e ativado localmente.`,
      });
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : 'NETWORK_ERROR';
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Falha ao validar manifesto do addon.';
      setFeedback({ kind: 'err', text: `[${code}] ${message}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner transparente de compatibilidade */}
      <section className="vito-surface-block p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vito-cyan/20 pb-3">
          <div>
            <span className="vito-kicker vito-kicker--accent">PROTOCOLO STREMIO • HTTP JSON</span>
            <h2 className="mt-2 font-heading text-2xl font-bold uppercase text-white">
              Gerenciador de Addons
            </h2>
            <p className="mt-1 max-w-3xl font-sans text-sm leading-relaxed text-slate-300">
              O Vito IPTV implementa compatibilidade estrutural com o protocolo HTTP JSON de addons
              (manifest, catalog, meta e stream). O app não fornece nem endossa streams não
              autorizados: apenas URLs HTTPS públicas são permitidas; P2P/magnet, hosts locais
              (anti-SSRF) e cabeçalhos spoofados são automaticamente bloqueados.
            </p>
          </div>
          <button
            type="button"
            disabled={catalogLoading}
            onClick={onRefreshCatalogs}
            className="vito-focus-ring vito-btn-secondary px-3 py-2 text-xs"
          >
            <span>{catalogLoading ? 'Atualizando...' : 'Recarregar Catálogos'}</span>
          </button>
        </div>

        {/* Toggle do catálogo QA local */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-vito-cyan/35 bg-vito-canvas p-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="vito-kicker !text-[10px]">EXEMPLO LOCAL QA</span>
              <h3 className="font-heading text-base font-bold text-white">
                Catálogo Público QA (Domínio Público / Referência)
              </h3>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-300">
              Ative para explorar imediatamente Filme, Série (2 temporadas) e Anime de demonstração
              usando apenas fluxo HLS QA aprovado e exemplos de bloqueio de segurança.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={fixtureEnabled}
            onClick={() => onToggleFixture(!fixtureEnabled)}
            className={`vito-focus-ring min-h-[42px] px-4 py-2 text-xs ${
              fixtureEnabled ? 'vito-btn-primary' : 'vito-btn-secondary'
            }`}
          >
            <span>{fixtureEnabled ? 'Desativar Exemplo QA' : 'Ativar Exemplo QA'}</span>
          </button>
        </div>
      </section>

      {/* Formulário de instalação */}
      <section className="vito-surface-block p-5">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
          Instalar Addon Remoto (HTTPS ou stremio://)
        </h3>
        <form onSubmit={handleInstall} className="mt-3 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label="URL do manifest.json do addon"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="https://addon.exemplo-autorizado.com/manifest.json ou stremio://..."
              className="vito-focus-ring flex-1 border border-vito-cyan/40 bg-vito-canvas px-3 py-2.5 font-mono text-xs text-white placeholder-slate-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="vito-focus-ring vito-btn-primary min-h-[42px] px-5 py-2 text-xs"
            >
              <span>{busy ? 'Validando...' : 'Instalar Addon'}</span>
            </button>
          </div>

          <label className="flex items-start gap-2 font-mono text-xs text-slate-200">
            <input
              type="checkbox"
              checked={authorizedConsent}
              onChange={(e) => setAuthorizedConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Confirmo possuir autorização para acessar este addon e declaro responsabilidade pelas
              fontes externas conectadas neste dispositivo.
            </span>
          </label>
        </form>

        {feedback && (
          <div
            role="status"
            className={`mt-3 border-l-4 px-3 py-2 font-mono text-xs ${
              feedback.kind === 'ok'
                ? 'border-vito-cyan bg-vito-canvas text-vito-cyan'
                : 'border-vito-accent bg-red-950/85 text-red-100'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>

      {/* Lista de addons instalados */}
      <section className="vito-surface-block p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
            Addons Conectados ({installedAddons.length})
          </h3>
        </div>

        {installedAddons.length === 0 ? (
          <p className="border border-vito-cyan/20 bg-vito-canvas p-4 font-mono text-xs text-slate-300">
            Nenhum addon ativo ainda. Ative o &ldquo;Catálogo Público QA&rdquo; acima ou instale um
            addon HTTPS autorizado.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {installedAddons.map((addon) => {
              const resourceNames = addon.manifest.resources.map((r) =>
                typeof r === 'string' ? r : r.name,
              );
              return (
                <article
                  key={addon.id}
                  className={`border p-4 ${
                    addon.enabled
                      ? 'border-vito-cyan/45 bg-vito-canvas'
                      : 'border-slate-700 bg-vito-canvas/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`vito-kicker !text-[10px] ${
                            addon.enabled ? 'vito-kicker--accent' : ''
                          }`}
                        >
                          {addon.isFixture ? 'FIXTURE QA' : addon.enabled ? 'ATIVO' : 'DESATIVADO'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          v{addon.manifest.version}
                        </span>
                      </div>
                      <h4 className="mt-2 font-heading text-lg font-bold text-white">
                        {addon.manifest.name}
                      </h4>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-slate-400">
                        {addon.id}
                      </p>
                    </div>
                  </div>

                  {addon.manifest.description && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-300">
                      {addon.manifest.description}
                    </p>
                  )}

                  <div className="mt-3 space-y-1.5 font-mono text-[11px]">
                    <div>
                      <span className="text-vito-cyan">Tipos:</span>{' '}
                      <span className="text-slate-200">
                        {addon.manifest.types.join(', ') || 'nenhum'}
                      </span>
                    </div>
                    <div>
                      <span className="text-vito-cyan">Recursos:</span>{' '}
                      <span className="text-slate-200">{resourceNames.join(', ') || 'nenhum'}</span>
                    </div>
                    <div>
                      <span className="text-vito-cyan">Catálogos:</span>{' '}
                      <span className="text-slate-200">
                        {addon.manifest.catalogs
                          .map((c) => `${c.name ?? c.id} (${c.type})`)
                          .join(', ') || 'nenhum'}
                      </span>
                    </div>
                  </div>

                  {addon.lastError && (
                    <p className="mt-2 border-l-2 border-vito-accent bg-red-950/70 px-2 py-1 font-mono text-[11px] text-red-100">
                      [{addon.lastError.code}] {addon.lastError.message}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        addon.isFixture
                          ? onToggleFixture(!addon.enabled)
                          : onToggleAddon(addon.id, !addon.enabled)
                      }
                      className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <span>{addon.enabled ? 'Desativar' : 'Ativar'}</span>
                    </button>
                    {!addon.isFixture && (
                      <button
                        type="button"
                        onClick={() => onRemoveAddon(addon.id)}
                        className="vito-focus-ring border border-vito-accent/60 bg-red-950/50 px-3 py-1.5 font-mono text-xs font-bold uppercase text-red-100 hover:bg-vito-accent hover:text-white"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
