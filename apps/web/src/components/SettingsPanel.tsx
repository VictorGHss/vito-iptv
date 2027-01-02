import React, { useState } from 'react';
import type { DeviceCapabilities } from '../../../../packages/platform-ports/src/index.js';

interface SettingsPanelProps {
  readonly capabilities: DeviceCapabilities | null;
  readonly isLowRamEffective: boolean;
  readonly manualLowRam: boolean;
  readonly playableCount: number;
  readonly totalCatalogCount: number;
  readonly historyCount: number;
  readonly favoritesCount: number;
  readonly onToggleManualTv: () => void;
  readonly onToggleManualLowRam: () => void;
  readonly onClearHistory: () => void;
  readonly onClearFavorites: () => void;
  readonly onOpenLab: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  capabilities,
  isLowRamEffective,
  manualLowRam,
  playableCount,
  totalCatalogCount,
  historyCount,
  favoritesCount,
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
    <div className="space-y-6">
      <section className="vito-surface-block p-5">
        <span className="vito-kicker vito-kicker--accent">PREFERÊNCIAS LOCAIS</span>
        <h2 className="mt-2 font-heading text-2xl font-bold uppercase text-white">
          Configurações do Aplicativo
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Modo TV */}
          <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
            <h3 className="font-heading text-base font-bold text-white">Modo TV (10-Foot)</h3>
            <p className="mt-1 font-sans text-xs leading-relaxed text-slate-300">
              Ativa layout com overscan de 5%, alvos grandes e navegação espacial D-pad para TV
              Boxes, Smart TVs e controle remoto.
            </p>
            <p className="mt-2 font-mono text-[11px] text-vito-cyan">
              Status atual:{' '}
              {capabilities?.formFactor === 'tv' ? 'Modo TV ativo' : 'Desktop / Mobile'}
            </p>
            <button
              type="button"
              onClick={onToggleManualTv}
              className="vito-focus-ring vito-btn-primary mt-3 min-h-[40px] px-4 py-2 text-xs"
            >
              <span>
                {capabilities?.manualTvModeEnabled ? 'Desativar Modo TV' : 'Ativar Modo TV'}
              </span>
            </button>
          </div>

          {/* Low-RAM */}
          <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
            <h3 className="font-heading text-base font-bold text-white">
              Perfil Low-RAM &amp; Animações Reduzidas
            </h3>
            <p className="mt-1 font-sans text-xs leading-relaxed text-slate-300">
              Desativa transições de onda, partículas e reduz buffers do player HLS.js para menor
              uso de memória e GPU.
            </p>
            <p className="mt-2 font-mono text-[11px] text-vito-cyan">
              Detecção de hardware: {capabilities?.isLowRamDevice ? 'Low-RAM' : 'Padrão'} • Efetivo:{' '}
              {isLowRamEffective ? 'Ativo' : 'Desativado'}
            </p>
            <button
              type="button"
              onClick={onToggleManualLowRam}
              className="vito-focus-ring vito-btn-secondary mt-3 min-h-[40px] px-4 py-2 text-xs"
            >
              <span>{manualLowRam ? 'Desativar Força Low-RAM' : 'Ativar Economia Low-RAM'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dados locais & Segurança */}
      <section className="vito-surface-block p-5">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-vito-cyan">
          Armazenamento Local &amp; Diagnóstico
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
            <p className="font-heading text-sm font-bold text-white">Histórico Local</p>
            <p className="mt-1 font-mono text-[11px] text-slate-300">
              {historyCount} item(ns) salvo(s)
            </p>
            {confirmClearHistory ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClearHistory(false);
                    setNotice('Histórico local removido com sucesso.');
                  }}
                  className="vito-focus-ring border border-vito-accent bg-vito-accent px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-white"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-[11px]"
                >
                  <span>Não</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearHistory(true)}
                className="vito-focus-ring vito-btn-secondary mt-3 px-3 py-2 text-xs"
              >
                <span>Limpar Histórico</span>
              </button>
            )}
          </div>

          <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
            <p className="font-heading text-sm font-bold text-white">Favoritos</p>
            <p className="mt-1 font-mono text-[11px] text-slate-300">
              {favoritesCount} canal(is)/item(ns)
            </p>
            {confirmClearFavs ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearFavorites();
                    setConfirmClearFavs(false);
                    setNotice('Lista de favoritos limpa.');
                  }}
                  className="vito-focus-ring border border-vito-accent bg-vito-accent px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-white"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearFavs(false)}
                  className="vito-focus-ring vito-btn-secondary px-3 py-1.5 text-[11px]"
                >
                  <span>Não</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearFavs(true)}
                className="vito-focus-ring vito-btn-secondary mt-3 px-3 py-2 text-xs"
              >
                <span>Limpar Favoritos</span>
              </button>
            )}
          </div>

          <div className="border border-vito-cyan/25 bg-vito-canvas p-4">
            <p className="font-heading text-sm font-bold text-white">Laboratório de Segurança</p>
            <p className="mt-1 font-mono text-[11px] text-slate-300">
              Diagnóstico HTTPS, allowlist e capacidades (?lab=1)
            </p>
            <button
              type="button"
              onClick={onOpenLab}
              className="vito-focus-ring vito-btn-primary mt-3 px-3 py-2 text-xs"
            >
              <span>Abrir Security Lab</span>
            </button>
          </div>
        </div>

        {notice && (
          <p className="mt-3 border-l-4 border-vito-cyan bg-vito-canvas px-3 py-2 font-mono text-xs text-vito-cyan">
            {notice}
          </p>
        )}
      </section>

      {/* Transparência honestidade */}
      <section className="vito-surface-block p-5">
        <span className="vito-kicker !text-[10px]">TRANSPARÊNCIA &amp; STATUS</span>
        <h3 className="mt-2 font-heading text-lg font-bold text-white">
          Catálogo vs. Reprodução Real e Homologação
        </h3>
        <ul className="mt-3 space-y-2 font-sans text-sm leading-relaxed text-slate-300">
          <li>
            • <strong className="text-white">Reproduzíveis no App ({playableCount.toLocaleString('pt-BR')}):</strong>{' '}
            canais com stream HTTPS autorizado no catálogo integrado, playlists particulares
            importadas pelo usuário ou addons ativos com streams HTTPS públicos.
          </li>
          <li>
            • <strong className="text-white">Total Catalogado ({totalCatalogCount.toLocaleString('pt-BR')}):</strong>{' '}
            soma dos metadados públicos (inclui canais de assinatura, portais externos oficiais,
            em revisão e indisponíveis — não equivale ao total de sinais reproduzíveis).
          </li>
          <li>
            • <strong className="text-white">Verificação automatizada vs. homologação física:</strong>{' '}
            testes unitários e fixtures locais validam o player, filtros HTTPS/anti-SSRF e navegação.
            A disponibilidade contínua de emissoras remotas depende de CORS/restrições geográficas,
            e a homologação final em hardware físico (Android TV, TV Box e iOS Safari standalone)
            deve ser registrada separadamente.
          </li>
        </ul>
      </section>
    </div>
  );
};
