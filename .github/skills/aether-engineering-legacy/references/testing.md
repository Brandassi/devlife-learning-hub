# Estratégia de testes

Teste o contrato observável; evite espelhar a implementação no teste. Use o framework e comandos existentes.

- Unidade: regras, transformações, invariantes e casos limite.
- Integração: API, banco, permissões, contratos e falhas entre componentes usando ambiente isolado.
- E2E: jornadas críticas, loading, erro, sucesso e acessibilidade; não simule tudo que se pretende verificar.
- Regressão: reproduza o defeito com teste pequeno; confira que falha pelo motivo previsto antes da correção, quando viável.
- Propriedades: use testes gerativos para invariantes adequadas, com seeds reproduzíveis.
- Dados determinísticos: relógios controlados, fixtures pequenas, sem segredos ou dados reais; isole estado e não dependa da ordem.
- Concorrência: use condições e sincronização, não sleeps arbitrários. Teste duplicação e estados fora de ordem conforme necessário.

Matriz: caminho feliz, vazio/nulo, limites, entrada inválida, autorização, conflito, indisponibilidade, recuperação.
Registre comando, ambiente, resultado, falhas pré-existentes vs novas e checagens omitidas. Se não houver ambiente, ofereça roteiro manual e declare ausência de execução.
