# Guias por stack

Use somente a seção aplicável. Leia manifestos e documentação da versão instalada.

## React / TypeScript / Vite
- Mantenha hooks incondicionais no topo de componentes; modele efeitos como sincronização externa, com limpeza quando necessária.
- Tipifique dados externos após validação em runtime; evite any e asserções que escondam erros. Preserve strict quando configurado.
- Estados derivados devem ser calculados; use memoização por benefício demonstrado, não por padrão.
- Descubra scripts reais no package.json. Execute o gerenciador associado ao lockfile. Não trate VITE_* como segredo.
- Verifique rotas diretas da SPA e assets após build; configure fallback de rotas sem interceptar APIs/arquivos indevidamente.

## Java / APIs REST
- Preserve versão do JDK, Maven/Gradle e convenções do projeto; use wrapper se disponível.
- Separe HTTP, regra de negócio e persistência conforme arquitetura existente; valide DTOs e padronize respostas de erro sem stack traces externos.
- Delimite transações e trate concorrência, N+1 e paginação. Não serialize entidades sensíveis automaticamente.
- Teste autorização por recurso e semântica de códigos HTTP, não apenas respostas 200.

## Firebase / Firestore
- Confira regras e modelo de coleções junto às queries. Autorização deve ser garantida por regras ou backend; nunca por papel controlado pelo cliente.
- Use transações ou operações atômicas quando a invariante depender de leitura + escrita. Trate listeners duplicados e unsubscribe.
- Teste regras com emulador se configurado, incluindo acessos negados. Não publique regras automaticamente.
- SDK Admin contorna regras: aplique autorização explícita no backend. Nunca coloque credenciais de serviço no navegador.

## SQL / Supabase
- Use restrições, transações, parâmetros e índices baseados em consultas reais; avalie planos de execução quando disponível.
- Considere RLS por tabela e operação, com testes de usuários de papéis distintos. Chaves de serviço permanecem no servidor.
- Prepare migrações reproduzíveis, compatibilidade com versões existentes e plano de recuperação. Não faça alterações irreversíveis sem autorização.

## Git / CI
- Inspecione status e diff; preserve mudanças existentes. Faça staged changes/commits somente quando solicitados ou autorizados.
- Use comandos definidos pelo projeto. Não ignore verificações nem faça push forçado para superar falhas.
