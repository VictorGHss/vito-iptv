import React, { useState } from 'react';
import type { CatalogRegionScope } from '../../../../packages/core/src/index.js';
import type { DeviceCapabilities } from '../../../../packages/platform-ports/src/index.js';
import { ChevronDownIcon, GlobeIcon, TvIcon } from './SectionIcons.js';

interface SettingsPanelProps {
  readonly capabilities: DeviceCapabilities | null;
  readonly isLowRamEffective: boolean;
  readonly manualLowRam: boolean;
  readonly playableCount: number;
  readonly totalCatalogCount: number;
  readonly historyCount: number;
  readonly favoritesCount: number;
  readonly regionScope?: CatalogRegionScope;
  readonly onChangeRegionScope?: (scope: CatalogRegionScope) => void;
  readonly onToggleManualTv: () => void;
  readonly onToggleManualLowRam: () => void;
  readonly onClearHistory: () => void;
  readonly onClearFavorites: () => void;
  readonly onOpenLab: () => void;
}

const REGION_OPTIONS: readonly { id: CatalogRegionScope; label: string; desc: string }[] = [
  { id: 'br_pt', label: 'Brasil / PT', desc: 'Prioriza canais brasileiros e em português' },
  { id: 'international', label: 'Internacional', desc: 'Destaca emissoras globais fora do Brasil' },
  { id: 'all', label: 'Todos', desc: 'Exibe todo o catálogo sem filtro regional' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  capabilities,
  isLowRamEffective,
  manualLowRam,
  playableCount,
  totalCatalogCount,
  historyCount,
  favoritesCount,
  regionScope,
  onChangeRegionScope,
  onToggleManualTv,
  onToggleManualLowRam,
  onClearHistory,
  onClearFavorites,
  onOpenLab,
}) => {
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmClearFavs, setConfirmClearFavs] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <section className="vito-surface-block p-5 sm:p-6">
        <h2 className="font-heading text-2xl font-bold tracking-tight text-white">
          Configurações do Aplicativo
        </h2>
        <p className="mt-1 text-sm text-[#9cb4d4]">
          Preferências salvas apenas neste dispositivo.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Região (opcional — aparece quando integrado pelo App) */}
          {regionScope && onChangeRegionScope && (
            <div className="rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] p-4 md:col-span-2">
              <div className="flex items-center gap-2">
                <GlobeIcon className="h-4 w-4 text-[#38bdf8]" />
                <h3 className="font-heading text-base font-semibold text-white">
                  Preferência regional do catálogo
                </h3>
              </div>
              <p className="mt-1 text-xs text-[#9cb4d4]">
                Define a ordem e o escopo padrão exibidos na Home e na TV ao Vivo.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {REGION_OPTIONS.map((opt) => {
                  const selected = regionScope === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        onChangeRegionScope(opt.id);
                        setNotice(`Escopo regional alterado para ${opt.label}.`);
                      }}
                      className={`vito-focus-ring rounded-xl border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[#38bdf8]/55 bg-[#0e7cff]/20 text-white'
                          : 'border-[rgba(148,184,232,0.12)] bg-[#0b1629] text-[#c7d7eb] hover:bg-[#122340]'
                      }`}
                    >
                      <div className="text-sm font-semibold">{opt.label}</div>
                      <div className="mt-0.5 text-xs text-[#8ea7c7]">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Modo TV */}
          <div className="rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] p-4">
            <div className="flex items-center gap-2">
              <TvIcon className="h-4 w-4 text-[#38bdf8]" />
              <h3 className="font-heading text-base font-semibold text-white">Modo TV (10-Foot)</h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9cb4d4]">
              Ativa layout com overscan de 5%, alvos maiores e navegação D-pad para TV Boxes, Smart
              TVs e controle remoto.
            </p>
            <p className="mt-2 text-xs font-medium text-[#38bdf8]">
              {capabilities?.formFactor === 'tv' ? 'Modo TV ativo' : 'Modo Desktop / Mobile'}
            </p>
            <button
              type="button"
              onClick={onToggleManualTv}
              className="vito-focus-ring vito-btn-primary mt-3 min-h-[40px] px-4 text-xs"
            >
              <span>
                {capabilities?.manualTvModeEnabled ? 'Desativar Modo TV' : 'Ativar Modo TV'}
              </span>
            </button>
          </div>

          {/* Low-RAM */}
          <div className="rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] p-4">
            <h3 className="font-heading text-base font-semibold text-white">
              Economia de memória e animações
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9cb4d4]">
              Reduz transições visuais e buffers do player HLS para melhorar fluidez em celulares
              modestos e TV Boxes de baixa RAM.
            </p>
            <p className="mt-2 text-xs font-medium text-[#38bdf8]">
              Perfil efetivo: {isLowRamEffective ? 'Econômico ativo' : 'Padrão'}
            </p>
            <button
              type="button"
              onClick={onToggleManualLowRam}
              className="vito-focus-ring vito-btn-secondary mt-3 min-h-[40px] px-4 text-xs"
            >
              <span>{manualLowRam ? 'Desativar economia manual' : 'Ativar economia'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dados locais & resumo do catálogo */}
      <section className="vito-surface-block p-5 sm:p-6">
        <h3 className="font-heading text-lg font-semibold text-white">Dados locais e catálogo</h3>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="vito-stat-card p-3.5">
            <div className="text-xs text-[#8ea7c7]">Reproduzíveis</div>
            <div className="mt-1 font-heading text-2xl font-bold text-[#38bdf8]">
              {playableCount.toLocaleString('pt-BR')}
            </div>
          </div>
          <div className="vito-stat-card p-3.5">
            <div className="text-xs text-[#8ea7c7]">Catalogados</div>
            <div className="mt-1 font-heading text-2xl font-bold text-white">
              {totalCatalogCount.toLocaleString('pt-BR')}
            </div>
          </div>
          <div className="vito-stat-card p-3.5">
            <div className="text-xs text-[#8ea7c7]">Histórico</div>
            <div className="mt-1 font-heading text-2xl font-bold text-white">{historyCount}</div>
          </div>
          <div className="vito-stat-card p-3.5">
            <div className="text-xs text-[#8ea7c7]">Favoritos</div>
            <div className="mt-1 font-heading text-2xl font-bold text-white">{favoritesCount}</div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] p-4">
            <div>
              <p className="font-heading text-sm font-semibold text-white">Histórico local</p>
              <p className="text-xs text-[#8ea7c7]">{historyCount} item(ns) salvo(s)</p>
            </div>
            {confirmClearHistory ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClearHistory(false);
                    setNotice('Histórico local removido.');
                  }}
                  className="vito-focus-ring rounded-xl bg-[#ff2e54] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearHistory(true)}
                className="vito-focus-ring vito-btn-secondary px-3.5 py-2 text-xs"
              >
                Limpar histórico
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(148,184,232,0.12)] bg-[#081324] p-4">
            <div>
              <p className="font-heading text-sm font-semibold text-white">Favoritos</p>
              <p className="text-xs text-[#8ea7c7]">{favoritesCount} item(ns) salvo(s)</p>
            </div>
            {confirmClearFavs ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearFavorites();
                    setConfirmClearFavs(false);
                    setNotice('Favoritos removidos.');
                  }}
                  className="vito-focus-ring rounded-xl bg-[#ff2e54] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearFavs(false)}
                  className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearFavs(true)}
                className="vito-focus-ring vito-btn-secondary px-3.5 py-2 text-xs"
              >
                Limpar favoritos
              </button>
            )}
          </div>
        </div>

        {notice && (
          <p className="mt-4 rounded-xl border border-[#38bdf8]/30 bg-[#0e2240] px-3.5 py-2.5 text-xs font-medium text-[#cbe6ff]">
            {notice}
          </p>
        )}
      </section>

      {/* Diagnóstico técnico recolhível */}
      <details className="vito-details vito-surface-block">
        <summary className="vito-focus-ring flex items-center justify-between rounded-2xl px-5 py-4 text-sm font-semibold text-[#d7e2f0] hover:text-white">
          <span>Diagnóstico técnico e transparência</span>
          <ChevronDownIcon className="h-4 w-4 text-[#8ea7c7]" />
        </summary>
        <div className="space-y-4 border-t border-[rgba(148,184,232,0.12)] px-5 py-4">
          <div className="grid grid-cols-1 gap-2 rounded-xl bg-[#081324] p-3.5 font-mono text-xs text-[#b9cde6] sm:grid-cols-2">
            <div>
              <strong className="text-[#38bdf8]">Form factor:</strong>{' '}
              {capabilities?.formFactor ?? 'desconhecido'}
            </div>
            <div>
              <strong className="text-[#38bdf8]">Entrada primária:</strong>{' '}
              {capabilities?.primaryInput ?? 'pointer'}
            </div>
            <div>
              <strong className="text-[#38bdf8]">Low-RAM hardware:</strong>{' '}
              {capabilities?.isLowRamDevice ? 'sim' : 'não'}
            </div>
            <div>
              <strong className="text-[#38bdf8]">Manual TV mode:</strong>{' '}
              {capabilities?.manualTvModeEnabled ? 'sim' : 'não'}
            </div>
          </div>

          <ul className="space-y-2 text-sm leading-relaxed text-[#9cb4d4]">
            <li>
              <strong className="text-white">
                Reproduzíveis ({playableCount.toLocaleString('pt-BR')}):
              </strong>{' '}
              canais com stream HTTPS autorizado no catálogo integrado, playlists particulares
              importadas pelo usuário ou addons ativos com streams HTTPS públicos.
            </li>
            <li>
              <strong className="text-white">
                Total catalogado ({totalCatalogCount.toLocaleString('pt-BR')}):
              </strong>{' '}
              metadados públicos totais (inclui canais por assinatura, portais externos oficiais,
              em revisão e indisponíveis).
            </li>
            <li>
              A disponibilidade contínua de emissoras remotas depende de CORS, CDN e restrições
              geográficas da própria emissora.
            </li>
          </ul>

          <div>
            <button
              type="button"
              onClick={onOpenLab}
              className="vito-focus-ring vito-btn-secondary px-4 py-2 text-xs"
            >
              <span>Abrir Laboratório de Segurança</span>
            </button>
          </div>
        </div>
      </details>
    </div>
  );
};
