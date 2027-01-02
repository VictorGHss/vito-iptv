import React, { useMemo, useState } from 'react';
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

const COMPAT_BADGE_LABELS: Record<string, { text: string; className: string }> = {
  compatible: {
    text: 'Compatível',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  partial: {
    text: 'Apenas HTTPS',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  },
  blocked: {
    text: 'Bloqueado',
    className: 'border-rose-500/30 bg-rose-500/10 text-rose-200',
  },
  origin_dependent: {
    text: 'Depende do CORS',
    className: 'border-slate-600/50 bg-slate-800/70 text-slate-300',
  },
};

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
  const addonBundle = useMemo(() => getAddonAdapterBundle(), []);
  const [manifestUrl, setManifestUrl] = useState('');
  const [authorizedConsent, setAuthorizedConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showProtocolDetails, setShowProtocolDetails] = useState(false);
  const [showQaTools, setShowQaTools] = useState(fixtureEnabled);

  const cinemetaPreset = useMemo(
    () => addonBundle.officialPresets.find((p) => p.id === 'com.linvo.cinemeta') ?? null,
    [addonBundle.officialPresets],
  );
  const activeAuthorizedSources = useMemo(
    () => addonBundle.authorizedSources,
    [addonBundle.authorizedSources],
  );
  const fenixRef = addonBundle.protocolReferences[0] ?? null;

  const isPresetInstalled = (presetId: string) =>
    installedAddons.some((addon) => addon.id === presetId);

  const handlePrefillPreset = (url: string, label: string) => {
    setManifestUrl(url);
    setAuthorizedConsent(false);
    setFeedback({
      kind: 'ok',
      text: `Endereço de ${label} preenchido. Marque a caixa de consentimento para instalar.`,
    });
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!authorizedConsent) {
      setFeedback({
        kind: 'err',
        text: 'Confirme que possui autorização para conectar este addon antes de continuar.',
      });
      return;
    }

    const normalized = addonBundle.normalizeManifestUrl(manifestUrl);
    if (!normalized.ok) {
      setFeedback({
        kind: 'err',
        text: normalized.error.message,
      });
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
        text: `Addon "${manifest.name}" (v${manifest.version}) instalado e ativado neste dispositivo.`,
      });
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Não foi possível validar o manifesto do addon.';
      setFeedback({ kind: 'err', text: message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Cabeçalho e formulário principal */}
      <section className="rounded-2xl border border-slate-700/50 bg-slate-900/90 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-xs font-medium text-cyan-200">
              Addons e metadados
            </span>
            <h2 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-white">
              Gerenciador de addons
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-300">
              Conecte addons compatíveis com o protocolo HTTP JSON do Stremio via HTTPS. Por
              segurança, o app aceita apenas URLs HTTPS públicas e bloqueia P2P/torrent, hosts
              locais e cabeçalhos arbitrários.
            </p>
          </div>
          <button
            type="button"
            disabled={catalogLoading}
            onClick={onRefreshCatalogs}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800/80 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-slate-500 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400 disabled:opacity-60"
          >
            {catalogLoading ? 'Atualizando...' : 'Atualizar catálogos'}
          </button>
        </div>

        <form onSubmit={handleInstall} className="mt-5 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              aria-label="URL do manifest.json do addon"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="https://exemplo.com/manifest.json ou stremio://..."
              className="min-h-[46px] flex-1 rounded-xl border border-slate-700/60 bg-slate-950/80 px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-300 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:opacity-60"
            >
              {busy ? 'Validando...' : 'Adicionar addon'}
            </button>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-300">
            <input
              type="checkbox"
              checked={authorizedConsent}
              onChange={(e) => setAuthorizedConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-400 focus:ring-cyan-400"
            />
            <span>
              Confirmo que possuo autorização para acessar este addon e assumo responsabilidade pelas
              fontes externas conectadas neste dispositivo.
            </span>
          </label>
        </form>

        {/* Sugestão rápida opcional de metadados oficiais */}
        {cinemetaPreset && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/50 bg-slate-950/60 p-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white">{cinemetaPreset.name}</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Catálogo e sinopses oficiais (sem streams). Requer consentimento explícito para
                instalar.
              </p>
            </div>
            {isPresetInstalled(cinemetaPreset.id) ? (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                Instalado
              </span>
            ) : (
              <button
                type="button"
                onClick={() => handlePrefillPreset(cinemetaPreset.manifestUrl, cinemetaPreset.name)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-400/10 px-3.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-400/20 focus:outline-none focus:ring-2 focus:ring-cyan-400"
              >
                Usar Cinemeta
              </button>
            )}
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
              feedback.kind === 'ok'
                ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-100'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-100'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>

      {/* Addons conectados */}
      <section className="rounded-2xl border border-slate-700/50 bg-slate-900/90 p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-heading text-lg font-semibold text-white">
            Addons conectados
            <span className="ml-2 text-sm font-normal text-slate-400">
              ({installedAddons.length})
            </span>
          </h3>
        </div>

        {installedAddons.length === 0 ? (
          <div className="rounded-xl border border-slate-700/40 bg-slate-950/60 p-5 text-sm text-slate-300">
            Nenhum addon externo instalado ainda. O catálogo VOD aberto (Domínio Público e CC-BY)
            funciona independentemente, sem necessidade de instalar extensões.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {installedAddons.map((addon) => {
              const resourceNames = addon.manifest.resources.map((r) =>
                typeof r === 'string' ? r : r.name,
              );
              return (
                <article
                  key={addon.id}
                  className={`rounded-xl border p-4 transition ${
                    addon.enabled
                      ? 'border-slate-600/60 bg-slate-950/80'
                      : 'border-slate-800 bg-slate-950/40 opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            addon.isFixture
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                              : addon.enabled
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : 'border-slate-600/50 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {addon.isFixture
                            ? 'Exemplo QA'
                            : addon.enabled
                              ? 'Ativo'
                              : 'Desativado'}
                        </span>
                        <span className="text-xs text-slate-400">v{addon.manifest.version}</span>
                      </div>
                      <h4 className="mt-2 font-heading text-base font-semibold text-white">
                        {addon.manifest.name}
                      </h4>
                      <p className="mt-0.5 truncate text-xs text-slate-400">{addon.id}</p>
                    </div>
                  </div>

                  {addon.manifest.description && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
                      {addon.manifest.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-slate-300">
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-slate-300">
                      Tipos: {addon.manifest.types.join(', ') || 'nenhum'}
                    </span>
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-slate-300">
                      Recursos: {resourceNames.join(', ') || 'nenhum'}
                    </span>
                  </div>

                  {addon.lastError && (
                    <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
                      {addon.lastError.message}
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
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800/80 px-3.5 py-1.5 text-xs font-medium text-white transition hover:border-slate-500 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                    >
                      {addon.enabled ? 'Desativar' : 'Ativar'}
                    </button>
                    {!addon.isFixture && (
                      <button
                        type="button"
                        onClick={() => onRemoveAddon(addon.id)}
                        className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 focus:outline-none focus:ring-2 focus:ring-rose-400"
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

      {/* Nota colapsável de fontes autorizadas e compatibilidade FenixFlix */}
      <section className="rounded-2xl border border-slate-700/50 bg-slate-900/90">
        <button
          type="button"
          aria-expanded={showProtocolDetails}
          onClick={() => setShowProtocolDetails((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <div>
            <h3 className="font-heading text-base font-semibold text-white">
              Fontes autorizadas e compatibilidade de protocolo
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Transparência sobre provedores oficiais, presets de metadados e referência estrutural
              (FenixFlix).
            </p>
          </div>
          <span className="shrink-0 rounded-lg border border-slate-700/60 bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
            {showProtocolDetails ? 'Ocultar' : 'Ver detalhes'}
          </span>
        </button>

        {showProtocolDetails && (
          <div className="space-y-5 border-t border-slate-700/50 px-5 py-5 text-sm">
            <div>
              <h4 className="font-heading text-sm font-semibold text-emerald-300">
                Com permissão comprovada (integrados ou presets oficiais)
              </h4>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {activeAuthorizedSources.map((src) => (
                  <div
                    key={src.id}
                    className="rounded-xl border border-slate-700/40 bg-slate-950/70 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-white">{src.name}</span>
                      <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                        {src.integratedStatus === 'active' ? 'Ativo' : 'Opcional'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-cyan-200/90">{src.licenseSummary}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{src.notes}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {addonBundle.officialPresets
                  .filter((p) => p.id !== 'com.linvo.cinemeta')
                  .map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isPresetInstalled(preset.id)}
                      onClick={() => handlePrefillPreset(preset.manifestUrl, preset.name)}
                      className="rounded-xl border border-slate-700/60 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 disabled:opacity-50"
                    >
                      {isPresetInstalled(preset.id)
                        ? `${preset.name} (instalado)`
                        : `Preencher ${preset.name}`}
                    </button>
                  ))}
              </div>
            </div>

            {fenixRef && (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-heading text-sm font-semibold text-amber-200">
                    Apenas referência estrutural de protocolo — {fenixRef.name} (v{fenixRef.version})
                  </h4>
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                    Não embutido
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">{fenixRef.summary}</p>
                <div className="mt-3 space-y-2">
                  {fenixRef.technicalMatrix.map((row) => {
                    const badge = COMPAT_BADGE_LABELS[row.compatibility] ?? {
                      text: row.compatibility,
                      className: 'border-slate-600/50 bg-slate-800 text-slate-300',
                    };
                    return (
                      <div
                        key={row.feature}
                        className="flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white">{row.feature}</p>
                          <p className="text-[11px] text-slate-400">{row.detail}</p>
                        </div>
                        <span
                          className={`shrink-0 self-start rounded-full border px-2 py-0.5 text-[11px] font-medium sm:self-center ${badge.className}`}
                        >
                          {badge.text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Opções opcionais de QA (desligado por padrão) */}
      <section className="rounded-2xl border border-slate-800 bg-slate-950/60">
        <button
          type="button"
          aria-expanded={showQaTools}
          onClick={() => setShowQaTools((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-xs font-medium text-slate-400 hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <span>Opções de teste (fixture QA local)</span>
          <span>{showQaTools ? 'Ocultar' : 'Mostrar'}</span>
        </button>

        {showQaTools && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-200">
                Catálogo de demonstração QA (opcional)
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Desativado por padrão. Ative apenas se quiser inspecionar itens sintéticos de teste
                técnico do motor Stremio.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={fixtureEnabled}
              onClick={() => onToggleFixture(!fixtureEnabled)}
              className={`inline-flex min-h-[40px] items-center justify-center rounded-xl px-4 py-2 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-cyan-400 ${
                fixtureEnabled
                  ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                  : 'border border-slate-700/60 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {fixtureEnabled ? 'Desativar exemplo QA' : 'Ativar exemplo QA'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
