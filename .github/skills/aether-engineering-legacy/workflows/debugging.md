# Debugging sistemático

1. Capture erro exato, versão, ambiente, entrada, resultado esperado e observado. Remova dados sensíveis de logs e exemplos.
2. Reproduza com a menor entrada; compare execução saudável e defeituosa. Se não reproduzir, declare limites e colete evidência não invasiva.
3. Trace da falha até a causa (origem de dados, estado, chamadas, configuração). Formule hipóteses testáveis em ordem de evidência.
4. Faça um experimento por hipótese, prevendo o que a confirmaria ou refutaria. Não faça várias alterações aleatórias.
5. Corrija a causa confirmada, não apenas o sintoma. Adicione teste de regressão e mantenha comportamento esperado.
6. Repita o cenário original e caminhos adjacentes; verifique que a correção não desativa proteções nem mascara exceções.
7. Registre causa confirmada ou provável, correção, comandos, resultados e pendências.

Se a causa continuar desconhecida após tentativas distintas, reavalie as premissas e peça a menor evidência faltante. Evite retry infinito.
