# DRS — Desenho de arquitetura do Dev-Life

> Criada por usuário de negócio — sem suporte de Tecnologia.

## 1. Stack homologada

| Camada | Tecnologia |
|--------|-----------|
| Front-end | JavaScript/TypeScript + **Vite** + **React** (código em `frontend/`; o código atual usa TypeScript) |
| Autenticação | **Firebase Authentication** (e-mail e senha) |
| Banco de dados | **Cloud Firestore** (plano Spark, sem servidor próprio) |
| Hospedagem | Firebase Hosting (SPA com fallback para `index.html`) |
| Desenvolvimento local | **Firebase Emulator Suite**: Auth `9099`, Firestore `8080`, Hosting `5000` |

## 2. Visão geral

```
Navegador (React + Vite)
   │  Firebase Auth  ──► login e identidade (uid)
   │  Firestore SDK  ──► users/{uid}/…  (dados de aprendizado por conta)
   ▼
Firebase (produção)  ou  Emulator Suite (local, VITE_FIREBASE_USE_EMULATORS=true)
```

Não há servidor próprio: tudo roda no navegador e a **única barreira de acesso aos dados é `frontend/firestore.rules`**,
testada contra o emulador (`frontend/firebase-tests`).

## 3. Segurança e credenciais

- **Credenciais NUNCA são salvas no código.** Toda configuração fica em variáveis de ambiente (`.env`).
- O `.env` real está no `.gitignore`; o repositório versiona só o [`.env.example`](../.env.example), com as chaves e **valores vazios**.
- As variáveis `VITE_FIREBASE_*` identificam o projeto web e vão para o navegador; por isso **nunca** colocar nelas Admin SDK, service account, token ou senha.
- Acesso a dados: sempre por `uid` autenticado, conforme `firestore.rules`; não relaxar as regras.
- Desenvolvimento e testes usam os emuladores locais, sem dados reais.

## 4. Variáveis de ambiente

Ver [`.env.example`](../.env.example): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
`VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_USE_EMULATORS`, `VITE_FIREBASE_EMULATOR_HOST`, entre outras de modo de armazenamento.

## 5. Decisões e mudanças de stack

Qualquer tecnologia nova deve ser registrada aqui com justificativa e aprovação antes de ser adotada.

| Data | Decisão | Justificativa | Aprovação |
|------|---------|---------------|-----------|
| — | — | — | — |
