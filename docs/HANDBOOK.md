# DevLife Learning Hub — Handbook operacional

Este handbook descreve o uso e a sustentação do DevLife Learning Hub. Valores
de credenciais, tokens, identificadores de projeto e nomes internos de cofres não
devem ser armazenados neste arquivo nem em outros arquivos versionados.

## 1. Visão geral e uso

O DevLife Learning Hub é uma aplicação de capacitação corporativa. A pessoa
seleciona uma trilha/curso no catálogo, percorre módulos e aulas pela Jornada,
assiste aos vídeos disponíveis, realiza práticas e registra seu progresso. A
conclusão de aulas e trilhas, notas e indicadores pessoais dependem do conteúdo
e do modo de persistência habilitado para o ambiente.

### Perfis e responsabilidades de acesso

O papel e as permissões são atribuídos pelo serviço de identidade; a interface
apenas apresenta as capacidades recebidas e não substitui a autorização no
servidor ou nas regras do Firestore.

| Perfil | Uso previsto |
|---|---|
| Colaborador (`STUDENT`) | Acessar a trilha atribuída, aulas, exercícios, notas e o próprio progresso. |
| Moderador (`MODERATOR`) | Apoiar o cadastro e o acompanhamento operacional de colaboradores conforme as permissões concedidas. |
| Gestora / Liderança (`MANAGER`) | Acompanhar a evolução da equipe e as visões de gestão autorizadas. |
| Administrador (`ADMIN`) | Administrar contas e acessos e executar funções administrativas permitidas ao papel. |

Para começar: autentique-se no ambiente indicado, abra **Cursos**, selecione a
trilha e continue pela **Jornada**. Dentro de cada aula, siga o material,
complete as atividades e use as ações de conclusão disponíveis. Se o vídeo
incorporado não carregar, use **Abrir no YouTube** quando o link estiver
disponível. O progresso pode ser consultado no curso e nas visões pessoais ou de
gestão autorizadas.

## 2. Pontos focais e sustentação

Os nomes e contatos dos responsáveis não constam no repositório. A área de
negócio deve manter a lista vigente nos canais corporativos aprovados e indicar,
no mínimo:

- **Dono de negócio / Product Owner:** prioridades, regras de uso, aceite de
  mudanças e decisão de continuidade.
- **Responsável de aprendizagem e conteúdo:** trilhas, aulas, qualidade dos
  materiais, direitos de uso dos vídeos e atualização do conteúdo.
- **Responsável operacional da aplicação:** perfis, acessos, ambientes,
  coordenação de incidentes e acionamento dos provedores autorizados.

Dúvidas de conteúdo e de acesso devem ser encaminhadas primeiro ao ponto focal
de negócio correspondente. A sustentação de Tecnologia limita-se ao escopo e
ao nível de serviço acordados; este handbook não estabelece atendimento
24x7, SLA ou suporte técnico fora desse acordo.

## 3. Entradas, saídas e integrações

### Entradas e saídas

- **Entradas:** autenticação, seleção de trilha, progresso de aulas e práticas,
  notas e, para cursos customizados, metadados e links de vídeos ou playlists.
- **Saídas:** progresso e conclusões, indicadores de aprendizagem, registros de
  sincronização e, quando a pessoa solicitar, arquivos de backup/exportação.
- Dados pessoais devem permanecer no armazenamento e no escopo de acesso
  configurados para o ambiente. Não copie dados de usuários para canais ou
  arquivos não aprovados.

### Serviços integrados

- **Firebase Authentication:** autenticação por conta no modo Firebase; não
  registre senha ou credencial de conta neste handbook.
- **Cloud Firestore:** persistência e sincronização por usuário nesse modo.
  `frontend/firestore.rules` limita leituras e escritas conforme identidade e
  permissões; as regras devem ser testadas antes de qualquer publicação.
- **YouTube IFrame API:** reprodução incorporada e, sem chave de API, descoberta
  dos IDs ordenados da playlist.
- **YouTube oEmbed:** obtenção de títulos públicos dos vídeos. Se a rede ou o
  serviço não fornecer o título, a interface permite revisar um título padrão.
- **YouTube Data API v3 (opcional):** importa itens e títulos de playlists
  públicas quando configurada. A chave `VITE_YOUTUBE_API_KEY` é usada no
  navegador e não é segredo; restrinja-a por API/referrer e acompanhe a cota.
  Não coloque credenciais privadas nessa variável.

O carregamento e a reprodução do YouTube dependem de rede e das políticas de
incorporação definidas pelo proprietário do vídeo. Erros de integração não
devem impedir a edição manual da trilha.

## 4. Variáveis de ambiente e Secret Server

O modelo versionado é [`frontend/.env.example`](../frontend/.env.example). As
variáveis documentadas nele são somente os nomes abaixo; este handbook não
registra valores:

- `VITE_STORAGE_MODE`
- `VITE_STORAGE_API_URL`
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_USE_EMULATORS`
- `VITE_VIDEOS_BASE_URL`
- `VITE_YOUTUBE_PROGRESS_TRACKING`
- `VITE_YOUTUBE_API_KEY`

Valores por ambiente devem ser provisionados pelo pipeline ou por operadores
autorizados a partir do **Secret Server corporativo**, no cadastro da aplicação
DevLife Learning Hub correspondente ao ambiente (por exemplo,
desenvolvimento/homologação/produção). O repositório não identifica o nome do
Safe nem do registro do Secret Server; confirme esses identificadores com o
dono operacional antes de provisionar ou rotacionar valores. Não os invente,
não os inclua em commits, tickets ou logs.

As variáveis `VITE_*` podem ser incorporadas ao bundle do navegador. Trate
valores Firebase de cliente como configuração pública do cliente — não como
credenciais administrativas — e mantenha qualquer segredo real apenas no lado
servidor/cofre. Chaves de API expostas ao navegador precisam de restrições de
uso apropriadas.

## 5. Operação, monitoramento e contingência

### Modos de armazenamento

- **`local`:** os dados ficam no armazenamento do navegador. Não há sincronização
  remota; dados não são compartilhados entre dispositivos. É apropriado para
  desenvolvimento ou uso explicitamente local, não como substituto de backup.
- **`firebase`:** o navegador mantém uma cópia de trabalho e sincroniza com
  Firebase Authentication e Cloud Firestore. É o modo a utilizar somente no
  projeto e ambiente aprovados.
- **`mysql` / `hybrid`:** modos existentes que dependem do bridge autorizado.
  Sua habilitação e operação devem seguir o procedimento próprio do ambiente;
  não exponha o bridge publicamente.

### Sincronização e conflitos

O indicador da aplicação apresenta estados como sincronizado, pendente, offline,
erro e conflito. Alterações feitas sem conexão permanecem na cópia local e são
tentadas novamente quando a conectividade retorna. Não apague os dados do
navegador para tentar corrigir uma fila pendente.

Quando duas versões não puderem ser conciliadas automaticamente, a aplicação
mantém o conflito visível para decisão explícita — manter a versão local,
aceitar a remota ou mesclar quando a tela oferecer essa opção. Antes de uma
restauração ou substituição, exporte um backup válido e revise o resumo das
versões.

### Monitoramento e exceções

- A pessoa usuária verifica o estado da sincronização e as mensagens de erro na
  própria aplicação.
- Operadores autorizados verificam Authentication, Firestore, uso/cotas e
  eventos no console do projeto Firebase aprovado. O acesso ao console não
  substitui a inspeção dos estados apresentados pela aplicação.
- No modo local, não há telemetria remota da aplicação; a recuperação depende
  dos dados locais e de backups exportados pela própria pessoa.
- Em indisponibilidade, preserve a sessão e a cópia local, aguarde a recuperação
  da conectividade e confira o estado antes de repetir operações. Encaminhe
  erros persistentes ao ponto focal operacional, com horário, ambiente, rota e
  mensagem não sensível; nunca anexe tokens, credenciais ou conteúdo pessoal.

## 6. Build, deploy e rollback

Execute os comandos abaixo a partir de `frontend/`. As verificações não
substituem a aprovação de release:

```sh
npm ci
npm run lint
npx tsc -b
npm run build
JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64 PATH=/usr/lib/jvm/java-25-openjdk-amd64/bin:$PATH npm run test:contract
npm run test:rules
```

Execute `npm run test:rules` isoladamente: o script inicia os emuladores Auth e
Firestore para validar as regras e encerra-os ao terminar. Para testar
integrações localmente, use `npm run firebase:emulators`; mantenha emuladores e
serviços de desenvolvimento vinculados apenas a interfaces locais.

### Publicação aprovada

O arquivo `frontend/firebase.json` define `dist` como conteúdo do Hosting, o
rewrite de SPA para `/index.html`, cabeçalhos e `frontend/firestore.rules` como
regras do Firestore. O script `npm run firebase:deploy` em `frontend/` executa
o build Firebase e publica **Hosting e regras Firestore**. O script
`npm run firebase:rules` publica apenas regras. Esses comandos só podem ser executados
por pessoa autorizada, no projeto Firebase homologado pela TI e mediante o
processo/aprovação de release aplicável. Antes de publicar, confirme o projeto
ativo, revise o diff das regras, execute os gates acima e registre a versão
aprovada. Não use projetos pessoais, chaves no código, túneis ou canais públicos
de preview para dados da companhia.

Após a publicação, valide a página inicial e uma rota interna recarregada
diretamente, login, leitura/escrita autorizadas e negadas pelas regras,
carregamento de conteúdo e estado de sincronização. Os testes de regras devem
continuar passando no Emulator Suite.

### Rollback

- **Hosting:** use o histórico de releases do Firebase Hosting para reverter à
  versão aprovada anterior. Se o procedimento de release autorizar a CLI, a
  operação equivalente usa
  `firebase hosting:clone <site-id>@<version-id> <site-id>:live --project <project-id>`.
  Confirme site, versão e projeto antes de executar; não use IDs de outro
  ambiente.
- **Firestore rules:** Hosting e regras são publicações independentes. Recupere
  a versão de `frontend/firestore.rules` do commit previamente aprovado, revise
  o diff, rode `npm run test:rules` e publique as regras restauradas somente
  pelo processo autorizado (`npm run firebase:rules` ou pipeline oficial).
- Registre motivo, versão anterior, responsável e resultado da verificação.
  Revalide o fluxo autenticado, o isolamento entre usuários e o funcionamento
  da sincronização. A reversão de Hosting não reverte regras automaticamente.

## 7. Troca de dono e aceite

Na transferência de responsabilidade, o dono atual e o novo dono de negócio
devem revisar e registrar, pelos canais corporativos aprovados:

1. responsável e ponto focal substituto para negócio, conteúdo e operação;
2. papéis, contas administrativas e processo autorizado de concessão/revogação
   de acesso;
3. ambientes Firebase aprovados, registro correspondente no Secret Server e
   responsáveis por sua rotação;
4. estado das trilhas, integrações, pendências, riscos e incidentes abertos;
5. procedimento de backup/restauração, publicação e rollback, incluindo o
   contato de escalonamento vigente.

O aceite ocorre quando o novo dono confirma o escopo do serviço, os responsáveis,
os acessos, a localização dos registros no cofre, as rotinas de operação e a
capacidade de executar ou acionar uma reversão aprovada. Não transfira senhas,
tokens ou credenciais por este documento.
