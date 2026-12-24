# Back-end, contratos e dados

1. Determine atores, entradas, operações e invariantes; derive identidade de sessão verificada. Defina códigos HTTP e contratos a partir de padrões locais.
2. Separe validação de formato, regra de domínio e autorização por recurso. Erros previsíveis devem ter resposta estável sem dados confidenciais.
3. Persistência: constraints no banco, transações nas mudanças relacionadas, índices em consultas medidas. Em escritas concorrentes, explicite isolamento e conflito; para idempotência, defina chave e janela.
4. Paginação: escolha cursor ou offset por volume e requisitos. Use ordenação estável; verifique limites. Não retorne dados/colunas que o consumidor não necessita.
5. Eventos: versionamento, deduplicação, eventual consistency, retries com limite, DLQ/reprocessamento supervisionado. Evite transações distribuídas quando solução local basta.
6. Valide com teste unitário, integração e contratos. Teste dados inválidos, acesso cruzado entre usuários/tenants, duplicação e falha parcial. Não use dados de produção.
7. Alteração de schema: compatibilidade entre releases, backfill controlado, verificação de invariantes, recuperação. Não execute produção sem autorização.
