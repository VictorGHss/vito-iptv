# R01 — Divisão de Responsabilidades (Codex, Gemini e Jamal)

| Frente | Responsável | Branch / Escopo | Fronteira de Arquivos |
| :--- | :--- | :--- | :--- |
| Fundação Web, Catálogo, PWA e Lab | **Codex** | `agent/codex/web-full-mvp` | `apps/web/`, `apps/lab/`, `packages/core/`, `packages/ui-tokens/`, `data/`, `package-lock.json` raiz |
| Camada Nativa Android, TV Box e Media3 | **Gemini** | `agent/gemini/android-full-mvp` | `native/android-capacitor/` (package.json e lockfile próprios) |
| Infraestrutura e Curadoria de Fontes | **Jamal** | Infra / Fontes Oficiais | Cloudflare Workers Static Assets Free e lista de streams autorizados |
| Contratos Hexagonais Compartilhados | **Baseline Neutra** | `bootstrap/r01-multiplatform` | `packages/platform-ports/`, `docs/`, `README.md`, `AGENTS.md` |

## Regra de Alteração de Contratos

Após a publicação da baseline `bootstrap/r01-multiplatform`, nenhum agente deve introduzir divergências silenciosas em `packages/platform-ports/`. Qualquer ajuste necessário deve ser registrado como proposta formal de evolução para integração pela Central.
