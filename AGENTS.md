> ⚠️ **Criada por usuário de negócio — sem suporte de Tecnologia**

# AGENTS.md — Dev-Life

Instruções para qualquer agente de IA (ou pessoa) que trabalhe neste repositório.

## Contexto do projeto

O **Dev-Life** é uma plataforma de estudo para trilhas de tecnologia, começando por **Java** (Java SE, em videoaulas, desafios,
flashcards, notas de estudo, jornada e analytics de progresso) e preparada para outras trilhas. Cada pessoa entra com a
própria conta e mantém o seu progresso de aprendizado.

## Responsável e reporte

- Mantido pelo **desenvolvedor de negócio Brandassi**.
- Reportado à sua **gestora**, a quem os marcos (sprints do pente-fino) e as validações são apresentados.
- Não há suporte formal da área de Tecnologia: toda decisão e todo risco devem ficar documentados em `docs/`.

## Stack homologada (não trocar sem aprovação)

- Front-end: **Vite + React** (o código atual está em `frontend/`, com TypeScript).
- Autenticação: **Firebase Authentication** (e-mail e senha).
- Dados: **Cloud Firestore**, protegido por `frontend/firestore.rules`.
- Desenvolvimento local: **Firebase Emulator Suite** (Auth `9099`, Firestore `8080`).
- Não adicionar nova tecnologia, serviço ou dependência fora da stack sem registrar a justificativa em `docs/DRS.md`.

## Regras de segurança (obrigatórias)

1. **Nunca** gravar chaves, tokens, senhas, service accounts ou Admin SDK no código, em commits, logs ou documentação.
2. Configuração só por variáveis de ambiente (`.env`). O `.env` real fica no `.gitignore`; o `.env.example` traz só os nomes das chaves, com valores vazios.
3. Nunca colocar segredo em variável `VITE_*` — tudo o que é `VITE_*` vai para o navegador.
4. Não usar dados reais de pessoas ou da empresa em testes; usar os emuladores locais.
5. Não enfraquecer `firestore.rules` para "fazer funcionar".

## Fluxo de trabalho (Vibe Coding GCB)

- Trabalhar na branch `dev`; nada vai direto para `main`.
- Seguir os 43 passos do pente-fino, na ordem, registrando cada um em [`docs/PLANO.md`](docs/PLANO.md) (status, commit e nota de validação).
- Um passo = um commit pequeno, com mensagem clara. Validar (build, lint, testes) antes de marcar como **Concluído**.
- Manter atualizados os documentos: [`docs/PRD.md`](docs/PRD.md), [`docs/DRS.md`](docs/DRS.md), [`docs/PLANO_DE_TESTES.md`](docs/PLANO_DE_TESTES.md) e [`docs/VERSOES.md`](docs/VERSOES.md).
- Mudanças de código só dentro do escopo do passo em andamento; não "aproveitar" para refatorar o que não foi pedido.
- Em caso de dúvida sobre segurança, dados pessoais ou stack: parar e perguntar ao Brandassi.
