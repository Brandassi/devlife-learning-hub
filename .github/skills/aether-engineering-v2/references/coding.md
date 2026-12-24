# Padrões de código

- Observe os padrões reais de nomes, módulos, erros e testes. Prefira compatibilidade a uma reformatação global.
- Separe responsabilidade quando houver motivo concreto de mudança; use composição e interfaces onde reduzem acoplamento. Aplique SOLID, DRY e YAGNI como heurísticas, não dogmas. Evite deduplicar lógica apenas superficialmente parecida.
- Valide dados em fronteiras; modele estados inválidos explicitamente. Evite coerções silenciosas, valores sentinela ambíguos e erros engolidos.
- Em I/O, considere timeout, cancelamento, retry limitado com backoff, idempotência e liberação de recursos. Só repita ações não idempotentes com garantia de deduplicação.
- Preserve contratos públicos: tipos, formatos, códigos de status, semântica, migração de consumidores.
- Identifique custos antes de otimizar. Meça a linha de base. Não invente ganhos de desempenho.
- Comentários devem explicar intenção, invariantes e restrições incomuns, não repetir a sintaxe.
- Ao adicionar biblioteca, verifique se a plataforma ou dependência existente já resolve. Inspecione compatibilidade, licença, manutenção e superfície de ataque. Não atualize lockfiles sem necessidade.

Checklist de diff: responsabilidade clara? erros tratáveis? entradas limite? dados sensíveis? contrato compatível? testes relevantes? código morto? alteração fora do escopo?
