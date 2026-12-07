# Publicação do frontend na Vercel

O frontend React/Vite pode ser publicado como site estático conectando o repositório Git à Vercel:

1. Confirme e envie ao repositório os arquivos do projeto necessários ao build, incluindo `frontend/vercel.json`. Arquivos ignorados ou não adicionados ao Git não estarão disponíveis na Vercel.
2. Na Vercel, importe o repositório e selecione `frontend` como diretório raiz do projeto.
3. Use o preset Vite, `npm run build` como comando de build e `dist` como diretório de saída. Após o deploy, a Vercel disponibiliza uma URL HTTPS.
4. Teste o endereço gerado, inclusive uma rota interna aberta diretamente e recarregada. O rewrite configurado encaminha essas rotas ao `index.html`.

## Limitações importantes

- **O site estático não publica o backend Java nem o MySQL.** O login e outras funções que dependem de `/api` não funcionarão apenas com o rewrite de SPA: chamadas à API cairão no `index.html`, não na API. É necessário hospedar o backend separadamente, configurar um encaminhamento apropriado de `/api` antes do rewrite geral ou integrar uma URL de API HTTPS compatível com CORS, e testar autenticação e persistência de ponta a ponta. Não é suficiente informar uma URL sem verificar a resolução da API, o proxy e o comportamento do navegador.
- O modo padrão de persistência do frontend é `local`; os modos `hybrid` e `mysql` dependem de um backend disponível. Variáveis `VITE_*` são incorporadas ao frontend no build e não devem conter segredos.
- O Diário de Bordo usa `localStorage` do navegador. Dados locais de `localhost` não são automaticamente transferidos para o domínio da Vercel nem sincronizados entre dispositivos.
- A publicação das mídias depende de os arquivos necessários estarem disponíveis no repositório ou em um serviço apropriado. Confirme os vídeos no deploy antes de compartilhar o endereço.
- Não há deploy público realizado ou validado por esta alteração. Defina credenciais seguras, proteção da API, backups e recuperação antes de armazenar dados reais.

O registro anterior do cluster e dos volumes permanece em [hospedagem-kubernetes.md](hospedagem-kubernetes.md), apenas para consulta histórica.
