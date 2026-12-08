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
- **Vídeos das aulas.** São 116 arquivos (4,4 GB, até 128 MB cada): não cabem no Git nem no deploy da Vercel. Em `frontend/public/videos/` eles são links simbólicos para uma pasta local (`devlife-downloader`) e só funcionam no computador que a tem. Sem configuração, o build da Vercel gera um manifesto vazio e as aulas aparecem sem vídeo. Para publicá-los:
  1. Envie os arquivos para um armazenamento de objetos público (por exemplo, um bucket do Cloudflare R2 com domínio público), mantendo os nomes `<id-do-conceito>.mp4`, na raiz da URL base. Com o `rclone`, siga os links simbólicos: `rclone copy -L frontend/public/videos r2:SEU-BUCKET --include "*.mp4" --progress`.
  2. Habilite CORS/Range (requisições parciais) no bucket para permitir seek no player.
  3. Na Vercel (Settings → Environment Variables), defina `VITE_VIDEOS_BASE_URL=https://SEU-DOMINIO-DE-VIDEOS` (sem barra final) e faça um novo deploy. Com a variável definida, o build mantém o `videoManifest.json` versionado (116 aulas) e o app passa a ler os vídeos dessa URL.
- Não há deploy público realizado ou validado por esta alteração. Defina credenciais seguras, proteção da API, backups e recuperação antes de armazenar dados reais.

O registro anterior do cluster e dos volumes permanece em [hospedagem-kubernetes.md](hospedagem-kubernetes.md), apenas para consulta histórica.

## Hospedar o backend Java e o MySQL

O backend é um servidor HTTP Java (`com.devlife.persistence.StorageServerRunner`) que fala com MySQL por JDBC. Ele precisa de um provedor que rode um processo Java de longa duração e de um MySQL acessível a ele. A Vercel não serve para isso. Nenhum provedor foi escolhido ou testado por este projeto; confira os requisitos atuais de cada um antes de decidir.

**1. Escolher onde rodar.** Procure um serviço que ofereça um processo contínuo com HTTPS e um MySQL no mesmo projeto. Conferido em 7/12/2026 nas páginas de preços dos provedores (os planos mudam; revise antes de contratar):

| Opção | Serve para "sempre no ar"? |
|---|---|
| **Supabase** | **Não.** É PostgreSQL e não roda um processo Java. O backend usa o driver do MySQL e SQL próprio do MySQL (`ON DUPLICATE KEY`, `INSERT IGNORE` etc. em `AuthStore`, `GovernanceStore`, `SyncService` e `OwnershipMigration`); usá-lo exigiria reescrever a camada de persistência. |
| **Render (plano Free)** | **Não.** O serviço dorme após 15 minutos sem tráfego e leva cerca de 1 minuto para acordar; o próprio Render diz para não usar o plano Free em produção. O banco gerenciado gratuito é PostgreSQL, não MySQL. |
| **Railway (plano Hobby, US$ 5/mês + uso)** | **Sim, é a opção mais simples**: backend e MySQL no mesmo projeto, sem dormir no plano pago. O plano Free dorme quando ocioso. O uso é cobrado por recurso (RAM, CPU, disco); espere algo na faixa de dezenas de dólares por mês no total, a confirmar na calculadora do provedor. |
| **Fly.io, VPS (Hetzner, DigitalOcean etc.)** | Funcionam para "sempre no ar", com mais trabalho de configuração (e, no VPS, de manutenção e segurança). Preços não verificados aqui. |

Em qualquer plano gratuito que durma, o primeiro acesso depois de um período parado demora e pode estourar o tempo do proxy da Vercel; para "sempre funcionando", use um plano pago sem suspensão.

O ponto mais delicado é o build:

- O projeto exige **Java 25** (`maven.compiler.release` no `pom.xml`). Muitos builders automáticos ainda não oferecem esse JDK.
- O `.jar` gerado pelo Maven **não é executável**: não tem `Main-Class` nem as dependências embutidas. O comando de início precisa usar o classpath completo: `java -cp "target/classes:target/lib/*" com.devlife.persistence.StorageServerRunner`, depois de gerar `target/lib` com `mvn -DskipTests compile org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies -DincludeScope=runtime -DoutputDirectory=target/lib`.
- A forma mais previsível é um `Dockerfile` multi-stage (JDK 25 para compilar, JRE 25 para executar) construído pelo próprio provedor. O Dockerfile local foi removido junto com o Kubernetes; esse seria um arquivo novo, só para o build na nuvem.

**2. Variáveis de ambiente do backend** (cadastradas no painel do provedor, nunca no repositório):

| Variável | Valor |
|---|---|
| `DEVLIFE_STORAGE_MODE` | `mysql` (ou `hybrid`) |
| `DEVLIFE_API_HOST` | `0.0.0.0` |
| `DEVLIFE_API_PORT` | a porta que o provedor expõe (se ele injeta `PORT`, use o mesmo valor) |
| `DEVLIFE_MYSQL_HOST`, `DEVLIFE_MYSQL_PORT`, `DEVLIFE_MYSQL_DATABASE` | dados do MySQL do provedor |
| `DEVLIFE_MYSQL_USER`, `DEVLIFE_MYSQL_PASSWORD` | credenciais **novas e fortes** |
| `DEVLIFE_MYSQL_PARAMS` | por exemplo `useSSL=true` se o MySQL exigir TLS |

Na inicialização o backend espera o MySQL (10 tentativas de 3 s) e cria as tabelas sozinho. Confirme que `GET https://SEU-BACKEND/api/health` responde `database: UP`.

**3. Ligar o frontend ao backend.** Em `frontend/vercel.json`, a regra de `/api` precisa vir **antes** do rewrite geral, para a API não cair no `index.html`:

```json
{
  "buildCommand": "([ -n \"$VITE_VIDEOS_BASE_URL\" ] || npm run videos:manifest) && npm run build",
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://SEU-BACKEND/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

Assim o navegador continua chamando `/api` na mesma origem do site, sem problemas de CORS, que é o que o app tenta primeiro. Depois, na Vercel (Settings → Environment Variables), defina `VITE_STORAGE_MODE=hybrid` e faça um novo deploy: o padrão é `local`, e nesse modo o frontend nem fala com o backend.

**4. Antes de divulgar o link:**

- **Crie o administrador imediatamente.** Enquanto não existe administrador, a tela `/login` oferece o primeiro acesso para qualquer pessoa. Em um endereço público, faça esse cadastro você mesmo antes de compartilhar a URL.
- Não exponha a porta do MySQL na internet; só o backend deve alcançá-lo.
- Ative backup do banco no provedor e teste uma restauração. Nenhum dado local é migrado automaticamente: o banco publicado começa vazio.
- Teste de ponta a ponta no endereço da Vercel: login, abrir uma rota direto, gravar progresso, recarregar e conferir que persistiu.
