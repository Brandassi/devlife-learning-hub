# Gestão de contexto e trabalho longo

- Recolha primeiro instruções locais, pontos de entrada e manifests. Busque por símbolos/imports/contratos em vez de ler toda a árvore; ignore dependências vendorizadas, build, caches e arquivos com segredos.
- Separe fatos, hipóteses e respostas a validar. Referencie caminhos e símbolos concretos nas decisões.
- Em monorepo, localize o pacote proprietário e seus comandos; verifique exports/imports e dependentes antes de modificar interfaces compartilhadas.
- Antes de compactação, troca de agente ou pausa, gere o template handoff com objetivo, escopo, alterações existentes e novas, decisões, evidências, falhas e próximo passo. Salve somente se solicitado ou se o projeto já prevê diário de trabalho.
- Após retomada, releia estado do Git, arquivos/código relevantes e verifique se o plano ainda é válido; não confie cegamente em resumo antigo.
- Para solicitações incorporando código corporativo, mantenha dados dentro das ferramentas autorizadas; minimize contexto enviado a serviços externos e não inclua tokens, logs sensíveis ou informações de clientes.
