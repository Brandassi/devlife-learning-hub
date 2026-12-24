# Entrega, deploy e operação

Diagnostique separadamente build, configuração, runtime, rede, persistência, autorização e plataforma. Consulte logs sanitizados e configurações da versão real.

- Descubra raiz de build, comando, saída, runtime e variáveis esperadas. Não copie configuração de outro framework sem verificar.
- Para SPAs, confira rota inicial, rota profunda, atualização de página, assets e endpoints. Para serviços, valide health e dependências.
- Não altere secrets, configuração cloud ou recursos de produção sem autorização. Use preview, ambiente isolado ou build local primeiro.
- Migrações: identifique dados afetados, backup verificável, compatibilidade entre versões, etapas reversíveis e condições de abortar. Rollback de código não reverte dados automaticamente.
- Defina sinais objetivos de sucesso e de falha: status HTTP, erros, métricas, jornada crítica, logs e versão implantada.
- Documente comandos e passos de implantação/rollback, sem exibir segredos. Se só validou localmente, não declare deploy concluído.
