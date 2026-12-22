# Versão consolidada — branch `dev`

Registro consolidado das entregas das Sprints 3, 4 e 5, até o Passo 39. Esta
documentação não representa um deploy nem uma publicação em produção.

## Resumo por sprint

- **Sprint 3 (Passos 24–28):** evolução do conteúdo didático e das referências
  dos conceitos, prática e Code Review, proteção de notas e Diário, melhorias
  no Glossário e remoção do escopo legado da Plataforma Interna na auditoria de
  APIs; otimização de carregamento e melhorias na Sessão Guiada, Coach e
  Analytics.
- **Sprint 4 (Passos 29–32):** navegação e busca no Playbook, fluxo mobile e
  métricas legíveis do Simulador de Incidentes, auditoria de contratos OpenAPI
  com resultados acessíveis e histórico, e Guia de Interpretação de APIs. O
  escopo final de APIs não inclui a antiga Plataforma Interna.
- **Sprint 5 (Passos 33–38):** consistência de métricas e exportação segura de
  relatórios; validação de backup, sincronização offline/online e resolução de
  conflitos; conclusão de trilha em modal acessível; auditoria das regras
  Firestore e configuração Firebase; edição de cursos customizados e importação
  de playlists do YouTube; inspeção visual e revisão de regressões.

## Impacto em dados, acessos e integrações

- Cursos customizados e progresso permanecem locais e vinculados ao usuário.
  Editar um curso preserva o progresso das aulas mantidas; substituir o vídeo
  inicia uma identidade de aula distinta. Não se promete sincronização ou
  recuperação desses cursos em outro dispositivo.
- Backups importados são validados e sanitizados antes de substituir dados; a
  sincronização sinaliza pendências e conflitos para resolução explícita. As
  regras Firestore foram verificadas contra acesso anônimo, acesso cruzado entre
  usuários e escritas sem autorização.
- A importação de playlists usa a YouTube Data API v3 quando configurada ou a
  IFrame API e oEmbed como fallback. `VITE_YOUTUBE_API_KEY` é configuração de
  cliente, não segredo; não inclua uma chave privada nesse valor.
- Nenhum deploy, migração de dados de produção ou alteração de permissões de
  produção foi realizado como parte deste registro. Nenhum serviço local foi
  exposto à internet.

## Verificação da consolidação

No Passo 38, os cinco gates executados em `frontend/` passaram: `npm run lint`,
`npx tsc -b`, `npm run build`, `npm run test:contract` (342 aprovados, 0 falhas,
0 ignorados) e `npm run test:rules` isolado (45 aprovados, 0 falhas,
0 ignorados). O build reportou apenas o aviso já conhecido de chunks acima de
500 kB.

A inspeção visual do Editor de Cursos e da prévia de playlist foi feita em
320 px, 390 px e desktop, nos temas escuro e Bahia Corporate. Não foi observado
overflow da viewport, corte de conteúdo, alvo interativo abaixo de 44 px ou
falha na verificação automatizada de contraste. O fluxo de playlist usou
respostas simuladas da IFrame API e do oEmbed; isso valida integração e
apresentação, não a disponibilidade de vídeos reais no YouTube.

Os resultados anteriores dos Passos 33–37 e suas limitações estão registrados
individualmente em [PLANO.md](./PLANO.md).

## Atualização — Passo 39

A importação de playlist em curso novo ou com estrutura vazia agora incorpora
as aulas diretamente à estrutura editável, sem etapa intermediária. Em cursos
existentes com aulas, a prévia continua pendente e oferece opções explícitas
para adicionar somente novas aulas, substituir a estrutura com confirmação ou
descartar a prévia. Ao tentar salvar com uma prévia pendente, a interface move
o foco e a rolagem para as ações de recuperação.

Validação: `npm run lint`, `npx tsc -b`, `npm run build`, `npm run test:contract`
(344 aprovados, 0 falhas/ignorados) e `npm run test:rules` isolado (45
aprovados, 0 falhas/ignorados). A automação de navegador não estava instalada
nesta sessão; o fluxo foi coberto pelos contratos automatizados, sem alegar
validação visual interativa.
