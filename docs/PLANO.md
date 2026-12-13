# PLANO — Pente-fino do Dev-Life (43 passos)

Registro do andamento de cada passo. Atualizar **no mesmo commit** do passo.

- Status permitido: `Pendente`, `Em Progresso`, `Concluído`.
- Só marcar `Concluído` com o hash do commit e uma nota de validação (o que foi rodado e o resultado).
- Prioridades: **P0** (crítico), **P1** (importante), **P2** (acabamento).
- Agrupamento: a Sprint 1 (passos 1–8) é a definida pela gestão; a divisão das Sprints 2 a 5 é uma proposta inicial, a confirmar com a gestora.

## Sprint 1 — Conta, acesso e papéis (passos 1–8)

| Passo | Descrição | Status | Commit Hash | Nota de Validação |
|-------|-----------|--------|-------------|-------------------|
| 1 | P0 · Alterar minha senha - Mover botão de Visão de Gestão para Minha conta -> Segurança. Usar reautenticação e updatePassword do Firebase. | Concluído | 94e16b98 | Nova página Minha conta → Segurança (/account/security, todos os perfis; link no menu da conta). Removidos botão/modal da Visão de Gestão (agora só um link). Validado: tsc, eslint e vite build OK; test:contract 278/278; test:rules (emuladores Auth+Firestore) 47/47, incluindo teste novo (senha atual errada recusada, senha fraca, outra conta recusada, espaços preservados, login com a nova senha). Não validado: teste manual no navegador. |
| 2 | P0 · Esqueci minha senha - Testar com e-mail controlado, unificar caminhos de volta e usar fluxo custom custom-email-handler se personalizado. | Concluído | d3964b11 | Um único retorno ("Voltar para o login", sob o cartão; removido o botão duplicado do formulário). E-mail com type/autoComplete/inputMode=email; mensagem neutra anti-enumeração; erros invalid-email, too-many-requests e network-request-failed em PT-BR. E-mail de reset traz continueUrl para /login (verificado no emulador); o projeto não tem tela custom de oobCode, usa a página padrão do Firebase, então não há verifyPasswordResetCode/confirmPasswordReset a validar. /recovery → /login?view=forgot (deslogado) ou Minha conta (logado). Validado: tsc, eslint e build OK; test:contract 282/282; test:rules 50/50 (inclui link de reset aplicado no emulador, e-mail inexistente neutro, malformado barrado, link reutilizado recusado). Domínio publicado confirmado pelo Brandassi na lista "Authorized domains" do Firebase; ainda não testado com e-mail real. |
| 3 | P0 · Administração de contas - Substituir criação/exclusão administrativa por autocadastro e desativação no plano gratuito. | Concluído | fb92a902 | Removidos "Novo usuário", "Excluir" e os campos de e-mail/senha de terceiros; a página Usuários orienta o autocadastro (Criar conta). Desativar pede confirmação com nome e e-mail, Reativar disponível, ninguém desativa a própria conta (tela, serviço e firestore.rules). Login de conta desativada: "Esta conta foi desativada. Entre em contato com a administração."; sessão aberta é encerrada ao vivo com o mesmo aviso. Serviço: deactivateUser/reactivateUser; createUser/deleteUser removidos (api POST/DELETE continuam NOT_SUPPORTED). Validado: tsc, eslint, build OK; test:contract 286/286; test:rules 51/51 (desativar/reativar, auto-desativação recusada, login recusado com a mensagem, sessão aberta encerrada). Não testado manualmente no navegador. |
| 4 | P0 · Papéis e configuração - Alinhar matriz de acessos (Aluno, Moderador, Gestor, Admin), rotas e Firestore rules. | Concluído | e0485376 | Página Papéis reescrita: 4 papéis (cards + matriz com 4 colunas) lidos de roleMatrix.ts, que usa o mesmo canAccessRoute do guarda de rotas; Moderador = acesso de Colaborador, sem administrar contas/papéis; Gestor = métricas da equipe, progresso, 1:1 e direcionamentos; removidas menções a sincronização, backup e dispositivos. Papel alterado com app aberto recarrega a página já com o novo papel; conta desativada desconecta (testado no emulador). Hotfix do Login: "Esqueci minha senha" (ao lado de "Lembrar sessão") e "Criar conta" agora aparecem em todos os modos (antes só no modo Firebase; modo local mostra aviso). Validado: tsc, eslint, build OK; test:contract 297/297; test:rules 52/52. Atenção: Moderador ainda não tem ferramentas de moderação (nem no código nem no firestore.rules). Não testado manualmente no navegador. |
| 5 | P1 · Cadastro - Explicar telefone ou torná-lo opcional, melhorar mensagens de erro e validar fluxo de e-mail duplicado. | Concluído | 1e217832 | Telefone opcional no modo Firebase (rótulo e dica; o servidor Java ainda exige). E-mail explicado como usuário de login. Campos digitados são preservados em qualquer falha (confirmado no navegador com a rede fora). E-mail duplicado: "Este e-mail já está cadastrado…" no campo; usuário já em uso: mensagem própria. Se a gravação do perfil falha, a conta criada no Firebase Auth é removida (e-mail liberado para nova tentativa); campos que as regras recusariam são barrados antes de criar a conta; gravação com limite de 20 s; mensagem de rede sem citar "ponte Java" no modo Firebase. Validado: tsc, eslint, build OK; test:contract 300/300; test:rules 56/56 (sem telefone, e-mail duplicado, usuário em uso sem conta órfã, campos longos). Não testado com o Firebase real. |
| 6 | P1 · Login e sessão - Simplificar painel de entrada, aproximar "Criar conta" e "Esqueci senha", e ajustar persistência de sessão. | Concluído | da6e0e78 | "Lembrar sessão" começa desmarcado. A visão (entrar/criar/recuperar) agora vive na URL (?view=), preservando "next" e o botão Voltar do navegador; transição Login → Esqueci minha senha → Login testada em DOM real (jsdom). Logout (e sessão expirada/conta desativada) move para a área reservada todo progresso, notas e diário do usuário e limpa o sessionStorage da aba; o próximo usuário começa limpo e o anterior recupera seus dados ao voltar (nada é apagado, para não perder o que não sincronizou). Erros de entrada distintos: credenciais incorretas, conta desativada e sem conexão. Toast/aviso ao pedir o e-mail de redefinição e ao voltar após redefinir (/login?reset=1). Validado: tsc, eslint, build OK; test:contract 309/309; test:rules 57/57. Adicionada a dependência de desenvolvimento jsdom (testes de interface). Não consegui reproduzir a falha da transição relatada: em Firebase, local e hybrid o clique funcionou; o código agora usa a URL como fonte da visão. Se persistir, informe o modo (.env.local) e o navegador. |
| 7 | P1 · Formulários de conta no celular - Otimizar teclado para e-mails, gerenciadores de senhas e garantir visualização correta de inputs. | Concluído | 286893fa | Login: e-mail com type/inputMode=email e autoComplete=username, senha current-password. Cadastro: telefone tel/tel/tel, e-mail email, senha e confirmação new-password, usuário do app com nickname (para o gerenciador não salvá-lo como login). Troca de senha: current-password + 2x new-password + campo oculto de usuário para gerenciadores. Todos os campos de senha têm botão Mostrar/Ocultar com aria-label/aria-controls/aria-pressed, que só troca o type e mantém texto e foco. Após falha de envio o foco vai ao primeiro campo inválido (ou ao alerta) com rolagem suave; campo de e-mail sem autofocus em tela de toque; fonte de 16px (evita zoom no iOS), alvos de 44px e margem de rolagem para o teclado; viewport com interactive-widget=resizes-content. Colar senha não é interceptado (testado). Validado: tsc, eslint, build OK; test:contract 315/315 (novo mobileForms.test.mjs em DOM real); test:rules 57/57; conferido no navegador em 390px de largura. Não testado em aparelho físico nem com gerenciador de senhas real. |
| 8 | P1 · Retorno depois do login - Preservar caminhos, query e âncora após login; redirecionar legado /recovery para local público. | Concluído | 56ec7303 | O destino salvo no login agora inclui caminho + query + hash (RouteGuard e LoginApp; ex.: /concept/x?tab=revisao#notas), e volta intacto após entrar (também para quem já está logado e abre /login?next=). Guarda contra open redirect em postLoginRedirect.ts: só segue caminhos internos; rejeita https://, //host, /\host, tab/quebra de linha, javascript:/data:, destinos longos e o próprio /login; destino inválido ou sem permissão do papel vai ao ponto de partida do papel (/ para Aluno/Moderador; /platform para Admin e /manager para Gestor, mantido por já ser o comportamento do produto). Âncora (#notas ou ?section=): rolagem suave (respeita redução de movimento) e foco no bloco, com nova tentativa enquanto a página termina de desenhar; hash malformado não quebra. /recovery: deslogado → /login?view=forgot; logado (4 papéis) → /account/security. Validado: tsc, eslint, build OK; test:contract 324/324 (novo postLoginRedirect.test.mjs, com DOM real); test:rules 57/57; redirecionamentos conferidos no navegador. Não testado o ciclo completo de login com o Firebase real. |

## Sprint 2 — Mobile, acessibilidade e navegação (passos 9–17)

| Passo | Descrição | Status | Commit Hash | Nota de Validação |
|-------|-----------|--------|-------------|-------------------|
| 9 | P1 · Aula longa demais para navegar (Mobile) - Criar atalhos fixos de seção sem cobrir cabeçalho. | Pendente | — | — |
| 10 | P1 · Conclusão e aula seguinte (Mobile) - Unificar ação de conclusão, evitar toque duplo e posicionar barra de forma não obstrutiva. | Pendente | — | — |
| 11 | P1 · Menu feito para polegar (Mobile) - Criar navegação inferior (Início/Jornada/Praticar/Mais) e remover atalhos físicos no toque. | Pendente | — | — |
| 12 | P1 · Menu e modais com foco (Acessibilidade) - Garantir armadilha de foco (focus trap) e retorno correto ao controle de origem. | Pendente | — | — |
| 13 | P1 · Estouro escondido em telas de 320px (CSS/Layout) - Empilhar componentes e tabelas impedindo cortes horizontais. | Pendente | — | — |
| 14 | P1 · Áreas de toque (Acessibilidade) - Garantir tamanho mínimo de alvo de 44x44px em ações frequentes (WCAG). | Pendente | — | — |
| 15 | P1 · Contraste, leitura e código - Ajustar contraste de texto, status do Diário e permitir foco e rolagem por teclado nos blocos de código. | Pendente | — | — |
| 16 | P1 · Estrutura das páginas - Resolver main duplicados, atualizar títulos dinâmicos de abas e arrumar redirecionamentos antigos. | Pendente | — | — |
| 17 | P1 · Busca global - Indexar termos, siglas e seções da aula; implementar estados de "nenhum resultado" e fechamento por Esc. | Pendente | — | — |

## Sprint 3 — Cursos, aulas e estudo (passos 18–27)

| Passo | Descrição | Status | Commit Hash | Nota de Validação |
|-------|-----------|--------|-------------|-------------------|
| 18 | P2 · Telas grandes demais - Paginar ou usar carregamento sob demanda no Glossário, Auditoria de APIs e Playbook. | Pendente | — | — |
| 19 | P0 · Troca de curso - Corrigir bug do curso React abrindo Java; ocultar formações sem conteúdo sustentado. | Pendente | — | — |
| 20 | P1 · Início/Cursos - Exibir progresso real e última aula no bloco principal; isolar histórico por estudante. | Pendente | — | — |
| 21 | P1 · Jornada, Conhecimento e índices - Organizar links e agrupar conceitos em blocos recolhíveis para evitar rolagem infinita. | Pendente | — | — |
| 22 | P0 · Vídeo: separar mapeamento - Validar incorporação (embed) dos 116 vídeos e tratar fallback de bloqueio com link externo. | Pendente | — | — |
| 23 | P1 · Verificação de progresso por tempo assistido - Validar se disparo automático de 98% está ativo e monitorar progresso real. | Pendente | — | — |
| 24 | P1 · Aula e conteúdo - Esclarecer fluxos de estudo (assistir/revisar/praticar), ajustar referências antigas de Java. | Pendente | — | — |
| 25 | P1 · Prática e Code Review - Testar persistência de respostas, feedbacks sem saltar tela e indicar que prática não conclui aula. | Pendente | — | — |
| 26 | P1 · Notas da aula e Diário - Criar confirmação ou recurso de "desfazer" ao limpar notas e tratar concorrência de salvamento. | Pendente | — | — |
| 27 | P1 · Fichas de Treino e Glossário - Permitir retomar do último ponto e otimizar interações por toque/hover nos tooltips. | Pendente | — | — |

## Sprint 4 — Ferramentas, gestão e métricas (passos 28–36)

| Passo | Descrição | Status | Commit Hash | Nota de Validação |
|-------|-----------|--------|-------------|-------------------|
| 28 | P1 · Sessão guiada, Coach e Linha do tempo - Tratar recarregamentos na sessão de foco e inicializar gráficos de histórico vazio. | Pendente | — | — |
| 29 | P1 · Playbook Técnico - Organizar por temas, adicionar busca e renomear botão para "Simular saída" evitando confusão com execução real. | Pendente | — | — |
| 30 | P1 · Simulador de Incidentes - Separar lista e detalhes no mobile, preservar filtros ao voltar e ajustar fuso UTC do Chamado do Dia. | Pendente | — | — |
| 31 | P1 · Auditoria OpenAPI - Diferenciar simulação de Spectral de validação real e exibir contadores de checklist pendentes. | Pendente | — | — |
| 32 | P1 · Guia, Estúdio de Gateway, tráfego e Inbox - Testar abas com deep link, rascunhos salvos e rotular simulações de tráfego. | Pendente | — | — |
| 33 | P1 · Playground Java - Informar limitações da execução simulada, tratar erros de sintaxe e melhorar edição mobile. | Pendente | — | — |
| 34 | P1 · Visão de Gestão e 1:1 - Testar ciclo Gestor-Aluno entre dispositivos e otimizar impressão de relatórios sem notas pessoais. | Pendente | — | — |
| 35 | P1 · Usuários, Papéis e Plataforma no mobile - Ajustar tabelas para formatos expansíveis e manter filtros na navegação. | Pendente | — | — |
| 36 | P1 · Métricas pessoais e do sistema - Implementar paginação/agregação para evitar queries caras no Firestore e tratar fuso horário. | Pendente | — | — |

## Sprint 5 — Robustez, publicação e acabamento (passos 37–43)

| Passo | Descrição | Status | Commit Hash | Nota de Validação |
|-------|-----------|--------|-------------|-------------------|
| 37 | P0 · Tratamento de erro do Diário - Impedir mensagem de "Salvo" se a gravação local falhar; criar tabela de status de sincronização. | Pendente | — | — |
| 38 | P0 · Offline e volta da internet - Conciliar dados ao reconectar, evitar duplicações e alertar o usuário sobre dados pendentes. | Pendente | — | — |
| 39 | P1 · Carregamento inicial - Otimizar code-splitting e carregar bundles pesados de gestão e laboratórios sob demanda. | Pendente | — | — |
| 40 | P1 · Erros e espera - Padronizar layouts de erro de rede e permissão sem quebrar a renderização da aula por falhas parciais. | Pendente | — | — |
| 41 | P1 · Fonte de verdade e publicação - Exibir a versão/commit em uso no rodapé técnico e testar recarregamento de caminhos profundos. | Pendente | — | — |
| 42 | P1 · Regressão automatizada - Configurar verificações básicas de lint/build e usar dados conhecidos nos emuladores locais. | Pendente | — | — |
| 43 | P2 · Acabamento visual - Padronizar termos, espaçamentos, rótulos e botões principais de navegação nos dois temas (claro/escuro). | Pendente | — | — |
