# Gates de qualidade

Não transforme gates em burocracia. Aplique os pertinentes e use estados PASSOU / FALHOU / NÃO EXECUTADO / NÃO APLICÁVEL, com justificativa.

| Gate | Evidência exigida |
|---|---|
| G0 — escopo | Objetivo observável, arquivos e efeitos autorizados, alterações preexistentes preservadas |
| G1 — design | Decisão razoável; contratos e alternativas relevantes; riscos e reversibilidade |
| G2 — implementação | Diff coerente, regressões evitadas, tratamento de erros, nenhum segredo |
| G3 — execução | Comandos reais e resultados, testes focalizados, tipos/lint/build quando relevantes |
| G4 — qualidade | Revisão do diff, casos negativos, autorização, compatibilidade, acessibilidade conforme aplicável |
| G5 — entrega | Critérios de aceite mapeados, limitações, próximos passos e rollback se necessário |

- Em bug reproduzível, registre antes e depois. Não considere teste que falhou por setup como reprodução válida.
- Em segurança, valide acesso permitido e negado por recurso; verificação local não comprova segurança de produção.
- Em UI, teste fluxo, teclado, erro, loading e telas; se navegador indisponível, relate lacuna.
- Se um gate falhar, corrija dentro do escopo ou reporte bloqueio. Não ignore verificações, não declare sucesso falso, não repita ações sem hipótese nova.
- Não autorize deploy, commit, push ou alterações de produção implicitamente pela conclusão dos gates.
