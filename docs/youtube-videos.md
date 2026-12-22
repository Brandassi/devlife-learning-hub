# Videoaulas no YouTube (modo Firebase)

As 116 aulas de Java SE (Universidade XTI) tocam o **player oficial do YouTube** quando o app roda no modo Firebase. Nos outros
modos (`local`, `mysql`, `hybrid`) continuam os MP4. Nada aqui muda rotas, catálogo, exercícios, notas ou o progresso existente.

## O mapa

`frontend/src/data/youtubeVideoMap.json` liga cada `conceptId` ao vídeo (`aula`, `titulo`, `videoId`). É um arquivo do repositório:
nada depende da posição da playlist em tempo de execução. Os links do YouTube **não** entram em `videoManifest.json` (MP4) nem em
`VITE_VIDEOS_BASE_URL`.

`scripts/youtubeVideoMap.test.mjs` valida: 116 entradas numeradas de 001 a 116 sem repetição, IDs de 11 caracteres e únicos,
cada `conceptId` existe no catálogo na mesma ordem e com o mesmo título, e a primeira (001) e a última (116) aulas.

Validação feita contra o YouTube (oEmbed) em 11/12/2026: **os 116 vídeos existem, estão públicos e permitem incorporação** (HTTP 200
para todos), e todos os títulos do YouTube são "Universidade XTI - JAVA - NNN - …". Nenhum vídeo indisponível ou não incorporável.
O canal que publica é **Java&Cia**: confirme que é o canal que você autorizou usar.

## O player

`YouTubeLesson.tsx` usa o embed oficial do YouTube com controles nativos e o host de privacidade `youtube-nocookie.com`.
Com o rastreamento desligado (padrão), usa um iframe simples; não carrega a IFrame Player API nem ativa comunicação JavaScript
com o player. A API só é carregada quando `VITE_YOUTUBE_PROGRESS_TRACKING=true`, usando o host de privacidade. O vídeo é criado
apenas ao abrir sua aula.
Não baixa, não reenvia e não altera o player. Teclado e celular são os do próprio player.

Se o embed falhar (API bloqueada pela rede, vídeo removido/privado, incorporação desabilitada: códigos 2, 5, 100, 101, 150), a aula mostra a
mensagem e o link **Assistir no YouTube**. Nada é marcado como concluído e nenhum progresso é gravado.

## Progresso: ligado por uma flag, desligada em produção

`VITE_YOUTUBE_PROGRESS_TRACKING=true` liga a contagem. **Sem a flag (padrão, e como está em produção) o embed é só um player:** nada
do que a pessoa assiste é medido ou salvo.

Com a flag ligada, a conclusão **não** é a posição do vídeo (que só diz onde retomar, e pular para o fim não prova nada). É a **cobertura
assistida**, medida em `services/videoCoverage.ts`:

- conta a **união dos trechos que tocaram durante `PLAYING`**, pelo tempo real e pela velocidade (2× conta normalmente);
- ignora saltos, pausa, buffering e `ENDED` isolado: só conta quando a posição avança o que o relógio e a velocidade permitem;
- repetir um trecho não aumenta a cobertura;
- conclui só quando `cobertura / duração >= 98%`, comparado como `cobertura × 100 >= 98 × duração`, **sem arredondar antes**
  (97,99% não conclui; o percentual mostrado é sempre arredondado para baixo). Conclui uma vez;
- uma aula **já concluída nunca é alterada**; um vídeo diferente (ou um MP4 visto antes) **não reaproveita a porcentagem**: começa
  vazio. Abrir a aula, bufferizar ou arrastar sem assistir não grava nem substitui nada.

O bloco de progresso deixa o modo explícito: com o rastreamento YouTube desligado, informa que a conclusão é manual e não mostra um
percentual de cobertura; com ele ligado, mostra a cobertura efetiva e o limite de conclusão. Os vídeos MP4 mantêm o progresso legado
baseado na posição do player, identificado como posição e não como cobertura assistida.

O registro de progresso da aula (`progress/<conceptId>`) ganha o campo `video: { source, id, coverage }` — por conta (uid),
conceito e vídeo. Os checkpoints são gravados na pausa, a cada ~10 s tocando, ao sair da aba/página e ao trocar de aula, nunca a
cada leitura do player; seguem pela sincronização e pelas regras do Firestore já existentes (nada novo foi aberto). Dois aparelhos que
assistiram trechos diferentes do **mesmo** vídeo têm os trechos unidos pela regra de merge (`mergeRules.progress`).

Testes: `scripts/youtubeCoverage.test.mjs` (97,99% × 98%, pular para o fim, rever o trecho, 2×, fechar e retomar, outro vídeo,
aula concluída, merge) e `firebase-tests/youtubeProgress.test.mjs` (por conta, conceito e vídeo; outra conta não vê nada; trechos de
dois aparelhos unidos), no emulador.

## Por que a flag fica desligada (e o que falta)

Medir o que cada pessoa assiste e guardar isso na conta dela é um tratamento de dados que as políticas do YouTube API Services (Termos
de Serviço e Developer Policies) regulam: o cliente da API precisa de **política de privacidade** que diga claramente quais
informações do usuário coleta e armazena e por quê, com o link da Política de Privacidade do Google e dos Termos do YouTube, e
oferecer um jeito de a pessoa pedir a exclusão desses dados. O app **ainda não tem essa política** nem um aviso de consentimento. Não foi
possível concluir, só pelas políticas públicas, que o progresso individual por visualização é permitido sem isso, então:

1. a flag fica **desligada em produção** e os embeds ficam disponíveis sem rastreamento automático;
2. **a conclusão continua pelos exercícios** (e pelo botão "Concluir aula" que já existe), sem trocar a regra por conta própria;
3. nenhuma recompensa, ponto ou desbloqueio é ligado a visualizações (a conclusão por cobertura só existe com a flag ligada).

Para ligar: política de privacidade publicada e aceita no login, aviso de que o tempo assistido é guardado, caminho para excluir esses
dados (o campo `video` do progresso), revisão de conformidade, e então `VITE_YOUTUBE_PROGRESS_TRACKING=true` no build.

## Testado e não testado

Testado: o embed da aula 001 e da 116 carrega (player do `youtube-nocookie`, 16:9, sem rolagem horizontal em 390 px) e a falha da
API mostra a mensagem e o link, sem gravar progresso. **Não foi possível** testar a reprodução real neste ambiente: o player ficou em
"carregando" (a rede/ambiente não entrega o fluxo de vídeo), por isso a contagem com vídeo tocando foi verificada com o tracker
alimentado por posições e tempos (testes de contrato), e ainda precisa de uma passada manual em desktop, Safari e iPhone antes de ligar a flag.
