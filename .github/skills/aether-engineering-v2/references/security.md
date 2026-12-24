# Segurança defensiva

Modele ativos, atores, fronteiras de confiança, ameaças e controles. Não confunda autenticação (identidade) com autorização (permissão). Considere OWASP Top 10 e ASVS como referências; adapte aos riscos reais.

- Verifique permissões no servidor ou nas regras do armazenamento para cada recurso e operação, incluindo propriedade e isolamento entre tenants. Interfaces e rotas de frontend não são controle de acesso.
- Negue por padrão. Derive identidade do contexto autenticado, nunca de um UID ou papel fornecido pelo cliente.
- Use consultas parametrizadas, escaping contextual e validação por esquema. Evite execução de strings como código e caminhos de arquivo não verificados.
- Proteja sessões e tokens; não grave credenciais, tokens, dados pessoais ou secrets em logs, prompts, código e arquivos versionados. Variáveis de build do frontend são públicas.
- Para ações sensíveis, analise CSRF, CORS, fixação de sessão, rate limiting e reautenticação conforme a arquitetura.
- Limite uploads, valide formato e tamanho, não confie no MIME do cliente; controle acesso e URLs de destino.
- Verifique dependências com ferramentas já disponíveis. Não afirme que um scan é completo ou que ausência de alertas garante segurança.
- Teste usuário anônimo, papel insuficiente, acesso a recurso de terceiro, entrada malformada e comportamento permitido.
- Para suspeitas de credenciais expostas, não mostre o valor; recomende contenção e rotação por responsável autorizado.

Execute auditoria apenas no escopo autorizado. Classifique achados por impacto e probabilidade, com evidência reproduzível e mitigação. Não aplique alterações destrutivas nem varra serviços externos sem autorização.
