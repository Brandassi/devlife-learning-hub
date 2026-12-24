# Performance baseada em medidas

- Defina métrica e cenário (latência p95, throughput, CPU, memória, bundle, tempo da jornada), baseline e limite aceitável. Se não mediu, classifique sugestões como hipóteses.
- Trace gargalos por I/O, consultas, renderização, serialização e rede antes de otimizar. Evite cache ou microserviços só por tendência.
- Reduza N+1, transferência e trabalho redundante mantendo consistência, autorização e correção. Em cache, defina validade e invalidação.
- React: use perfil de renderização para confirmar custo; não adicione memoização em massa. Verifique loading, responsividade e tamanho real do bundle.
- Compare antes e depois nas mesmas condições; informe amostra, ambiente, método e trade-offs. Não alegue ganho percentual sem medição.
- Testes de carga apenas em ambiente autorizado; não execute carga contra sistemas corporativos/produção sem aprovação.
