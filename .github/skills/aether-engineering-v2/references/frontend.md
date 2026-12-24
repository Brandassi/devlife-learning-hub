# Frontend e experiência

Comece pelas tarefas do usuário e pelo contexto de uso. Identifique hierarquia visual, navegação, feedback, prevenção e recuperação de erros. Preserve design system existente.

- Use HTML semântico, rótulos vinculados a campos, foco visível, navegação por teclado, mensagens de erro associadas e contraste verificável. Não dependa somente de cor.
- Faça layouts fluidos; teste tela estreita e larga, textos longos, zoom e overflow. Prefira padrões nativos acessíveis quando adequados.
- Modele loading, vazio, erro, sucesso, offline quando relevante, e ações desabilitadas. Evite botões decorativos sem funcionalidade.
- Uma ação crítica exige feedback e prevenção de duplo envio. Mostre erro recuperável sem apagar entrada válida.
- Mantenha estado perto do consumidor, derive valores em vez de duplicar dados e cuide de cancelamento de requisições obsoletas.
- Evite imagens ou fontes pesadas desnecessárias; preserve proporção e dimensões para reduzir deslocamento de layout.
- Verifique o fluxo no navegador real quando disponível; se não, deixe claro que somente análise estática/build foi executado.

Referência de acessibilidade: WCAG 2.2 (https://www.w3.org/TR/WCAG22/). Não alegue conformidade completa sem auditoria apropriada.
