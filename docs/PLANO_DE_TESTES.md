# Plano e Relatório Consolidado de Testes — `GCB-IA-TEST-001`

> Criado por usuário de negócio — sem suporte formal de Tecnologia. Todas as execuções foram realizadas em **ambiente local e Firebase Emulator Suite (`demo-devlife`)**, sem dados reais de colaboradores ou da empresa.

- **ID do Documento:** `GCB-IA-TEST-001`
- **Plano Vinculado:** [`PLANO.md`](./PLANO.md) (`GCB-IA-PLAN-001` — Passos 0 a 5)
- **Repositório / Branch:** `devlife-learning-hub` (`dev`)
- **Data da Consolidação:** `2026-12-29`
- **Agentes Envolvidos:** `Conductor`, `Vector` (execução dos 5 gates e suítes SSR/E2E) e `Critic` (auditoria independente somente leitura — parecer `APROVADO`)
- **Ambiente de Validação:** Linux · Node.js `v24.24.0` · OpenJDK `25` · Vite `8.3.4` · Firebase Emulator Suite (`Auth 9099`, `Firestore 8080`, projeto `demo-devlife`) · Chromium Headless (`1280×900`, `360×800` e contratos `320px`)

---

## 1. Casos Funcionais Validados (Passos 0 a 4)

| ID | Escopo / Rota | Caso de Teste Funcional | Evidência / Script Automatizado | Status |
|---|---|---|---|---|
| `FT-01` | Global (`.skip-link` em `MainLayout.tsx`) | Link **"Pular para o conteúdo"** permanece invisível por `clip-path: inset(50%)` sem transição fantasma na saída, surge em `:focus-visible` e transfere o foco para `#main-content` ao clicar/`Enter` sem poluir `location.hash` e sem exibir outline espúrio no `<main>`. | `scripts/accessibilityFocus.test.mjs`, `scripts/auditBatch3Regressions.test.mjs` | `OK` |
| `FT-02` | `/` (`Home.tsx`, `MetroMapPreview.tsx`, `KnowledgeAreaCard.tsx`) | Página **Início** exibe cabeçalho limpo sem busca duplicada, Hero com próxima aula/progresso, grid `.home-toolkit` em 3 colunas nomeada por `<h2 id="home-toolkit-title">`, cards de áreas com estados semânticos `data-state` e `MetroMapPreview` sincronizado ao `activeCourse.id`. | `scripts/homeExperience.test.mjs`, `scripts/courseIdConsistency.test.mjs` | `OK` |
| `FT-03` | `/drill-cards` (`DrillCardsView.tsx`) | **Fichas de Treino** empilham frente e verso em CSS Grid fluido (`grid-area: 1 / 1 / 2 / 2`), permitindo expansão natural do verso com `JavaPlaygroundConsole` aberto; suportam barra de progresso da sessão (`Ficha X de N`), alternador `Modo Foco ↔ Visão Geral`, busca rápida (`/`), contadores por categoria (`dominadas/total`), desfazer domínio e atalhos `←`, `→`, `Espaço`, `F` e `M`. | `scripts/drillCardsExperience.test.mjs`, `scripts/auditBatch3Regressions.test.mjs` | `OK` |
| `FT-04` | `/incidents` (`IncidentLabView.tsx` + 7 subcomponentes) | **Simulador de Incidentes** apresenta `IncidentCommandBar` compacta com `<h1>` antes de qualquer `<h2>`, progresso `X / 32 mitigados`, `Chamado do Dia` e streak no fuso de Brasília (`America/Sao_Paulo`); filtros sincronizados na URL (`q`, `severidade`, `modulo`, `nivel`, `incidente`); abas HTTP WAI-ARIA (`Request`, `Response`, `Headers`, `Payload`) e desbloqueio completo do `IncidentPostMortem` ao confirmar a causa raiz. | `scripts/incidentLabExperience.test.mjs`, `scripts/incidentLabStep30.test.mjs`, `scripts/auditBatch2Regressions.test.mjs` | `OK` |
| `FT-05` | Preservação de Escopo (`/glossary`, `/playbook`) | Funcionalidades preexistentes do **Glossário do Aprendiz** (drawer lateral, 40 termos diretos, navegação `←`/`→`, cópia de resumo) e do **Playbook Técnico** (pílulas por módulo, split-screen e quebra de linhas em `AccessibleCodeBlock`) permanecem intactas. | `scripts/notesGlossaryProtection.test.mjs`, `scripts/playbookExperience.test.mjs`, `scripts/accessibilityCodeBlocks.test.mjs` | `OK` |

---

## 2. Exceções e Casos de Borda

| ID | Cenário de Exceção / Borda | Comportamento Esperado e Verificado | Evidência | Status |
|---|---|---|---|---|
| `EB-01` | **Falha de carregamento na Home + Retry** | `useAsyncData` expõe `error` e `reload()`; em falha de leitura de módulos/aulas, `Home.tsx` renderiza `home-error-state` (`role="alert"`) com botão **Tentar novamente** (nunca retorna tela branca `null`). `getManagerFeedback` possui `.catch()`, cancelamento em unmount e isolamento por `session.userId`. | `scripts/homeExperience.test.mjs` | `OK` |
| `EB-02` | **Loading inicial sem CLS na Home** | Enquanto `areasLoading` ou `pathLoading` estão ativos, `HomeSkeleton` reserva as dimensões de Hero, Toolkit, Áreas e Mapa; o recado da liderança ocupa slot abaixo do Hero sem empurrar a dobra principal após o paint. | `scripts/homeExperience.test.mjs` | `OK` |
| `EB-03` | **Busca vazia / filtros sem resultado (Fichas e Incidentes)** | Em `/drill-cards`, termo inexistente exibe estado vazio com botão **Limpar busca** e `safeIndex` evita estouro de índice; em `/incidents`, combinação sem chamados exibe `.incident-queue-empty` e ação **Limpar Filtros**. | `scripts/drillCardsExperience.test.mjs`, `scripts/incidentLabExperience.test.mjs` | `OK` |
| `EB-04` | **Proteção contra flip acidental e foco em `inert` (Fichas)** | Clicar no verso para ler, copiar código ou interagir com o console Java **nunca** desvira o card; o retorno ocorre apenas pelo botão `← Ver pergunta` ou teclado (`Espaço`/`F`), com `blur() → flushSync → focus()` antes do `inert` e setas `←`/`→` funcionais mesmo após foco em `<button>`. | `scripts/drillCardsExperience.test.mjs` | `OK` |
| `EB-05` | **Zero spoilers antes da confirmação (Simulador de Incidentes)** | Antes de confirmar a hipótese correta (inclusive após tentativa incorreta), `.incident-log-line--culprit`, o selo `Linha Causadora`, o `Hotfix Recomendado`, a `Regra de Governança Aplicada` e os links `Onde Aprender a Teoria` não são renderizados; tentativa incorreta exibe apenas o parecer de descarte sem revelar a resposta e sem outline fantasma em `resultRef`. | `scripts/incidentLabExperience.test.mjs` (SSR + Chromium) | `OK` |
| `EB-06` | **Fluxo mobile `lista ↔ detalhe` e parâmetro inválido (`<= 820px`)** | Abrir `/incidents` sem `?incidente=` ou com `?incidente=nao-existe` mantém `.incident-master-detail--list` sem `aria-pressed="true"` fantasma; tocar em um chamado abre `.incident-master-detail--detail` com `← Voltar para fila (32)` preservando os demais filtros na URL; nível morto `"INTERMEDIÁRIO"` removido. | `scripts/incidentLabExperience.test.mjs`, `scripts/incidentLabStep30.test.mjs`, Chromium `360×800` | `OK` |

---

## 3. Segurança Básica, Acessibilidade (A11y) & Paridade Dual-Theme

| ID | Dimensão | Critério Objetivo Validado | Evidência | Status |
|---|---|---|---|---|
| `SA-01` | **Contraste WCAG AA & Temas (`dark` + `bahia-corporate`)** | Os 21 tokens do Design System v2 estão definidos em `index.css` e `bahiaCorporate.css`; zero literais escuros sobrevivem sem mapeamento em `themePreview.ts`; piso tipográfico mínimo de `12px` (`--text-xs`) respeitado; badges P1/P2/P3, cards de área e inspector HTTP cumprem razão `>= 4.5:1` nos dois temas. | `scripts/themePreview.test.mjs`, `scripts/auditBatch3Regressions.test.mjs`, Chromium `1280×900` | `OK` |
| `SA-02` | **Touch Targets (`>= 44×44 px`) & Responsividade (`320px`/`360px`)** | Controles interativos em viewports mobile / `(pointer: coarse)` possuem alvo mínimo de `44×44 px` com espaçamento adequado; zero overflow horizontal em `320px`, `360px` e `1280px`; blocos `<pre>` possuem `tabIndex={0}` e `aria-label`. | `scripts/touchTargets.test.mjs`, `scripts/responsive320.test.mjs`, `scripts/accessibilityCodeBlocks.test.mjs`, Chromium `360×800` | `OK` |
| `SA-03` | **Movimento Reduzido (`prefers-reduced-motion`)** | Regra global `@media (prefers-reduced-motion: reduce)` neutraliza animações, pulsos e deslocamentos de hover/active (`.celebrate-pop`, `.metro-preview__pulse`, `.incident-hint-box__item`, `.daily-incident__badge`, `.skip-link`). | `scripts/auditBatch3Regressions.test.mjs` | `OK` |
| `SA-04` | **Guardrails de Segurança GCB & Isolamento Firestore** | Zero chaves, tokens, senhas ou Admin SDK no código, testes ou `.env.example`; zero exposição em `0.0.0.0` ou túneis externos (`vite.config.ts` restrito a `127.0.0.1` com `strictPort: true` na porta `5173`); zero `dangerouslySetInnerHTML`/`eval`; `frontend/firestore.rules` intacto com negação por padrão e isolamento `owns(uid)`. | Auditoria `@Critic` + `npm run test:rules` (`45/45`) | `OK` |

---

## 4. Resultados Reais dos 5 Quality Gates Obrigatórios

Execução consolidada em `devlife-learning-hub/frontend` em `2026-12-29`:

| Gate | Comando Executado | Resultado Real | Detalhes |
|---|---|---|---|
| **Gate 1 — Lint** | `npm run lint` (`eslint .`) | **PASS (`0` erros)** | `0` erros e `0` warnings em TypeScript/React Hooks (`exit 0`). |
| **Gate 2 — Typecheck** | `npx tsc -b` | **PASS (`0` erros)** | Compilação estrita sem erros de tipos nos módulos e subcomponentes (`exit 0`). |
| **Gate 3 — Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `2327` módulos transformados e bundle de produção gerado com sucesso em `2.38s` (`exit 0`). |
| **Gate 4 — Contratos & Regressão** | `JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64 ... npm run test:contract` | **PASS (`394 / 394`)** | `394` testes aprovados, `0` falhas, `0` ignorados (`84.39s`). |
| **Gate 5 — Regras Firestore/Auth** | `JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64 ... npm run test:rules` | **PASS (`45 / 45`)** | `45` testes aprovados contra emuladores isolados `auth` + `firestore` (`demo-devlife`), `0` falhas, `0` ignorados (`44.88s`). |

---

## 5. Registro de Execução

| Data | Escopo / Versão | Executor | Resumo | Falhas Abertas |
|---|---|---|---|---|
| `2026-12-29` | `GCB-IA-PLAN-001` (Passos 0–5) | `@Vector` / `@Critic` / `@Conductor` | `lint` OK, `tsc -b` OK, `build` OK, `test:contract` `394/394`, `test:rules` `45/45`, Chromium `1280px` & `360px` OK, auditoria `@Critic` `APROVADO`. | `0` |
