# Relatório final de tradução (pt-BR) e Learning Insights

## 1. Resultado

- Interface 100% em português do Brasil: navegação, botões, cartões, análises, domínio, revisão, grafo, páginas de conhecimento e de conceito, estados vazios, placeholders, tooltips, rótulos de acessibilidade e status.
- `<html lang>` passou de `en` para `pt-BR`.
- Datas e números seguem o locale `pt-BR` (`3,45%` em vez de `3.45%`, `4 de julho de 2027`).
- IDs, enums (`NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `REVIEW_NEEDED`, `MASTERED`, tipos de exercício, prioridades, motivos de revisão), rotas, chaves de `localStorage` e lógica dos serviços **não foram alterados**. Só mudaram textos exibidos.
- `tsc -b` e `eslint .` passam sem erros.

## 2. Glossário aplicado

| Inglês | Português |
|---|---|
| Home | Início |
| Knowledge | Conhecimento |
| Concepts | Conceitos |
| Graph | Grafo |
| Review | Revisão |
| Analytics | Análises |
| Mastery / Mastered | Domínio / Dominado |
| Not Started | Não iniciado |
| In Progress | Em andamento |
| Completed | Concluído |
| Review Needed | Revisão necessária |
| Continue Learning | Continuar estudando |
| Check Answer | Verificar resposta |
| Try Again | Tentar novamente |
| Back to Home | Voltar ao início |
| Level / XP | Nível / XP |
| Urgent / High / Medium / Low | Urgente / Alta / Média / Baixa |
| Multiple choice / Code reading / Code completion / Code challenge | Múltipla escolha / Leitura de código / Completar código / Desafio de código |

Termos compartilhados ficam em `src/i18n/ptBR.ts` (rótulos de domínio e de tipo de exercício, `plural`, `countOf`, `formatPercent`, `LOCALE`). Os rótulos de status continuam em `utils/status.ts` e os de revisão em `utils/reviewFormat.ts`.

Inconsistência corrigida: "Em progresso" (já em português) virou "Em andamento", igual ao restante da interface.

## 3. Arquivos alterados (somente texto exibido)

- **Páginas:** Home, Knowledge, KnowledgeArea, Concept, Graph, Review, Analytics.
- **Navegação e UI:** Sidebar (rótulo do `<nav>`), Breadcrumb, NotFound, AsyncBoundary.
- **Análises:** AccuracySection, AreaPerformanceSection, ConceptRankingSection, MasteryDistributionSection, XPProgressionSection, LearningAnalytics, XPProgressCard.
- **Domínio e revisão:** ConceptMastery, ReviewBlock, ReviewQuestion, ReviewQueueSection, ReviewSession, AreaReviewBlock, CoverageReport.
- **Prática:** ExerciseCard, PracticeSection, PracticeStats, CodeCompletionField.
- **Conhecimento:** ConceptExplorer, ConceptNotes, ConceptRelationships, ConceptStudyBlocks, LearningPath, LearningResourceCard, StudyGuide, StudyProgressBlock, StudyWorkspace, KnowledgeAreaCard, ContinueLearningCard.
- **Mapa de conhecimento:** KnowledgeMetroMap (controles, estações e filtros), GraphFocusPanel, MetroMapPreview.
- **Busca:** CommandBar, Search, SearchTrigger.
- **Utilitários e serviços (apenas literais):** `utils/status.ts`, `utils/reviewFormat.ts` (inclui locale das datas), `services/coverageService.ts`, `services/searchService.ts`.
- **Dados:** a área "Collections" virou "Coleções" em `generated/knowledgeAreas.json` e em `KnowledgeStructureMapper.java`, para a próxima geração não reverter o texto. O ID `collections` não mudou.
- **`index.html`:** `lang="pt-BR"`.

## 4. Auditoria da interface

1. **Estática (AST do TypeScript):** percorre texto JSX, atributos (`aria-label`, `title`, `placeholder`, `alt`, props de rótulo) e literais de string de 117 arquivos. Restam 20 achados, todos falsos positivos (palavras portuguesas como "zoom", "no foco") ou mensagens de desenvolvedor.
2. **Em execução (Chromium headless):** rastreou 14 rotas, a barra de comandos (vazia, sem resultados, com resultados), o fluxo de prática (responder, tentar novamente, notas salvando e salvas), uma sessão de revisão completa, o grafo em largura estreita e com o painel recolhido. Rodou com estado limpo e com progresso simulado. Coletou todo texto visível e todos os atributos de acessibilidade. Zero erros de página ou de console.

### Textos em inglês que permanecem de propósito

| Texto | Motivo |
|---|---|
| `DevLife Learning OS` | Nome do produto. O subtítulo e a descrição foram traduzidos. |
| Títulos de conceitos como `Collection Queue`, `JDBC Select, Driver, Connection…`, `Threads, start, sleep…` | Nomes de classes, métodos e APIs Java. Vêm do conteúdo do curso e não são texto da interface. |
| `Threads`, `JDBC`, `XP`, `pts`, `Ctrl K` | Termos técnicos, siglas e atalho de teclado. |
| Mensagens `throw new Error` / `console.warn` em `exerciseService.ts` | Diagnóstico para quem desenvolve; o usuário não vê. |

## 5. Pontos de atenção

- Não há um item "Revisão" no menu lateral: a rota `/review` é acessada pela fila de revisão, pelos conceitos e pelo cartão de insights. Adicionar o item exigiria mudar a navegação, então não foi feito. Se quiser, é uma linha em `Sidebar.tsx`.
- `vite build` completo não pôde rodar: a cópia de `public/videos` esgotou o espaço do `/tmp`. A etapa de transformação passou nos 2070 módulos e o app rodou normalmente no servidor de desenvolvimento.

---

# Learning Insights

Os insights aparecem na página **Análises**, na seção "Insights de aprendizado", logo abaixo do resumo. O cálculo entra no `getAnalyticsDashboard()` como o campo `insights`, reaproveitando as métricas que a página já calcula.

## Arquitetura

| Camada | Arquivo | Papel |
|---|---|---|
| Tipos | `types/Insights.ts` | Dados neutros de idioma. |
| Cálculo | `services/insightsService.ts` | Função pura `buildLearningInsights(input)`. Não lê nenhum store. |
| Coleta | `services/analyticsService.ts` | Reúne domínio, revisão, XP, exercícios e áreas e chama o cálculo. |
| Texto | `components/insights/insightCards.ts` | Converte os dados em props de cartões, em português. |
| UI | `components/insights/InsightCard.tsx` | Cartão reutilizável. Recebe rótulo, ícone, tom, título, link, detalhe, métricas, estado vazio e ação. Não conhece a origem do dado. |
| Seção | `components/insights/LearningInsightsSection.tsx` | Grade responsiva de cartões. |

## Como cada insight é calculado

| Insight | Regra |
|---|---|
| Conceito mais forte | Maior domínio (> 0%). Desempate: pontuação de revisão, XP, ordem da trilha. |
| Conceito mais fraco | Menor domínio entre os conceitos iniciados, sempre diferente do mais forte. Desempate: menos exercícios corretos, menor pontuação de revisão. |
| Área mais forte / mais fraca | Domínio médio da área (o mesmo número exibido em Análises), só entre áreas com conceito iniciado. Com uma única área ativa não há "mais fraca". |
| Próximo conceito recomendado | O conceito atual da trilha. "Continuar estudando" quando a aula já foi iniciada, "Começar a estudar" caso contrário. |
| Alvo de revisão | Primeiro da fila do motor de revisão (menor pontuação). Sem fila, o conceito iniciado mais fraco que ainda não está dominado ("reforçar"). |
| Ritmo de aprendizado | XP e exercícios dos últimos 14 dias, por semana. Tendência: XP dos últimos 7 dias contra os 7 anteriores (±15% é "estável"). |
| Previsão de conclusão | XP restante do banco de exercícios dividido pelo ritmo diário. Mostra a data estimada e um nível de confiança (dias ativos: ≥ 5 alta, ≥ 3 média, senão baixa). |

Decisões de projeto:

- **Previsão baseada em XP:** o progresso de vídeo não guarda datas, e o XP é a única medida do curso com histórico. Por isso a previsão usa o banco de exercícios.
- **Pouco histórico não infla o ritmo:** a janela observada tem no mínimo 7 dias. Um dia com 60 XP vira 60 XP por semana, não 420.
- **Sem dados, sem número inventado:** quando falta base para comparar ou projetar, o cartão mostra um estado vazio explicando o que fazer. Previsões acima de 2 anos aparecem como "Mais de 2 anos".

## Verificação

- Testes de unidade da função pura (35 asserções, executadas fora do repositório): estado vazio, desempates, conceito único, áreas, recomendações, tendências, janela mínima, previsão completa, distante e desconhecida, e a data estimada.
- Renderização real em Chromium com progresso simulado: os 8 cartões, valores coerentes com o restante de Análises e sem erros de console.
