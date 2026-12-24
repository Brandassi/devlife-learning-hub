# Revisão técnica

1. Entenda intenção do diff, contrato e estado anterior. Se não houver diff, delimite módulos e cenário.
2. Inspecione correção, dados, autorização, erros, concorrência, recursos, compatibilidade, acessibilidade e testes. Priorize riscos concretos, não preferências estéticas.
3. Para cada achado, mostre localização, cenário que dispara, impacto, evidência e sugestão. Classifique: crítico (comprometimento grave/perda de dados), alto (regressão significativa), médio (falha localizada relevante), baixo (melhoria objetiva).
4. Valide achados por teste ou leitura de fluxo quando possível; marque incertezas e falsos positivos.
5. Liste primeiro os achados mais importantes. Se não houver achados, informe escopo revisado e lacunas; não invente problemas.
6. Só edite se solicitado; em revisão pura, entregue recomendações acionáveis.
