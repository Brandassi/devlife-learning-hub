# Plano de Testes — Dev-Life

> Criada por usuário de negócio — sem suporte de Tecnologia. Executar sempre nos **emuladores locais**, sem dados reais.

## 1. Ambiente

- Emulator Suite ativo (Auth `9099`, Firestore `8080`) e app com `VITE_FIREBASE_USE_EMULATORS=true`.
- Contas de teste fictícias (um estudante e um administrador).

## 2. Testes funcionais por rota

Resultado: `OK`, `FALHA` ou `N/A`. Preencher a cada execução.

| ID | Rota | Perfil | Passos | Resultado esperado | Resultado | Data |
|----|------|--------|--------|--------------------|-----------|------|
| F01 | `/login` | Anônimo | Entrar com e-mail/senha válidos | Redireciona para `/`; credencial inválida mostra erro | | |
| F02 | `/` | Estudante | Abrir a home autenticado | Home carrega sem erro | | |
| F03 | `/` | Anônimo | Abrir sem login | Redireciona para `/login` | | |
| F04 | `/courses` | Estudante | Abrir e escolher uma aula | Lista e aula carregam | | |
| F05 | `/journey` | Estudante | Abrir jornada | Trilha e progresso exibidos | | |
| F06 | `/knowledge`, `/knowledge-area/:id`, `/concept/:id` | Estudante | Navegar até um conceito | Conteúdo exibido; id inexistente mostra aviso | | |
| F07 | `/analytics`, `/timeline` | Estudante | Abrir após concluir uma aula | Progresso refletido | | |
| F08 | `/study-notes`, `/drill-cards`, `/glossary` | Estudante | Criar/editar uma nota e responder um card | Dado salvo e mantido após recarregar | | |
| F09 | `/platform`, `/users`, `/roles` | Administrador | Abrir cada rota | Acessível | | |
| F10 | `/platform`, `/users`, `/roles` | Estudante | Tentar abrir | Acesso negado | | |
| F11 | Dados | Estudante A × B | A tenta ler dados de B | Bloqueado por `firestore.rules` | | |
| F12 | Rota inexistente | Qualquer | Abrir `/xyz` | Página de "não encontrado" | | |

## 3. Teste de carga básico

Objetivo: verificar que o app estático e o Firestore (emulador/ambiente de teste) respondem com poucos usuários simultâneos.

| ID | Cenário | Carga | Critério de aceite | Resultado |
|----|---------|-------|--------------------|-----------|
| C01 | Carregar `/` e `/courses` | 20 usuários virtuais, 2 min | Erros < 1%; p95 < 3 s | |
| C02 | Login + abrir `/journey` | 10 usuários simultâneos | Sem falhas de autenticação | |
| C03 | Gravar progresso de aula | 10 gravações/s por 1 min | Sem perda de dados; sem erro de regra | |

Ferramenta sugerida: a definir (por exemplo, k6 ou Lighthouse CI), registrada em [`DRS.md`](DRS.md) se adotada.

## 4. Testes automatizados existentes

- Regras do Firestore: `frontend/firebase-tests` (contra o emulador).
- Executar também build e lint de `frontend/` antes de marcar um passo como concluído.

## 5. Registro de execuções

| Data | Versão | Executor | Resumo | Falhas abertas |
|------|--------|----------|--------|----------------|
| — | — | — | — | — |
