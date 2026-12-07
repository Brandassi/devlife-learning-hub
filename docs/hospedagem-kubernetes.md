# DevLife: implantação e publicação com Kubernetes

> **Histórico — infraestrutura local descontinuada.** Os manifestos, imagens e scripts de implantação descritos abaixo foram removidos do repositório. As instruções e links operacionais deste registro não devem ser usados para novos deploys. A estratégia atual é descrita em [Publicação na Vercel](publicacao-vercel.md). A remoção dos arquivos não remove automaticamente os clusters ou volumes existentes.

Registro do ambiente local, do caminho para compartilhar a aplicação e das pendências para uma hospedagem confiável. Este documento não pressupõe que a aplicação já esteja publicada na internet.

## 1. Estado atual

Na verificação de 7 de dezembro de 2026:

- Docker Desktop com integração WSL e Minikube com driver Docker disponíveis; namespace `devlife`.
- MySQL, backend e frontend com pods `1/1 Running`; Ingress NGINX ativo.
- A aplicação e `/api/health` responderam HTTP 200 em `http://localhost:8080`; o health informou `database: UP`. A tela de login foi aberta, mas isso não substitui um teste de login e sincronização de ponta a ponta.
- A porta 80 local está ocupada por outro serviço (Kong). Por isso, `http://localhost` não foi validado para o DevLife. O endereço `localhost` só funciona na própria máquina e **não é um link compartilhável**.
- O acesso em `localhost:8080` usa um `kubectl port-forward`: ele precisa permanecer em execução e pode cair ao reiniciar o controlador Ingress ou a máquina.
- O `pom.xml` e a imagem do backend exigem **Java 25**, apesar de referências anteriores a Java 21.
- Os arquivos de implantação estão presentes no diretório de trabalho, mas vários ainda não foram adicionados ao Git. Adicione e revise os arquivos necessários antes de esperar que outra máquina ou uma esteira os receba; não versionar credenciais.

O cluster é local: fechar o computador, parar o Docker ou perder o encaminhamento interrompe o acesso. Não há domínio público, HTTPS, deploy em nuvem ou garantia de disponibilidade configurados.

## 2. O que foi implementado

Fluxo de rede atual:

```text
navegador -> Ingress NGINX -> /api -> Service devlife-backend:8080 -> Java -> MySQL
                           -> /    -> Service devlife-frontend-svc:80 -> NGINX/React
```

- O antigo diretório `k8s/` continha namespace, ConfigMap/Secret, MySQL com PVC e probes, backend com initContainer que aguardava o MySQL, frontend e Ingress. Existiam os Services `devlife-backend`, `devlife-backend-svc` e `devlife-frontend-svc`.
- O Ingress aceita somente os hosts `localhost` e `devlife.local`, sem TLS configurado. O NGINX do frontend suporta as rotas da aplicação e encaminha `/api/` ao backend.
- O backend compilava no host com Maven e Java 25; o antigo Dockerfile copiava `target/classes` e `target/lib` para a imagem. Há retry de conexão e instalação idempotente do schema na inicialização.
- O antigo Dockerfile do frontend compilava o React em modo `hybrid` e excluía arquivos `.env` locais do contexto do build.
- O build atual remove o conteúdo de `public/videos` e cria um arquivo placeholder. **Os vídeos não estão publicados por esse build**; definir uma distribuição de mídia é uma pendência.
- Os antigos scripts de deploy e verificação automatizavam o build, a aplicação dos manifestos e os testes de pods e HTTP.
- Para resolver falhas de certificados da rede corporativa, foram adicionadas ao Minikube as autoridades já confiáveis no WSL; não foi desativada a verificação TLS. Esse ajuste pertence ao cluster local e pode ser perdido se ele for recriado.

## 3. Banco e dados: atenção antes de qualquer redeploy

O PVC original `devlife-mysql-pvc` apresentou erro do InnoDB após uma inicialização interrompida. Ele foi preservado, **não restaurado**. O deployment atual usa `devlife-mysql-pvc-recovery`, um volume novo com banco novo. Dados de outros clusters ou do PVC original **não foram migrados**.

Para repetir o deploy neste cluster sem trocar inadvertidamente o volume:

```bash
DEVLIFE_MYSQL_PVC=devlife-mysql-pvc-recovery bash scripts/deploy-k8s.sh
```

Sem essa variável, o script volta a apontar para `devlife-mysql-pvc`. Aplicar `k8s/02-mysql.yaml` diretamente também usa o PVC original. Não remova nenhum PVC nem recrie o cluster antes de identificar os dados necessários e verificar um backup restaurável. O uso de um novo banco também pode exigir configuração inicial das contas; ver [autenticação](authentication.md).

Parte da plataforma usa persistência híbrida, mas o **Diário de Bordo** (`devlife.study_notes.v1`) está apenas no `localStorage` do navegador. Não presume sincronização entre dispositivos ou recuperação pelo MySQL. Dados em `localhost:8080` também pertencem a uma origem diferente dos dados em `localhost:5173` ou em um futuro domínio público; valide a migração de dados por usuário antes da troca.

## 4. Operação local e diagnóstico

Pré-requisitos: Docker Desktop ativo com WSL integrado, `docker`, `kubectl`, `minikube`, Java 25 e Maven. Execute na raiz do repositório, em Bash/WSL:

```bash
minikube status
kubectl --context minikube -n devlife get pods,pvc,ingress
```

Para recuperar o acesso alternativo, mantenha este comando em um terminal separado:

```bash
kubectl --context minikube -n ingress-nginx port-forward svc/ingress-nginx-controller 8080:80
```

Em outro terminal:

```bash
DEVLIFE_VERIFY_URL=http://localhost:8080 bash scripts/verify-k8s.sh
curl -fsS http://localhost:8080/api/health
```

Se falhar, examine, sem imprimir senhas ou tokens:

```bash
kubectl --context minikube -n devlife get pods
kubectl --context minikube -n devlife describe pod NOME_DO_POD
kubectl --context minikube -n devlife logs deploy/devlife-backend --tail=50
kubectl --context minikube -n devlife logs deploy/devlife-mysql --tail=50
kubectl --context minikube -n ingress-nginx get pods
```

O script de deploy também recomenda `minikube tunnel`, que requer o túnel ativo e pode exigir privilégios de administrador no Windows. Ele **não transforma `localhost` em um endereço público**; além disso, a porta 80 precisa estar disponível e o caminho de rede deve ser testado. O plano alternativo acima foi o caminho efetivamente validado.

Se downloads de imagens falharem por CA corporativa, configure a CA de confiança correta no runtime e na cadeia de build; não desabilite TLS. Intermitência de rede/Docker e pressão de memória já causaram timeouts: verifique `docker version`, recursos e eventos dos pods antes de repetir. O deploy pode demorar enquanto baixa imagens.

## 5. Como obter um link compartilhável

### Opção A — demonstração temporária

Um túnel HTTPS externo de um provedor confiável pode expor temporariamente o serviço local, sujeito às regras da organização. É necessário:

1. Manter Docker, Minikube, Ingress e o encaminhamento local disponíveis, inclusive durante toda a demonstração.
2. Selecionar e configurar um serviço de túnel autorizado, com autenticação ou restrição de acesso apropriada. Não colocar tokens do túnel no repositório.
3. Configurar o host público atribuído no Ingress ou configurar o túnel para enviar um `Host` aceito pelo Ingress; testar também `/api`. O Ingress atual não aceita arbitrariamente o domínio novo.
4. Verificar HTTPS, login, navegação e API pelo link usando outro dispositivo/rede e uma conta de teste. Remover o acesso ao terminar.

Esse caminho depende da máquina local e do provedor, não é uma hospedagem permanente e não deve expor dados reais enquanto as pendências de segurança abaixo não forem resolvidas.

### Opção B — endereço permanente recomendado

1. Escolher provedor, região, orçamento, domínio e requisitos de disponibilidade; provisionar Kubernetes gerenciado ou outra infraestrutura apropriada, um registro de imagens e armazenamento persistente compatível.
2. Construir imagens reproduzíveis na CI, publicar no registro com **tags imutáveis ou digests**, configurar permissões de pull e aplicar manifestos específicos de produção. `minikube image load` e imagens `latest` locais não são um fluxo de produção.
3. Instalar um controlador Ingress suportado, disponibilizá-lo por LoadBalancer/IP público, apontar o DNS do domínio para ele e configurar o host real e HTTPS/TLS com certificado válido e renovação monitorada. O Ingress atual só serve HTTP para os dois hosts locais.
4. Provisionar banco gerenciado ou MySQL com armazenamento e backup adequados. Criar credenciais por ambiente; executar migrações e restaurar os dados de origem **somente após backup e teste de restauração**. Não compartilhar o PVC local entre clusters.
5. Publicar e testar a aplicação pelo domínio HTTPS, inclusive `/api`, login, permissões, gravação e leitura após reinício, sincronização, navegação direta e mídias.

## 6. Checklist antes de considerar hospedado com segurança e confiabilidade

### Bloqueadores de publicação

- [ ] Remover credenciais fixas dos manifestos e substituí-las por segredos provisionados fora do repositório; rotacionar credenciais existentes antes de qualquer exposição. Kubernetes Secret não é um cofre por si só: restringir RBAC e criptografar segredos em repouso ou usar um gerenciador dedicado.
- [ ] Proteger o primeiro acesso administrativo antes de expor a aplicação; verificar contas, política de autenticação, recuperação de acesso e autorização no servidor.
- [ ] Configurar HTTPS de ponta a ponta conforme a arquitetura, DNS e host do Ingress; verificar tratamento de proxy e origens permitidas para o domínio público.
- [ ] Definir onde ficam os vídeos e demais arquivos de mídia e testar sua disponibilidade no build publicado.
- [ ] Planejar importação e reconciliação de dados do ambiente anterior; incluir o Diário de Bordo no plano, pois ainda é local ao navegador.
- [ ] Revisar segurança antes da exposição: permissões de rede e de serviço, controle de acesso administrativo, limitação de requisições e proteção de segredos, logs e backups. Não tornar o MySQL público.

### Operação contínua

- [ ] Definir backup automatizado, retenção, criptografia e **teste periódico de restauração**; documentar RPO/RTO e responsabilidade.
- [ ] Configurar requests/limits, capacidade, escalabilidade, alta disponibilidade compatível com a aplicação e banco, atualizações e plano de rollback.
- [ ] Automatizar build, testes, análise de dependências/imagens e deploy; fixar versões/digests e registrar origem das imagens.
- [ ] Instalar métricas, logs centralizados, alertas, monitoramento externo de HTTPS e `/api/health`, e procedimentos de incidentes. HTTP 200 isoladamente não comprova banco operacional: avaliar também o conteúdo de health e um teste real de leitura/escrita.
- [ ] Testar recuperação após reinício, perda de nó e restauração de backup; manter acesso ao domínio e certificados sob responsabilidade definida.
- [ ] Revisar privacidade, retenção e acesso aos dados de aprendizes antes do uso por terceiros.

## 7. Critérios de aceite sugeridos

Antes de compartilhar o endereço definitivo, registrar evidências de que:

1. O domínio HTTPS abre de uma rede externa e o certificado é válido.
2. Uma conta de teste entra, encontra as rotas, faz uma operação autorizada e não acessa recursos de outro perfil.
3. Uma gravação persistida pode ser lida após reiniciar os pods, e um backup foi restaurado em ambiente separado.
4. Os vídeos funcionam e os dados que permanecem apenas no navegador estão explicitamente identificados.
5. A esteira implanta uma imagem identificável e é possível fazer rollback; alertas e responsáveis estão definidos.

Esses itens ainda são trabalho futuro; o teste local de pods e health não comprova que a aplicação esteja pronta para produção.
