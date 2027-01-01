# AGENTS.md — Governança Multi-Agente (Vito IPTV)

## Base de desenvolvimento

Inicie toda nova branch de trabalho a partir da versão atual da `main`, a base oficial do projeto.

## Divisão de Fronteiras

- **Codex (`agent/codex/web-full-mvp`):** `apps/web/`, `apps/lab/`, `packages/core/`, `packages/ui-tokens/`, `data/`, lockfile raiz.
- **Gemini (`agent/gemini/android-full-mvp`):** `native/android-capacitor/` (com `package.json` e `package-lock.json` próprios).
- **Jamal:** infraestrutura e curadoria de fontes oficiais e autorizadas.

## Regras Invioláveis

1. Custo adicional obrigatório de R$ 0.
2. Integrar na `main` somente com autorização explícita e após aprovação dos gates. Nunca fazer `force-push`.
3. Nunca alterar a branch de outro agente nem modificar `bootstrap/r01-multiplatform` após a inicialização neutra.
4. Nunca versionar chaves privadas, keystores ou segredos no Git.
5. Nunca criar proxies de mídia ou mecanismos de contorno de DRM/acesso.
6. HTTPS obrigatório em produção; não habilitar cleartext global e não aceitar cabeçalhos HTTP arbitrários vindos do JavaScript.
7. Não ativar workflows no GitHub Actions sem autorização explícita da Central.
