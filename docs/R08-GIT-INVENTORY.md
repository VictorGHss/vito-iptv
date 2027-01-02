# VITO IPTV — R08: Inventário Git, Integração e Prontidão de Release (AGENT-07)

**Data:** 02/01/2027  
**Repositório:** `https://github.com/VictorGHss/vito-iptv`  
**Escopo:** Consolidação do estado remoto, preservação integral do histórico, auditoria de ancestralidade da R07 e mapeamento das branches R08.

> **Segurança Git respeitada:** nenhum push foi executado, a branch `main` não foi avançada (`5c9d168`), nenhuma tag remota foi criada, nenhuma branch remota foi removida, nenhum `force-push` foi realizado e nenhum workflow do GitHub Actions foi ativado.

---

## 1. Estado Remoto Verificado (`origin`)

| Referência | SHA | Status |
| --- | --- | --- |
| `origin/main` | `5c9d168800d3825aa1119901119ecc5d57337463` | Commit inicial independente (preservado intacto; ancestral de `integration/r07-full-mvp` via merge `abe0bcb`) |
| `origin/integration/r07-full-mvp` | `b6fcfc4bcbb3bb4bfcc34b61fc8510aae1bedd9e` | Candidata R07 oficial usada como base exata da R08 |
| `tag v0.6.1` | `04006895147af131b50dc6d292c3ffb9414d787b` | Referência histórica preservada |

### Ancestralidade das Branches Remotas em Relação à R07 (`b6fcfc4b`)

- **Total de branches remotas (excluindo `HEAD`):** 16
- **Total já contido (merged) em `origin/integration/r07-full-mvp`:** **16/16 (100%)**
- **Total não contido (no-merged):** **0**

#### Referências Históricas Recomendadas para Preservar
- `origin/main` (baseline oficial)
- `origin/bootstrap/r01-multiplatform` (regra inviolável de `AGENTS.md`: não modificar)
- `origin/integration/r05-full-mvp`
- `origin/integration/r06-full-mvp` (também marcada pela tag `v0.6.1`)
- `origin/integration/r07-full-mvp` (alvo da tag `v0.7.0` após autorização)
- `tag v0.6.1`

#### Branches Remotas Elegíveis para Limpeza (Somente Após Autorização Explícita + Consolidação da `main`)
Todas abaixo já são ancestrais de `b6fcfc4b` (nenhum commit seria perdido):
- `origin/agent/codex/r04-catalog` (`fecf45d`)
- `origin/agent/codex/r07-mobile-pwa` (`5c01e46`)
- `origin/agent/gemini/android-full-mvp` (`178cc37`)
- `origin/agent/gemini/r03-android-integration` (`d2bfa72`)
- `origin/agent/gemini/r03-catalog-playback` (`af9ddf0`)
- `origin/agent/gemini/r04-android-integration` (`c87a93b`)
- `origin/agent/gemini/r04-iptv-player` (`3a06272`)
- `origin/agent/gemini/r06-channel-availability` (`cfa8008`)
- `origin/agent/gemini/r07-catalog-expansion` (`fed8d94`)
- `origin/agent/gemini/web-full-mvp` (`3804289`)
- `origin/fix/r06-playback` (`9787461`)

---

## 2. Branches Locais R08 (Criadas e Integradas)

Todas as branches R08 derivam de `integration/r07-full-mvp` (`b6fcfc4bcbb3bb4bfcc34b61fc8510aae1bedd9e`) via commit de contratos compartilhados `f60c18c`, integradas com `--no-ff` preservando histórico integral por agente:

| Branch Local | Agente | Commit SHA | Merge SHA em `integration/r08-full-mvp` |
| --- | --- | --- | --- |
| `integration/r08-full-mvp` (contratos Fase 1) | AGENT-01 / Orchestrator | `f60c18c` | — |
| `feat/r08-catalog` | AGENT-04 | `0f4c109` | `8ac4c38` |
| `feat/r08-stremio-addons` | AGENT-03 | `c54df1d` | `8d39a6a` |
| `feat/r08-streaming-ui` | AGENT-02 | `53555eb` | `8804aaa` |
| `feat/r08-android-tv` | AGENT-05 | `0f83c2f` | `7da1029` |
| `integration/r08-full-mvp` (wiring final) | AGENT-07 | `c98d7e2` | — |
| `integration/r08-full-mvp` (QA, MP4, E2E, fixes) | AGENT-06 | `a96fdd3` | — |

Os 4 worktrees temporários (`/home/antigravity/worktrees/feat-r08-*`) são removidos no empacotamento final, preservando intactas todas as branches e commits locais.

---

## 3. Sequência Recomendada Pós-Autorização (Executar Apenas Após Confirmação do Proprietário + Jamal)

### Etapa A — Confirmar deploys externos com Jamal e consolidar R07 na `main` + Tag `v0.7.0`
```bash
# Confirmar previamente com Jamal que nenhum deploy/hook externo será afetado
git fetch --all --tags
git checkout main
git merge --ff-only origin/integration/r07-full-mvp
git tag -a v0.7.0 b6fcfc4bcbb3bb4bfcc34b61fc8510aae1bedd9e -m "Vito IPTV v0.7.0 (R07 baseline)"
git push origin main
git push origin v0.7.0
```

### Etapa B — Publicar Branches R08 (sem tocar em produção nem na `main`)
```bash
git push -u origin \
  feat/r08-catalog \
  feat/r08-stremio-addons \
  feat/r08-streaming-ui \
  feat/r08-android-tv \
  integration/r08-full-mvp
```

### Etapa C — Promoção da R08 (Somente Após Homologação Física + Aprovação)
1. Executar homologação física em iPhone (PWA standalone), smartphone Android, Android TV/Google TV e TV Box 1–2 GB RAM.
2. Após aprovação explícita dos gates e autorização de deploy, integrar `integration/r08-full-mvp` na `main` (fast-forward ou PR sem force-push) e criar tag `v0.8.0`.
3. Opcionalmente, remover branches remotas obsoletas de agentes R03–R07 listadas na Seção 1.

---

## 4. Artefato de Release Candidata

- **Pacote:** `Vito-IPTV-R08-FINAL.zip` (gerado localmente, ignorado pelo `.gitignore`)
- **Commit de código e QA:** `a96fdd3197fed831a411cc2b33db4a43104d9aca`
- **Commit final de documentação/inventário:** registrado em `COMMIT.txt` dentro do `.zip`
- **Deploy em produção:** **NÃO EXECUTADO** (aguarda autorização específica).
