# Orquestração de especialistas

O agente principal é responsável pelo resultado integrado. Subagentes não são obrigatórios e podem ter custos de contexto e requisições.

| Situação | Especialista(s) úteis | Resultado esperado |
|---|---|---|
| Design / fronteiras de módulos | Atlas | Opções, contratos e trade-offs |
| API, autorização, SQL, Firebase | Forge, Sentinel | Fluxo, invariantes, riscos |
| UI/React e responsividade | Pixel | Estados, acessibilidade, teste de jornada |
| Erro ou regressão | Sherlock | Causa e reprodução |
| Diff de alto risco | Critic, Vector | Achados, matriz de teste |
| Prompt / especificação | Prompt Engineer | Prompt em formato utilizável |
| Build, migração e entrega | Nexus | Configuração, validação e recuperação |

1. Defina escopo, estado inicial, arquivos relevantes, limites e saída de cada delegação. Use o cartão de delegação.
2. Prefira pesquisas independentes em paralelo sem escrita. Não delegue duas edições em arquivos sobrepostos. Não delegue execução de comandos que possam modificar dados ou trabalhar em produção sem autorização explícita.
3. No Copilot, use capacidade nativa de subagentes quando realmente habilitada. Peça o especialista pelo nome. Se determinado agente não estiver disponível, execute seu workflow diretamente e informe que não houve delegação. Não invente chamada.
4. Verifique conclusões com artefatos e diffs. Resolva conflitos pela evidência, não por votação. A responsabilidade final continua com o agente principal.
5. Implemente sequencialmente (escritor único por padrão), execute verificações e peça revisão independente somente se proporcional ao risco.
6. Relate participantes reais (se houver), evidências, decisões e checagens pendentes. Não force múltiplos subagentes quando bastar resolver diretamente.
