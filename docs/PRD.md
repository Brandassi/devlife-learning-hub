# PRD — Dev-Life (escopo preliminar)

> Criada por usuário de negócio — sem suporte de Tecnologia. Documento vivo; revisar a cada Sprint.

## 1. Objetivo

Plataforma de estudo para trilhas de tecnologia (inicialmente **Java SE**) em que cada pessoa acompanha o próprio aprendizado:
aulas em vídeo, desafios, flashcards, notas, jornada e indicadores de progresso.

## 2. Público

- **Estudante**: faz as trilhas e acompanha o próprio progresso.
- **Administrador**: gerencia usuários e papéis e vê indicadores da plataforma (Platform Control Center).

## 3. Escopo preliminar (alto nível)

- Login com e-mail e senha.
- Catálogo de trilhas, cursos e aulas (Java SE em videoaulas).
- Jornada e áreas de conhecimento / conceitos.
- Desafios, drill cards, glossário, notas de estudo, incidentes e playbook.
- Analytics de progresso individual e linha do tempo; sessão de estudo.
- Painel da plataforma, usuários e papéis (somente administradores).

## 4. Fora de escopo (por ora)

- Servidor próprio, Cloud Functions e plano pago do Firebase.
- Integração com sistemas corporativos do GCB.
- Qualquer tratamento de dados reais de clientes.

## 5. Regras de negócio de alto nível

1. Só acessa a plataforma quem estiver autenticado.
2. Cada pessoa vê e altera **apenas os próprios dados** de aprendizado (garantido por `firestore.rules`).
3. Funções administrativas são restritas a administradores.
4. O progresso é salvo por conta e não é perdido ao trocar de navegador.
5. Credenciais nunca ficam no código; configuração só por variáveis de ambiente.
6. Conteúdo de vídeo é servido fora do deploy (URL configurável).

## 6. Critérios de aceite do pente-fino

- Os 43 passos de [`PLANO.md`](PLANO.md) concluídos, cada um com commit e nota de validação.
- Build, lint e testes passando; plano de testes ([`PLANO_DE_TESTES.md`](PLANO_DE_TESTES.md)) executado.
- Nenhum segredo no repositório.

## 7. Pendências a confirmar com a gestora

- Lista oficial e descrição dos 43 passos.
- Trilhas adicionais além de Java.
- Requisitos de LGPD e retenção de dados.
