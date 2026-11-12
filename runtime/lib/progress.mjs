import { dim, green, say } from "./ui.mjs";

// Operações demoradas (compilar, baixar dependências, esperar a ponte ou o frontend
// subirem) nunca ficam em silêncio: o launcher diz o que começou e, a cada poucos
// segundos, que ainda está trabalhando e por quê, com uma pista diferente a cada vez.
//
//   Compilando fontes Java...
//   41 arquivos detectados
//   (5 s depois)   Ainda compilando...
//   (10 s depois)  Aguardando Maven...
//   (15 s depois)  Build em andamento.
//                  Isso é normal após alterações de dependências.
//   ✓ Build da ponte concluído (17s)

const EVERY_MS = Number(process.env.DEVLIFE_PROGRESS_MS) > 0 ? Number(process.env.DEVLIFE_PROGRESS_MS) : 5000;

export const seconds = (ms) => `${Math.max(1, Math.round(ms / 1000))}s`;

const lines = (value) => (Array.isArray(value) ? value : [value]);

// start: a frase (ou as frases) que abre a operação. ticks: o que dizer a cada aviso, na
// ordem; cada item é uma frase ou uma lista de frases (uma por linha). Passados os ticks,
// só "still" com o tempo decorrido. done: a frase de sucesso, ou uma função do resultado
// que devolve null quando falhou; sem done, nada é dito ao terminar.
export async function withProgress({ start, ticks = [], still, done }, task) {
  const began = Date.now();
  let count = 0;

  say("");
  lines(start).forEach((line, index) => say(index === 0 ? `  ${line}` : `  ${dim(line)}`));

  const timer = setInterval(() => {
    const tick = ticks[count];

    count += 1;
    say("");

    if (tick === undefined) {
      say(`  ${still ?? "Ainda trabalhando..."} ${dim(`(${seconds(Date.now() - began)})`)}`);
    } else {
      lines(tick).forEach((line, index) => say(index === 0 ? `  ${line}` : `  ${dim(line)}`));
    }
  }, EVERY_MS);

  let result;

  try {
    result = await task();
  } finally {
    clearInterval(timer);
  }

  // Só um sucesso é celebrado: quem chama devolve null (ou lança) quando falhou.
  const text = typeof done === "function" ? done(result) : done;

  if (text) {
    say(`  ${green("✓")} ${text} ${dim(`(${seconds(Date.now() - began)})`)}`);
  }

  return result;
}
