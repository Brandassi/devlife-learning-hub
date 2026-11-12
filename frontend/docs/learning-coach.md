# Coach de Aprendizado

Transforma as análises em ações. Aparece na Home, na seção "Coach de Aprendizado", com três cartões: próxima ação, trilha recomendada e meta semanal.

## Arquitetura

| Camada | Arquivo | Papel |
|---|---|---|
| Serviço | `services/learningCoachService.ts` | `getLearningCoach()` reúne as entradas e guarda a linha de base semanal. |
| Motor | `services/coachEngine.ts` | Funções puras: prioridade, trilha e meta semanal. |
| Explicações | `services/coachExplanation.ts` | Função pura que lista os fatos por trás da ação escolhida. Não altera a decisão. |
| Tipos | `types/Coach.ts` | Dados neutros de idioma. |
| UI | `components/coach/*` | `NextActionCard`, `LearningRouteCard`, `WeeklyGoalCard`, `LearningCoachSection` e o texto em `coachText.ts`. |

Nada é recalculado: o coach lê o dashboard de análises (que já combina domínio, XP e insights), a fila de revisão e o snapshot de progresso. A única coisa que ele guarda é a linha de base da semana (`devlife.coach.v1`). Em serviços existentes houve só um acréscimo de leitura: `countReviewsSince` em `reviewService.ts`.

## Algoritmo da ação recomendada

Uma única recomendação, pela primeira regra que se aplicar:

1. **Revisão urgente:** o primeiro item da fila de revisão com prioridade `urgent` (pontuação de revisão abaixo de 40). Abre a sessão de revisão.
2. **Conceito em andamento:** o foco está com a aula iniciada. Abre o conceito.
3. **Próximo conceito da trilha:** o primeiro conceito ainda não concluído. Abre o conceito.
4. **Reforço:** o alvo de revisão dos insights, que é a revisão pendente de menor pontuação ou, sem fila, o conceito iniciado mais fraco que ainda não está dominado. Só entra quando não há mais trilha a seguir. Sem alvo, não há ação: "você está em dia com o curso".

**Foco:** é o conceito da regra 2 e 3, e o conceito atual da trilha. Escolha: a aula que está sendo assistida; senão a aula iniciada mais avançada (desempate pela ordem da trilha); senão o primeiro conceito não concluído. Por isso uma aula já iniciada vence um conceito novo mesmo quando o progresso aponta para outro.

Revisões que não são urgentes (prioridade alta, média ou baixa) não passam à frente do conteúdo: seguem a ordem pedida e só aparecem na regra 4.

## Por que esta recomendação?

Toda ação traz `why`, uma lista de fatos calculada depois da decisão, com dados que os outros motores já expõem (revisão, prática, relações do grafo). Cada ação também mostra "Regra N de 4" com a regra do motor de prioridade que a escolheu.

| Ação | Fatos mostrados |
|---|---|
| Revisão urgente | pontuação de revisão na faixa urgente; dias sem revisão (ou "ainda não revisado" com o último estudo); risco de esquecimento; queda de acertos; última revisão reprovada |
| Conceito em andamento | aula já iniciada; % do vídeo assistido; exercícios restantes; nenhuma revisão urgente |
| Próximo conceito | próximo passo da trilha; pré-requisitos concluídos (ou pendentes, ou ausentes); nenhuma aula em andamento; nenhuma revisão urgente |
| Reforço | trilha concluída; menor domínio; conceito ativo mais fraco; precisa de reforço (ou, com revisão pendente, o tamanho da fila, a pontuação e os dias sem revisão) |

Indicador de prioridade, com as cores existentes (aviso, destaque e sucesso): prioridade alta · Urgente, média · Continuar, baixa · Recomendado.

A página Análises mostra a mesma ação e as mesmas razões em "Por que o coach recomenda isso". Ela passa o dashboard já calculado para `getLearningCoach(now, dashboard)`, então nada é calculado duas vezes.

## Trilha recomendada

- **Concluídos:** os 3 últimos conceitos concluídos na ordem da trilha, mais a contagem dos anteriores.
- **Atual:** o foco.
- **Próximos:** até 4 conceitos pendentes, na ordem da trilha (os depois do foco primeiro, depois os pulados).
- **Relações:** um conceito cujos pré-requisitos (relações do grafo) já foram aprendidos, ou são o foco, vem antes de um conceito que ainda espera algum pré-requisito. Os pendentes mostram "N pré-requisito(s) pendente(s)". A ordem da trilha desempata.

## Meta semanal

A semana vai de segunda a domingo, no horário local. Os alvos são fixados quando a semana é vista pela primeira vez (ao abrir o app), para que terminar tarefas não reduza a meta:

| Item | Alvo | Progresso |
|---|---|---|
| XP | 120% do ritmo semanal recente (100 sem histórico), entre 50 e 500, nunca mais que o XP restante do banco | XP datado desde a segunda-feira |
| Revisões | A fila de revisão na segunda-feira, entre 1 e 5. Zero se nenhum conceito foi aprendido | Revisões concluídas desde a segunda-feira |
| Conceitos | 2, ou menos se restarem menos | Conceitos que se tornaram aprendidos depois da linha de base |

A conclusão é a média dos itens que têm alvo, cada um limitado a 100%. Sem nenhum alvo (nada a fazer), a semana conta como concluída.

Limitação: o coach não usa as datas de conclusão do progresso de vídeo (`completedAt`, registradas pela linha do tempo de estudo); ele segue comparando com a linha de base da semana. Um conceito concluído antes de o app ser aberto na semana não conta para a meta de conceitos daquela semana.

## Layout

Os cartões do coach, dos insights e das análises seguem o mesmo ritmo: padding de 20px, espaço de 16px entre cartões e cabeçalho com 28px de altura mínima. As colunas usam container queries, então respondem à largura da seção, não da janela.

- **Coach:** 3 colunas a partir de 900px de seção (ação, trilha, meta), 2 colunas de 560 a 899px (ação e meta em cima, trilha embaixo em duas colunas) e 1 coluna abaixo disso. Os cartões de uma linha têm a mesma altura.
- **Trilha:** a lista fica numa janela de proporção fixa e só rola quando o percurso é maior que ela. A região é focável por teclado.
- **Meta semanal:** anel geral e uma linha compacta por alvo, com anel de progresso. As linhas dividem o espaço extra do cartão.
- **Insights:** 3 por linha, com os dois últimos (ritmo e previsão) dividindo a última linha. Números e ação ficam no rodapé do cartão, alinhados entre os cartões da linha. Estados vazios ficam centralizados.
- **Análises:** os cartões de uma linha distribuem o conteúdo (barras, gráfico, nota final) em vez de deixar um vazio no fim.

## Validação

- 40 asserções do motor puro (foco, as quatro prioridades, trilha, semanas, alvos, meta). Passam sem alteração depois das explicações.
- 11 asserções das explicações (os quatro tipos de ação e os casos de borda).
- Seis cenários renderizados em Chromium, com capturas em `docs/screenshots/`:
  - `coach-fresh.png`: estado inicial, próximo da trilha.
  - `coach-inprogress.png`: aula em andamento.
  - `coach-urgent.png`: revisão urgente.
  - `coach-nextconcept.png`: próximo da trilha com progresso.
  - `coach-reinforce.png`: reforço (trilha concluída).
  - `coach-done.png`: tudo concluído, sem ação.
- Fluxo completo: concluir a revisão urgente tira a revisão da fila, a ação passa para a aula em andamento e a meta de revisões vai a 1/1. Semana antiga é substituída e armazenamento corrompido é recriado.
- Auditoria de layout em Chromium a 390, 768, 1280 e 1600px, com cinco cenários: sem overflow horizontal e cartões da mesma linha com a mesma altura. Antes e depois em `docs/screenshots/sprint2/`.
- `npm run build` e `npm run lint` sem erros.
