# Implementação e refatoração

1. Identifique resultado observável, não objetivos vagos. Encontre pontos de entrada, testes, contratos, dados e convenções do projeto. Inspecione alterações existentes.
2. Registre critérios de aceite e limites. Se a mudança for ampla, separe por fatias verticais verificáveis.
3. Se estiver alterando comportamento, adicione teste focalizado antes do código quando viável; confirme a falha esperada. Para refatoração, preserve o comportamento com testes existentes ou de caracterização.
4. Implemente a menor mudança funcional. Use padrões locais e preserve compatibilidade; inclua migração apenas quando necessária.
5. Execute teste focalizado, depois verificações amplas pertinentes. Leia o diff procurando impactos laterais, dados confidenciais e lacunas.
6. Entregue artefatos e evidências. Se o projeto não puder ser executado, documente bloqueio e checagens estáticas; não finja ter validado.

Pare para esclarecer somente se existir decisão relevante e não reversível. Não faça deploy ou commit por padrão.
