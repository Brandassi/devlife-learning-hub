#!/usr/bin/env node
// Builds src/generated/conceptResources.json: the external study material of every
// concept, split in the two sections of the concept page.
//   { "<conceptId>": { "references": [...], "resources": [...] } }
//
//   references  official material  { type: oracle | dev-java | javadoc, title, url }
//   resources   practice           { type: project | hackerrank | beecrowd | exercism | leetcode,
//                                    title, description, url }   (a project has no url)
//
// The material is curated per topic below; every concept belongs to exactly one topic.
//
// Usage: node scripts/buildConceptResources.mjs [--check] [--check-links]
// --check        exits non-zero when the file is stale or a concept is not covered.
// --check-links  also requests the Oracle, Dev.java, JUnit, HackerRank and Exercism links
//                (needs network; Beecrowd and LeetCode answer with a login redirect or
//                a blanket redirect, so they cannot be probed).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputPath = join(root, 'src', 'generated', 'conceptResources.json')
const checkOnly = process.argv.includes('--check')
const checkLinks = process.argv.includes('--check-links')

const TUTORIAL = 'https://docs.oracle.com/javase/tutorial'
const JAVADOC = 'https://docs.oracle.com/en/java/javase/21/docs/api'
const DEV_JAVA = 'https://dev.java/learn'

// References ----------------------------------------------------------------------

const oracle = (title, path) => ({ type: 'oracle', title, url: `${TUTORIAL}/${path}`, language: 'en' })
const oracleDoc = (title, url) => ({ type: 'oracle', title, url, language: 'en' })
const dev = (title, path) => ({ type: 'dev-java', title, url: `${DEV_JAVA}/${path}`, language: 'en' })
const junit = (title) => ({ type: 'junit', title, url: 'https://junit.org/junit5/docs/current/user-guide/', language: 'en' })

// "java.base/java/util/Scanner.html" -> "java.util.Scanner"
const javadoc = (path) => {
  const name = path.split('/').slice(1).join('.').replace(/\.html$/, '')

  return {
    type: 'javadoc',
    title: name.endsWith('.package-summary') ? name.replace('.package-summary', ' package') : name,
    url: `${JAVADOC}/${path}`,
    language: 'en',
  }
}

// Resources -----------------------------------------------------------------------

const project = (title, description) => ({ type: 'project', title, description, url: null })
const hackerrank = (slug, title, description) => ({
  type: 'hackerrank', title, description, url: `https://www.hackerrank.com/challenges/${slug}/problem`, language: 'en',
})
const beecrowd = (id, title, description) => ({
  type: 'beecrowd', title, description, url: `https://judge.beecrowd.com/en/problems/view/${id}`, language: 'en',
})
const exercism = (slug, title, description) => ({
  type: 'exercism', title, description, url: `https://exercism.org/tracks/java/concepts/${slug}`, language: 'en',
})
const leetcode = (tag, title, description) => ({
  type: 'leetcode', title, description, url: `https://leetcode.com/tag/${tag}/`, language: 'en',
})

// Topics --------------------------------------------------------------------------

const topics = [
  {
    concepts: ['introducao', 'hardware-e-software', 'instalacao-e-configuracao', 'hello-world', 'fundamentos-java'],
    references: [
      oracle('What Is Java Technology?', 'getStarted/intro/definition.html'),
      oracle('The "Hello World!" Application', 'getStarted/cupojava/index.html'),
      dev('Getting Started with Java', 'getting-started/'),
    ],
    resources: [
      project('Meu primeiro programa', 'Escreva um programa que imprima seu nome, sua idade e uma frase sobre por que quer aprender Java.'),
      beecrowd(1001, 'Extremely Basic', 'Leia dois números e imprima a soma: o primeiro problema para exercitar entrada e saída.'),
      exercism('basics', 'Basics', 'Trilha de introdução do Exercism com os primeiros exercícios de Java.'),
    ],
  },
  {
    concepts: ['ide-eclipse-instalacao', 'ide-eclipse-atalhos', 'debug-no-eclipse', 'organizacao-do-projeto-src-bin'],
    references: [
      dev('Getting Started with Java', 'getting-started/'),
      oracle('Creating and Using Packages', 'java/package/createpkgs.html'),
      oracle('PATH and CLASSPATH', 'essential/environment/paths.html'),
    ],
    resources: [
      project('Projeto com pacotes', 'Crie um projeto com os pacotes model, service e app, uma classe em cada um, e execute-o pela IDE e pelo terminal.'),
      project('Depuração passo a passo', 'Escreva um laço que soma os números de 1 a 10 e acompanhe o valor da soma com breakpoints e execução passo a passo.'),
    ],
  },
  {
    concepts: ['jar-classpath-e-versao'],
    references: [
      oracle('Packaging Programs in JAR Files', 'deployment/jar/index.html'),
      dev('The jar Tool', 'jvm/tools/core/jar/'),
      oracle('PATH and CLASSPATH', 'essential/environment/paths.html'),
    ],
    resources: [
      project('JAR executável', 'Empacote um programa de console em um JAR com Main-Class no manifesto e execute-o com java -jar.'),
    ],
  },
  {
    concepts: ['variaveis-e-sintaxe', 'constantes-e-modificador-final'],
    references: [
      oracle('Variables', 'java/nutsandbolts/variables.html'),
      dev('Variables', 'language-basics/variables/'),
      oracle('Primitive Data Types', 'java/nutsandbolts/datatypes.html'),
    ],
    resources: [
      project('Ficha de cadastro', 'Declare variáveis de tipos diferentes para nome, idade, altura e se a pessoa é estudante, e imprima a ficha formatada.'),
      hackerrank('java-datatypes', 'Java Datatypes', 'Descubra quais tipos primitivos comportam cada número informado.'),
      beecrowd(1003, 'Simple Sum', 'Declare variáveis, leia dois valores e imprima a soma.'),
    ],
  },
  {
    concepts: ['tipos-primitivos', 'wrapper-classes-envolucros-de-tipos-primitivos', 'autoboxing'],
    references: [
      oracle('Primitive Data Types', 'java/nutsandbolts/datatypes.html'),
      oracle('Autoboxing and Unboxing', 'java/data/autoboxing.html'),
      dev('Autoboxing and Unboxing', 'numbers-strings/autoboxing/'),
      javadoc('java.base/java/lang/Integer.html'),
    ],
    resources: [
      project('Conversor de tipos', 'Leia texto do usuário e converta para int, double e boolean com as classes wrapper, tratando entradas inválidas.'),
      hackerrank('java-datatypes', 'Java Datatypes', 'Relacione cada número ao menor tipo primitivo que o comporta.'),
      exercism('numbers', 'Numbers', 'Exercícios com tipos numéricos e conversões em Java.'),
    ],
  },
  {
    concepts: ['entrada-de-dados-com-scanner'],
    references: [
      oracle('Scanning', 'essential/io/scanning.html'),
      javadoc('java.base/java/util/Scanner.html'),
      javadoc('java.base/java/io/Console.html'),
    ],
    resources: [
      project('Média de notas', 'Leia três notas com Scanner e imprima a média e a situação do aluno.'),
      hackerrank('java-end-of-file', 'Java End-of-file', 'Leia linhas da entrada padrão até o fim do arquivo.'),
      beecrowd(1003, 'Simple Sum', 'Leia dois números da entrada padrão e imprima a soma.'),
    ],
  },
  {
    concepts: ['entrada-grafica-de-dados-com-joptionpane'],
    references: [
      javadoc('java.desktop/javax/swing/JOptionPane.html'),
      oracle('How to Make Dialogs', 'uiswing/components/dialog.html'),
    ],
    resources: [
      project('Cadastro por caixas de diálogo', 'Peça nome e idade com JOptionPane e mostre uma saudação em uma nova caixa de diálogo.'),
    ],
  },
  {
    concepts: ['system-runtime-properties-e-console'],
    references: [
      oracle('System Properties', 'essential/environment/sysprop.html'),
      javadoc('java.base/java/lang/System.html'),
      javadoc('java.base/java/lang/Runtime.html'),
      javadoc('java.base/java/io/Console.html'),
    ],
    resources: [
      project('Informações do sistema', 'Imprima a versão do Java, o sistema operacional, o diretório do usuário e a memória livre da JVM.'),
    ],
  },
  {
    concepts: [
      'operadores', 'operadores-matematicos', 'operadores-de-comparacao', 'operadores-logicos',
      'operadores-de-atribuicao', 'operadores-especiais', 'desafio-do-calculo-do-imc',
    ],
    references: [
      oracle('Operators', 'java/nutsandbolts/operators.html'),
      oracle('Expressions, Statements, and Blocks', 'java/nutsandbolts/expressions.html'),
    ],
    resources: [
      project('Calculadora de IMC', 'Calcule o índice de massa corporal a partir de peso e altura e classifique o resultado em faixas.'),
      beecrowd(1010, 'Simple Calculate', 'Calcule o valor total de uma compra a partir de quantidades e preços.'),
      beecrowd(1018, 'Banknotes', 'Use divisão e resto para decompor um valor em cédulas.'),
      exercism('numbers', 'Numbers', 'Exercícios com operações numéricas em Java.'),
    ],
  },
  {
    concepts: ['math', 'desafio-raiz-quadra-com-equacao-pell'],
    references: [
      javadoc('java.base/java/lang/Math.html'),
      oracle('Numbers', 'java/data/numbers.html'),
    ],
    resources: [
      project('Equação do segundo grau', 'Resolva ax² + bx + c = 0 com Math.sqrt e trate o caso de delta negativo.'),
      beecrowd(1036, "Bhaskara's Formula", 'Calcule as raízes de uma equação do segundo grau com a fórmula de Bhaskara.'),
      leetcode('math', 'Problemas de matemática', 'Problemas de cálculo e propriedades numéricas.'),
    ],
  },
  {
    concepts: ['string-principais-operacoes'],
    references: [
      oracle('Strings', 'java/data/strings.html'),
      dev('Strings', 'numbers-strings/strings/'),
      javadoc('java.base/java/lang/String.html'),
    ],
    resources: [
      project('Contador de palavras', 'Receba uma frase e mostre o número de caracteres, de palavras e a frase em maiúsculas e invertida.'),
      hackerrank('java-strings-introduction', 'Java Strings Introduction', 'Compare e manipule duas strings com os métodos principais.'),
      hackerrank('java-substring', 'Java Substring', 'Extraia trechos de uma string usando índices.'),
      exercism('strings', 'Strings', 'Exercícios sobre a classe String em Java.'),
    ],
  },
  {
    concepts: ['string-split-tokens-e-delimitadores'],
    references: [
      javadoc('java.base/java/lang/String.html'),
      javadoc('java.base/java/util/StringTokenizer.html'),
      oracle('Strings', 'java/data/strings.html'),
    ],
    resources: [
      project('Leitor de CSV simples', 'Divida linhas de um texto separado por vírgulas em campos e imprima cada registro.'),
      hackerrank('java-string-tokens', 'Java String Tokens', 'Divida uma frase em tokens usando delimitadores.'),
      leetcode('string', 'Problemas de strings', 'Problemas de manipulação de texto.'),
    ],
  },
  {
    concepts: ['stringbuffer-e-stringbuilder'],
    references: [
      oracle('The StringBuilder Class', 'java/data/buffers.html'),
      javadoc('java.base/java/lang/StringBuilder.html'),
      javadoc('java.base/java/lang/StringBuffer.html'),
    ],
    resources: [
      project('Montador de relatório', 'Monte um relatório com centenas de linhas usando StringBuilder e compare o tempo com a concatenação de String.'),
      hackerrank('java-string-reverse', 'Java String Reverse', 'Verifique se uma string é palíndromo invertendo-a.'),
    ],
  },
  {
    concepts: ['regular-expression-regex-expressao-regular'],
    references: [
      oracle('Lesson: Regular Expressions', 'essential/regex/index.html'),
      dev('Regular Expressions', 'regex/'),
      javadoc('java.base/java/util/regex/Pattern.html'),
      javadoc('java.base/java/util/regex/Matcher.html'),
    ],
    resources: [
      project('Validador de formulário', 'Valide e-mail, CPF e telefone digitados pelo usuário usando expressões regulares.'),
      hackerrank('java-regex', 'Java Regex', 'Valide endereços IP com uma expressão regular.'),
    ],
  },
  {
    concepts: ['date-calendar-get-set-clear-add-e-roll'],
    references: [
      javadoc('java.base/java/util/Date.html'),
      javadoc('java.base/java/util/Calendar.html'),
      dev('Date and Time', 'date-time/'),
    ],
    resources: [
      project('Calculadora de prazos', 'Some dias e meses a uma data com Calendar e mostre o dia da semana do resultado.'),
      hackerrank('java-date-and-time', 'Java Date and Time', 'Descubra o dia da semana de uma data informada.'),
    ],
  },
  {
    concepts: ['date-formatacao-dateformat-format-e-parse'],
    references: [
      oracle('Customizing Formats', 'i18n/format/dateFormat.html'),
      javadoc('java.base/java/text/DateFormat.html'),
      javadoc('java.base/java/text/SimpleDateFormat.html'),
    ],
    resources: [
      project('Agenda com datas', 'Leia datas digitadas como texto com parse e imprima-as em dois formatos diferentes.'),
    ],
  },
  {
    concepts: ['date-internacionalizacao-locale'],
    references: [
      oracle('Lesson: Internationalization', 'i18n/index.html'),
      oracle('Creating a Locale', 'i18n/locale/create.html'),
      javadoc('java.base/java/util/Locale.html'),
    ],
    resources: [
      project('Mesma data em vários países', 'Imprima a mesma data e a mesma moeda no formato do Brasil, dos Estados Unidos e da Alemanha.'),
    ],
  },
  {
    concepts: ['numberformat-parse-internacionalizacao'],
    references: [
      oracle('Numbers and Currencies', 'i18n/format/numberFormat.html'),
      javadoc('java.base/java/text/NumberFormat.html'),
      javadoc('java.base/java/util/Locale.html'),
    ],
    resources: [
      project('Conversor de moedas', 'Formate um valor em reais, dólares e euros e converta textos digitados de volta para número.'),
      hackerrank('java-currency-formatter', 'Java Currency Formatter', 'Formate um valor na moeda de quatro países.'),
    ],
  },
  {
    concepts: ['socket-e-socketserver', 'socket-chat-i', 'socket-chat-ii'],
    references: [
      oracle('All About Sockets', 'networking/sockets/index.html'),
      oracle('Writing the Server Side of a Socket', 'networking/sockets/clientServer.html'),
      javadoc('java.base/java/net/Socket.html'),
      javadoc('java.base/java/net/ServerSocket.html'),
    ],
    resources: [
      project('Servidor de eco', 'Faça um servidor que devolve cada linha recebida de um cliente e um cliente que a envia pelo console.'),
      project('Chat de console', 'Evolua o servidor de eco para um chat em que as mensagens de um cliente chegam aos demais.'),
    ],
  },
  {
    concepts: ['teste-unitario-com-junit', 'testsuite-com-junit'],
    references: [junit('JUnit User Guide')],
    resources: [
      project('Testes de uma calculadora', 'Escreva testes unitários para as quatro operações de uma calculadora, incluindo a divisão por zero.'),
      project('Suíte de testes', 'Reúna os testes de várias classes em uma suíte única e execute todos de uma vez.'),
    ],
  },
  {
    concepts: ['conclusao'],
    references: [
      dev('Learn Java', ''),
      dev('Features since Java 8', 'new-features/'),
    ],
    resources: [
      project('Projeto integrador', 'Construa um sistema de console que reúna classes, coleções, exceções, arquivos e testes do que você estudou.'),
    ],
  },

  // Estruturas de controle e arrays
  {
    concepts: ['array'],
    references: [
      oracle('Arrays', 'java/nutsandbolts/arrays.html'),
      dev('Arrays', 'language-basics/arrays/'),
      javadoc('java.base/java/util/Arrays.html'),
    ],
    resources: [
      project('Estatísticas de notas', 'Guarde as notas de uma turma em um array e calcule a maior, a menor e a média.'),
      hackerrank('java-1d-array-introduction', 'Java 1D Array (Part 1)', 'Percorra um array e some seus elementos.'),
      beecrowd(1177, 'Fill the Vector I', 'Preencha um vetor com valores calculados e imprima-o.'),
      exercism('arrays', 'Arrays', 'Exercícios com arrays em Java.'),
      leetcode('array', 'Problemas de arrays', 'Problemas de busca e transformação em arrays.'),
    ],
  },
  {
    concepts: ['array-multidimensional'],
    references: [
      oracle('Arrays', 'java/nutsandbolts/arrays.html'),
      dev('Arrays', 'language-basics/arrays/'),
      javadoc('java.base/java/util/Arrays.html'),
    ],
    resources: [
      project('Jogo da velha', 'Represente o tabuleiro com uma matriz 3x3 e verifique linhas, colunas e diagonais.'),
      hackerrank('java-2d-array', 'Java 2D Array', 'Some padrões em forma de ampulheta dentro de uma matriz.'),
      beecrowd(1181, 'Line in the Matrix', 'Calcule a soma e a média de uma linha da matriz.'),
      leetcode('matrix', 'Problemas de matrizes', 'Problemas de percurso e transformação de matrizes.'),
    ],
  },
  {
    concepts: ['if-else'],
    references: [
      oracle('The if-then and if-then-else Statements', 'java/nutsandbolts/if.html'),
      dev('Controlling the Flow', 'language-basics/controlling-flow/'),
    ],
    resources: [
      project('Classificador de notas', 'Leia uma nota e informe aprovado, recuperação ou reprovado conforme a faixa.'),
      hackerrank('java-if-else', 'Java If-Else', 'Decida o resultado a partir de condições encadeadas.'),
      beecrowd(1035, 'Selection Test 1', 'Combine várias condições para decidir uma resposta.'),
    ],
  },
  {
    concepts: ['switch'],
    references: [
      oracle('The switch Statement', 'java/nutsandbolts/switch.html'),
      dev('Controlling the Flow', 'language-basics/controlling-flow/'),
    ],
    resources: [
      project('Menu de opções', 'Mostre um menu numérico e trate cada opção escolhida com switch.'),
      beecrowd(1048, 'Salary Increase', 'Escolha o reajuste de acordo com a faixa de salário.'),
      exercism('switch-statement', 'Switch Statement', 'Exercícios com a instrução switch.'),
    ],
  },
  {
    concepts: ['for'],
    references: [
      oracle('The for Statement', 'java/nutsandbolts/for.html'),
      dev('Controlling the Flow', 'language-basics/controlling-flow/'),
    ],
    resources: [
      project('Tabuada', 'Imprima a tabuada de um número lido do usuário com um laço for.'),
      hackerrank('java-loops-i', 'Java Loops I', 'Imprima os dez primeiros múltiplos de um número.'),
      beecrowd(1078, 'Multiplication Table', 'Mostre a tabuada de um número de 1 a 10.'),
      exercism('for-loops', 'For Loops', 'Exercícios com laços for.'),
    ],
  },
  {
    concepts: ['foreach'],
    references: [
      oracle('The for Statement', 'java/nutsandbolts/for.html'),
      oracle('Arrays', 'java/nutsandbolts/arrays.html'),
    ],
    resources: [
      project('Lista de compras', 'Percorra um array de produtos com for-each e some o preço de cada item.'),
      exercism('foreach-loops', 'Foreach Loops', 'Exercícios com o laço for-each.'),
    ],
  },
  {
    concepts: ['while-do-while'],
    references: [
      oracle('The while and do-while Statements', 'java/nutsandbolts/while.html'),
      dev('Controlling the Flow', 'language-basics/controlling-flow/'),
    ],
    resources: [
      project('Adivinhe o número', 'Sorteie um número e repita a pergunta com do-while até o usuário acertar.'),
      hackerrank('java-loops', 'Java Loops II', 'Gere sequências repetindo cálculos com laços.'),
      beecrowd(1060, 'Positive Numbers', 'Leia valores até o fim e conte quantos são positivos.'),
    ],
  },
  {
    concepts: ['label-break-e-continue'],
    references: [
      oracle('Branching Statements', 'java/nutsandbolts/branch.html'),
      dev('Controlling the Flow', 'language-basics/controlling-flow/'),
    ],
    resources: [
      project('Busca em matriz', 'Procure um valor em uma matriz e encerre os dois laços ao encontrá-lo, usando um rótulo com break.'),
      beecrowd(1070, 'Six Odd Numbers', 'Percorra números e escolha apenas os ímpares.'),
    ],
  },
  {
    concepts: ['desafio-dos-dados'],
    references: [
      oracle('The for Statement', 'java/nutsandbolts/for.html'),
      javadoc('java.base/java/util/Random.html'),
      javadoc('java.base/java/lang/Math.html'),
    ],
    resources: [
      project('Simulador de dados', 'Role dois dados mil vezes e mostre quantas vezes cada soma apareceu.'),
    ],
  },
  {
    concepts: ['fibonacci'],
    references: [
      oracle('The while and do-while Statements', 'java/nutsandbolts/while.html'),
      oracle('The for Statement', 'java/nutsandbolts/for.html'),
    ],
    resources: [
      project('Sequência de Fibonacci', 'Gere os primeiros 30 termos da sequência com um laço e depois com recursão.'),
      beecrowd(1151, 'Easy Fibonacci', 'Imprima os primeiros termos da sequência de Fibonacci.'),
      leetcode('recursion', 'Problemas de recursão', 'Problemas que se resolvem dividindo o trabalho em chamadas menores.'),
    ],
  },

  // Coleções
  {
    concepts: ['collection-introducao'],
    references: [
      oracle('Collections Tutorial', 'collections/index.html'),
      oracle('Introduction to Collections', 'collections/intro/index.html'),
      dev('Collections Framework', 'api/collections-framework/'),
      javadoc('java.base/java/util/Collection.html'),
    ],
    resources: [
      project('Sistema de gerenciamento de tarefas', 'Implemente um sistema de tarefas usando ArrayList, HashSet e HashMap.'),
      exercism('lists', 'Lists', 'Exercícios com listas em Java.'),
    ],
  },
  {
    concepts: ['arraylist'],
    references: [
      oracle('List Implementations', 'collections/implementations/list.html'),
      javadoc('java.base/java/util/ArrayList.html'),
      dev('Collections Framework', 'api/collections-framework/'),
    ],
    resources: [
      project('Agenda de contatos', 'Guarde contatos em um ArrayList com cadastro, busca por nome e remoção.'),
      hackerrank('java-arraylist', 'Java ArrayList', 'Consulte elementos de listas aninhadas por posição.'),
      exercism('lists', 'Lists', 'Exercícios com listas em Java.'),
      leetcode('array', 'Problemas de arrays', 'Problemas de busca e transformação em sequências.'),
    ],
  },
  {
    concepts: ['collection-list'],
    references: [
      oracle('The List Interface', 'collections/interfaces/list.html'),
      javadoc('java.base/java/util/List.html'),
    ],
    resources: [
      project('Fila de reprodução', 'Mantenha uma lista de músicas com inserção em qualquer posição, remoção e troca de ordem.'),
      hackerrank('java-list', 'Java List', 'Insira e remova elementos de uma lista a partir de comandos.'),
      exercism('lists', 'Lists', 'Exercícios com listas em Java.'),
    ],
  },
  {
    concepts: ['collection-utilitario-collections'],
    references: [
      oracle('Algorithms', 'collections/algorithms/index.html'),
      javadoc('java.base/java/util/Collections.html'),
      javadoc('java.base/java/util/Comparator.html'),
    ],
    resources: [
      project('Ranking de jogadores', 'Ordene jogadores por pontuação e depois por nome, com Collections.sort e um Comparator.'),
      hackerrank('java-sort', 'Java Sort', 'Ordene objetos por mais de um critério.'),
      hackerrank('java-comparator', 'Java Comparator', 'Implemente um Comparator para ordenar jogadores.'),
      leetcode('sorting', 'Problemas de ordenação', 'Problemas que dependem de ordenar dados.'),
    ],
  },
  {
    concepts: ['collection-set'],
    references: [
      oracle('The Set Interface', 'collections/interfaces/set.html'),
      javadoc('java.base/java/util/Set.html'),
      javadoc('java.base/java/util/HashSet.html'),
    ],
    resources: [
      project('Remoção de duplicados', 'Leia uma lista de e-mails e mostre apenas os endereços distintos usando um Set.'),
      hackerrank('java-hashset', 'Java HashSet', 'Conte pares únicos com um HashSet.'),
      exercism('sets', 'Sets', 'Exercícios com conjuntos em Java.'),
      leetcode('hash-table', 'Problemas de tabelas hash', 'Problemas resolvidos com conjuntos e mapas.'),
    ],
  },
  {
    concepts: ['collection-queue'],
    references: [
      oracle('The Queue Interface', 'collections/interfaces/queue.html'),
      javadoc('java.base/java/util/Queue.html'),
    ],
    resources: [
      project('Fila de atendimento', 'Simule uma fila de senhas em que os clientes são atendidos na ordem de chegada.'),
      hackerrank('java-priority-queue', 'Java Priority Queue', 'Atenda alunos por prioridade com uma PriorityQueue.'),
      hackerrank('java-dequeue', 'Java Dequeue', 'Use uma fila de duas pontas sobre janelas de elementos.'),
      beecrowd(1110, 'Throwing Cards Away', 'Simule o descarte de cartas com uma fila.'),
      leetcode('queue', 'Problemas de filas', 'Problemas que se resolvem com filas.'),
    ],
  },
  {
    concepts: ['collection-map'],
    references: [
      oracle('The Map Interface', 'collections/interfaces/map.html'),
      javadoc('java.base/java/util/Map.html'),
      javadoc('java.base/java/util/HashMap.html'),
    ],
    resources: [
      project('Contador de palavras', 'Conte quantas vezes cada palavra aparece em um texto, guardando o total em um Map.'),
      exercism('maps', 'Maps', 'Exercícios com mapas em Java.'),
      leetcode('hash-table', 'Problemas de tabelas hash', 'Problemas resolvidos com mapas.'),
    ],
  },
  {
    concepts: ['genericos'],
    references: [
      oracle('Lesson: Generics', 'java/generics/index.html'),
      oracle('Why Use Generics?', 'java/generics/why.html'),
      dev('Generics', 'generics/'),
    ],
    resources: [
      project('Caixa genérica', 'Crie uma classe Caixa<T> que guarda qualquer tipo e uma versão restrita a números.'),
      hackerrank('java-generics', 'Java Generics', 'Escreva um método genérico que imprime os elementos de qualquer array.'),
      exercism('generic-types', 'Generic Types', 'Exercícios com tipos genéricos em Java.'),
    ],
  },

  // Orientação a objetos
  {
    concepts: ['orientacao-a-objetos-oo'],
    references: [
      oracle('What Is an Object?', 'java/concepts/object.html'),
      oracle('Classes', 'java/javaOO/classes.html'),
      dev('Object-Oriented Programming', 'oop/'),
      dev('Classes and Objects', 'classes-objects/'),
    ],
    resources: [
      project('Conta bancária', 'Modele uma conta com saldo, depósito e saque e crie vários objetos independentes.'),
      exercism('classes', 'Classes', 'Exercícios para criar e usar classes em Java.'),
    ],
  },
  {
    concepts: ['pacotes-package'],
    references: [
      oracle('Packages', 'java/package/packages.html'),
      oracle('Creating and Using Packages', 'java/package/createpkgs.html'),
    ],
    resources: [
      project('Biblioteca em pacotes', 'Organize um sistema em pacotes e use import para acessar classes de pacotes diferentes.'),
    ],
  },
  {
    concepts: ['metodos-com-parametros', 'metodos-com-retorno'],
    references: [
      oracle('Defining Methods', 'java/javaOO/methods.html'),
      oracle('Passing Information to a Method', 'java/javaOO/arguments.html'),
    ],
    resources: [
      project('Biblioteca de utilidades', 'Escreva métodos que recebem parâmetros e devolvem resultados: maior de três números, média e número par.'),
      beecrowd(1018, 'Banknotes', 'Quebre a solução em métodos que recebem e devolvem valores.'),
    ],
  },
  {
    concepts: ['metodos-sobrecarregados'],
    references: [
      oracle('Defining Methods', 'java/javaOO/methods.html'),
      dev('Classes and Objects', 'classes-objects/'),
    ],
    resources: [
      project('Calculadora sobrecarregada', 'Crie um método somar com versões para dois inteiros, três inteiros e dois decimais.'),
      exercism('method-overloading', 'Method Overloading', 'Exercícios com sobrecarga de métodos.'),
    ],
  },
  {
    concepts: ['varargs-argumentos-variaveis'],
    references: [
      oracle('Passing Information to a Method', 'java/javaOO/arguments.html'),
    ],
    resources: [
      project('Somador flexível', 'Escreva um método que soma qualquer quantidade de números e outro que junta textos com um separador.'),
    ],
  },
  {
    concepts: ['modificadores-de-acesso'],
    references: [
      oracle('Controlling Access to Members of a Class', 'java/javaOO/accesscontrol.html'),
      dev('Classes and Objects', 'classes-objects/'),
    ],
    resources: [
      project('Quem enxerga o quê', 'Crie membros public, protected, package-private e private e teste o acesso de outro pacote e de uma subclasse.'),
    ],
  },
  {
    concepts: ['metodos-get-e-set-encapsulamento'],
    references: [
      oracle('Controlling Access to Members of a Class', 'java/javaOO/accesscontrol.html'),
      dev('Object-Oriented Programming', 'oop/'),
    ],
    resources: [
      project('Conta protegida', 'Deixe o saldo privado e valide depósitos e saques em métodos get e set.'),
    ],
  },
  {
    concepts: ['variaveis-e-metodos-estaticos'],
    references: [
      oracle('Understanding Class Members', 'java/javaOO/classvars.html'),
      dev('Classes and Objects', 'classes-objects/'),
    ],
    resources: [
      project('Contador de instâncias', 'Conte quantos objetos de uma classe já foram criados com uma variável estática.'),
      hackerrank('java-static-initializer-block', 'Java Static Initializer Block', 'Use um bloco estático para inicializar valores da classe.'),
    ],
  },
  {
    concepts: ['construtores'],
    references: [
      oracle('Providing Constructors for Your Classes', 'java/javaOO/constructors.html'),
      dev('Classes and Objects', 'classes-objects/'),
    ],
    resources: [
      project('Cadastro de produtos', 'Crie construtores com e sem parâmetros e faça um chamar o outro com this.'),
      exercism('constructors', 'Constructors', 'Exercícios sobre construtores em Java.'),
    ],
  },
  {
    concepts: ['relacionamento-tem-um-composicao'],
    references: [
      oracle('Using Objects', 'java/javaOO/objects.html'),
      dev('Object-Oriented Programming', 'oop/'),
    ],
    resources: [
      project('Pedido com itens', 'Modele um Pedido que contém uma lista de Itens e calcule o total a partir deles.'),
    ],
  },
  {
    concepts: ['enumeracao-enum-constantes-java'],
    references: [
      oracle('Enum Types', 'java/javaOO/enum.html'),
      dev('Enums', 'classes-objects/enums/'),
      javadoc('java.base/java/lang/Enum.html'),
    ],
    resources: [
      project('Dias da semana', 'Modele os dias da semana com enum, com um método que informa se o dia é útil.'),
      exercism('enums', 'Enums', 'Exercícios com enumerações em Java.'),
    ],
  },
  {
    concepts: ['heranca-extends'],
    references: [
      oracle('Inheritance', 'java/IandI/subclasses.html'),
      dev('Inheritance', 'inheritance/'),
    ],
    resources: [
      project('Funcionários', 'Crie a classe Funcionario e as subclasses Gerente e Desenvolvedor, reaproveitando atributos e métodos.'),
      exercism('inheritance', 'Inheritance', 'Exercícios sobre herança em Java.'),
    ],
  },
  {
    concepts: ['heranca-e-construtor-super'],
    references: [
      oracle('Using the Keyword super', 'java/IandI/super.html'),
      dev('Inheritance', 'inheritance/'),
    ],
    resources: [
      project('Construtores em cadeia', 'Faça o construtor da subclasse chamar super e imprima a ordem em que os construtores são executados.'),
      hackerrank('java-method-overriding-2-super-keyword', 'Java Method Overriding 2 (Super Keyword)', 'Chame um método da superclasse com super.'),
    ],
  },
  {
    concepts: ['polimorfismo-sobrescrita-de-metodos'],
    references: [
      oracle('Overriding and Hiding Methods', 'java/IandI/override.html'),
      oracle('Polymorphism', 'java/IandI/polymorphism.html'),
    ],
    resources: [
      project('Formas geométricas', 'Sobrescreva o método área em Círculo e Retângulo e chame-o por uma referência do tipo Forma.'),
      hackerrank('java-method-overriding', 'Java Method Overriding', 'Sobrescreva um método e veja qual versão é executada.'),
      hackerrank('java-instanceof-keyword', 'Java Instanceof Keyword', 'Descubra o tipo real de um objeto com instanceof.'),
    ],
  },
  {
    concepts: ['polimorfismo-classes-abstract'],
    references: [
      oracle('Abstract Methods and Classes', 'java/IandI/abstract.html'),
      oracle('Polymorphism', 'java/IandI/polymorphism.html'),
    ],
    resources: [
      project('Pagamentos', 'Crie uma classe abstrata Pagamento com um método abstrato e implemente-o em Cartão e Boleto.'),
      hackerrank('java-abstract-class', 'Java Abstract Class', 'Implemente um método abstrato em uma subclasse concreta.'),
    ],
  },
  {
    concepts: ['polimorfismo-classes-final'],
    references: [
      oracle('Writing Final Classes and Methods', 'java/IandI/final.html'),
      oracle('Polymorphism', 'java/IandI/polymorphism.html'),
    ],
    resources: [
      project('Classe imutável', 'Declare uma classe final com atributos finais e mostre por que ela não pode ser estendida nem alterada.'),
    ],
  },
  {
    concepts: ['polimorfismo-interfaces'],
    references: [
      oracle('Defining an Interface', 'java/IandI/interfaceDef.html'),
      oracle('Creating and Using Interfaces', 'java/IandI/createinterface.html'),
      dev('Interfaces', 'interfaces/'),
    ],
    resources: [
      project('Sistema de notificações', 'Defina a interface Notificador e implemente-a para e-mail e SMS, escolhendo a implementação em tempo de execução.'),
      hackerrank('java-interface', 'Java Interface', 'Implemente uma interface e use-a em um método.'),
      exercism('interfaces', 'Interfaces', 'Exercícios sobre interfaces em Java.'),
    ],
  },
  {
    concepts: ['introducao-ao-garbage-collector', 'garbage-collector'],
    references: [
      oracleDoc('Garbage Collection Tuning Guide', 'https://docs.oracle.com/en/java/javase/21/gctuning/introduction-garbage-collection-tuning.html'),
      dev('The Java Virtual Machine', 'jvm/'),
      javadoc('java.base/java/lang/Runtime.html'),
    ],
    resources: [
      project('Observando o coletor', 'Crie milhares de objetos em um laço e acompanhe a memória livre com Runtime e a opção -verbose:gc.'),
    ],
  },
  {
    concepts: ['classes-aninhadas-e-anonimas'],
    references: [
      oracle('Nested Classes', 'java/javaOO/nested.html'),
      oracle('Anonymous Classes', 'java/javaOO/anonymousclasses.html'),
      dev('Nested Classes', 'classes-objects/nested-classes/'),
    ],
    resources: [
      project('Ordenação com classe anônima', 'Ordene uma lista com um Comparator criado como classe anônima e depois como classe aninhada.'),
    ],
  },
  {
    concepts: ['recursividade'],
    references: [
      oracle('Defining Methods', 'java/javaOO/methods.html'),
      javadoc('java.base/java/lang/StackOverflowError.html'),
    ],
    resources: [
      project('Fatorial e potência', 'Calcule fatorial e potência com recursão, definindo o caso base e o passo recursivo.'),
      leetcode('recursion', 'Problemas de recursão', 'Problemas que se resolvem dividindo o trabalho em chamadas menores.'),
    ],
  },
  {
    concepts: ['documentacao-javadoc-e-marcas'],
    references: [
      oracleDoc('Javadoc Tool Guide', 'https://docs.oracle.com/en/java/javase/21/javadoc/javadoc-tool.html'),
      dev('The javadoc Tool', 'jvm/tools/core/javadoc/'),
    ],
    resources: [
      project('Biblioteca documentada', 'Documente uma classe com @param, @return e @throws e gere o site da documentação com o comando javadoc.'),
    ],
  },
  {
    concepts: ['annotations'],
    references: [
      oracle('Lesson: Annotations', 'java/annotations/index.html'),
      dev('Annotations', 'annotations/'),
      javadoc('java.base/java/lang/Override.html'),
      javadoc('java.base/java/lang/annotation/Retention.html'),
    ],
    resources: [
      project('Anotação própria', 'Crie uma anotação @Auditar e leia-a em tempo de execução nos métodos de uma classe.'),
      hackerrank('java-annotations', 'Java Annotations', 'Declare e use uma anotação personalizada.'),
    ],
  },
  {
    concepts: ['reflection'],
    references: [
      oracle('Trail: The Reflection API', 'reflect/index.html'),
      dev('Reflection', 'reflection/'),
      javadoc('java.base/java/lang/Class.html'),
      javadoc('java.base/java/lang/reflect/Method.html'),
    ],
    resources: [
      project('Inspetor de classes', 'Liste campos, métodos e construtores de uma classe informada pelo usuário usando reflexão.'),
      hackerrank('java-reflection-attributes', 'Java Reflection - Attributes', 'Inspecione os atributos de uma classe com reflexão.'),
    ],
  },

  // Exceções
  {
    concepts: ['exception-try-catch-e-finally'],
    references: [
      oracle('The try Block', 'essential/exceptions/try.html'),
      oracle('The catch Blocks', 'essential/exceptions/catch.html'),
      oracle('The finally Block', 'essential/exceptions/finally.html'),
      dev('Catching and Handling Exceptions', 'exceptions/catching-handling/'),
    ],
    resources: [
      project('Leitura segura', 'Leia um número do usuário tratando entradas inválidas com try-catch e fechando recursos no finally.'),
      hackerrank('java-exception-handling-try-catch', 'Java Exception Handling (Try-catch)', 'Trate divisão por zero e entradas inválidas.'),
      hackerrank('java-exception-handling', 'Java Exception Handling', 'Lance e trate uma exceção personalizada.'),
      exercism('exceptions', 'Exceptions', 'Exercícios sobre exceções em Java.'),
    ],
  },
  {
    concepts: ['exception-multi-catch-stacktrace-e-throws'],
    references: [
      oracle('Catching More Than One Type of Exception', 'essential/exceptions/catch.html'),
      oracle('Specifying the Exceptions Thrown by a Method', 'essential/exceptions/declaring.html'),
      oracle('Chained Exceptions', 'essential/exceptions/chained.html'),
      javadoc('java.base/java/lang/StackTraceElement.html'),
    ],
    resources: [
      project('Sistema de saques', 'Declare throws em um método de saque e capture dois tipos de exceção em um único bloco multi-catch.'),
      exercism('exceptions', 'Exceptions', 'Exercícios sobre exceções em Java.'),
    ],
  },
  {
    concepts: ['exception-hierarquia-das-classes'],
    references: [
      oracle('What Is an Exception?', 'essential/exceptions/definition.html'),
      oracle('Unchecked Exceptions', 'essential/exceptions/runtime.html'),
      javadoc('java.base/java/lang/Throwable.html'),
      javadoc('java.base/java/lang/Exception.html'),
    ],
    resources: [
      project('Exceções próprias', 'Crie uma exceção verificada e outra não verificada para o sistema de uma loja e use cada uma no lugar certo.'),
    ],
  },
  {
    concepts: ['assertion'],
    references: [
      oracleDoc('Programming With Assertions', 'https://docs.oracle.com/javase/8/docs/technotes/guides/language/assert.html'),
      javadoc('java.base/java/lang/AssertionError.html'),
    ],
    resources: [
      project('Verificações internas', 'Use assert para checar pré-condições de um método e execute o programa com e sem a opção -ea.'),
    ],
  },

  // Entrada e saída
  {
    concepts: ['i-o-path-leitura-e-escrita', 'desafio-i-o-armazenar-contas-em-arquivo-sequencial'],
    references: [
      oracle('What Is a Path?', 'essential/io/pathClass.html'),
      oracle('Reading, Writing, and Creating Files', 'essential/io/file.html'),
      dev('Reading and Writing Files', 'java-io/reading-writing/'),
      javadoc('java.base/java/nio/file/Files.html'),
    ],
    resources: [
      project('Diário em arquivo', 'Grave entradas de texto em um arquivo e leia o histórico completo ao iniciar o programa.'),
      project('Contas em arquivo', 'Armazene as contas de um sistema em um arquivo sequencial e recarregue-as na próxima execução.'),
    ],
  },
  {
    concepts: ['i-o-hierarquia-buffer-try-closable-interface'],
    references: [
      oracle('I/O Streams', 'essential/io/streams.html'),
      oracle('Buffered Streams', 'essential/io/buffers.html'),
      oracle('The try-with-resources Statement', 'essential/exceptions/tryResourceClose.html'),
      javadoc('java.base/java/io/BufferedReader.html'),
    ],
    resources: [
      project('Cópia de arquivo', 'Copie um arquivo grande com fluxos em buffer dentro de um try-with-resources.'),
    ],
  },
  {
    concepts: ['i-o-check-delete-create-copy-e-move'],
    references: [
      oracle('Checking a File or Directory', 'essential/io/check.html'),
      oracle('Copying a File or Directory', 'essential/io/copy.html'),
      oracle('Deleting a File or Directory', 'essential/io/delete.html'),
      javadoc('java.base/java/nio/file/Files.html'),
    ],
    resources: [
      project('Organizador de arquivos', 'Mova arquivos de uma pasta para subpastas por extensão, verificando se já existem antes de copiar.'),
    ],
  },
  {
    concepts: ['i-o-directory-e-filesystem'],
    references: [
      oracle('Listing a Directory\'s Contents', 'essential/io/dirs.html'),
      dev('File System', 'java-io/file-system/'),
      javadoc('java.base/java/io/File.html'),
    ],
    resources: [
      project('Explorador de pastas', 'Liste o conteúdo de uma pasta, mostrando o tipo e o tamanho de cada item.'),
    ],
  },
  {
    concepts: ['serializacao-transient', 'serializacao-de-contas'],
    references: [
      oracle('Object Streams', 'essential/io/objectstreams.html'),
      javadoc('java.base/java/io/Serializable.html'),
      javadoc('java.base/java/io/ObjectOutputStream.html'),
    ],
    resources: [
      project('Salvar e carregar objetos', 'Serialize uma lista de contas em arquivo, marque a senha como transient e confira o que é restaurado.'),
    ],
  },

  // Interface gráfica
  {
    concepts: ['gui-introducao-jframe', 'gui-plugin-windowbuilder-pro-gui-designer'],
    references: [
      oracle('Getting Started with Swing', 'uiswing/index.html'),
      oracle('How to Make Frames', 'uiswing/components/frame.html'),
      javadoc('java.desktop/javax/swing/JFrame.html'),
    ],
    resources: [
      project('Janela de boas-vindas', 'Abra uma janela com título, tamanho definido e fechamento correto, mostrando uma mensagem de boas-vindas.'),
    ],
  },
  {
    concepts: ['gui-borderlayout-e-flowlayout'],
    references: [
      oracle('How to Use BorderLayout', 'uiswing/layout/border.html'),
      oracle('How to Use FlowLayout', 'uiswing/layout/flow.html'),
      javadoc('java.desktop/java/awt/BorderLayout.html'),
      javadoc('java.desktop/java/awt/FlowLayout.html'),
    ],
    resources: [
      project('Tela de editor', 'Monte uma tela com barra superior, painel lateral e área central usando BorderLayout e FlowLayout.'),
    ],
  },
  {
    concepts: ['gui-gridlayout-e-composicao'],
    references: [
      oracle('How to Use GridLayout', 'uiswing/layout/grid.html'),
      oracle('A Visual Guide to Layout Managers', 'uiswing/layout/visual.html'),
      javadoc('java.desktop/java/awt/GridLayout.html'),
    ],
    resources: [
      project('Teclado numérico', 'Monte um teclado de 3x4 botões com GridLayout dentro de um painel maior.'),
    ],
  },
  {
    concepts: ['gui-eventos-e-listeners'],
    references: [
      oracle('Writing Event Listeners', 'uiswing/events/index.html'),
      oracle('Introduction to Event Listeners', 'uiswing/events/intro.html'),
      javadoc('java.desktop/java/awt/event/ActionListener.html'),
    ],
    resources: [
      project('Contador de cliques', 'Mostre quantas vezes um botão foi clicado, atualizando um rótulo a cada clique com um ActionListener.'),
    ],
  },
  {
    concepts: ['desafio-calculadora'],
    references: [
      javadoc('java.desktop/javax/swing/JButton.html'),
      javadoc('java.desktop/java/awt/GridLayout.html'),
      javadoc('java.desktop/java/awt/event/ActionListener.html'),
    ],
    resources: [
      project('Calculadora gráfica', 'Construa uma calculadora com as quatro operações, display e botão de limpar.'),
    ],
  },
  {
    concepts: ['gui-jlabel-e-imageicon'],
    references: [
      oracle('How to Use Labels', 'uiswing/components/label.html'),
      oracle('How to Use Icons', 'uiswing/components/icon.html'),
      javadoc('java.desktop/javax/swing/JLabel.html'),
      javadoc('java.desktop/javax/swing/ImageIcon.html'),
    ],
    resources: [
      project('Cartão de visita', 'Monte um cartão com foto, nome e cargo usando JLabel e ImageIcon.'),
    ],
  },
  {
    concepts: ['gui-jtextfield-jpasswordfield-e-innerclass', 'gui-conversor-de-fahrenheit-para-celsius'],
    references: [
      oracle('How to Use Text Fields', 'uiswing/components/textfield.html'),
      oracle('How to Use Password Fields', 'uiswing/components/passwordfield.html'),
      javadoc('java.desktop/javax/swing/JTextField.html'),
      javadoc('java.desktop/javax/swing/JPasswordField.html'),
    ],
    resources: [
      project('Tela de login', 'Monte uma tela com campos de usuário e senha e valide as credenciais no clique do botão.'),
      project('Conversor de temperatura', 'Converta graus Fahrenheit em Celsius a partir de um campo de texto e mostre o resultado na tela.'),
    ],
  },
  {
    concepts: ['gui-jcheckbox-e-itemlistener'],
    references: [
      oracle('How to Use Buttons, Check Boxes, and Radio Buttons', 'uiswing/components/button.html'),
      javadoc('java.desktop/javax/swing/JCheckBox.html'),
    ],
    resources: [
      project('Lista de preferências', 'Mostre caixas de seleção de interesses e atualize um resumo a cada alteração com um ItemListener.'),
    ],
  },
  {
    concepts: ['gui-jcombobox-e-album-de-fotos'],
    references: [
      oracle('How to Use Combo Boxes', 'uiswing/components/combobox.html'),
      javadoc('java.desktop/javax/swing/JComboBox.html'),
      javadoc('java.desktop/javax/swing/ImageIcon.html'),
    ],
    resources: [
      project('Álbum de fotos', 'Escolha uma foto em uma lista suspensa e exiba-a na janela.'),
    ],
  },
  {
    concepts: ['gui-jtextarea-e-jfilechooser'],
    references: [
      oracle('How to Use Text Areas', 'uiswing/components/textarea.html'),
      oracle('How to Use File Choosers', 'uiswing/components/filechooser.html'),
      javadoc('java.desktop/javax/swing/JTextArea.html'),
      javadoc('java.desktop/javax/swing/JFileChooser.html'),
    ],
    resources: [
      project('Editor de texto', 'Abra e salve arquivos de texto escolhidos com JFileChooser e edite o conteúdo em um JTextArea.'),
    ],
  },

  // Threads
  {
    concepts: ['threads-start-sleep-e-ciclo-de-vida'],
    references: [
      oracle('Processes and Threads', 'essential/concurrency/procthread.html'),
      oracle('Thread Objects', 'essential/concurrency/threads.html'),
      javadoc('java.base/java/lang/Thread.html'),
    ],
    resources: [
      project('Contagem simultânea', 'Inicie duas threads que contam com pausas diferentes e observe a ordem da saída.'),
    ],
  },
  {
    concepts: ['threads-runnable'],
    references: [
      oracle('Defining and Starting a Thread', 'essential/concurrency/runthread.html'),
      javadoc('java.base/java/lang/Runnable.html'),
      javadoc('java.base/java/lang/Thread.html'),
    ],
    resources: [
      project('Downloads simulados', 'Execute várias tarefas Runnable em threads separadas e mostre quando cada uma termina.'),
    ],
  },
  {
    concepts: ['threads-synchronized'],
    references: [
      oracle('Synchronization', 'essential/concurrency/sync.html'),
      oracle('Synchronized Methods', 'essential/concurrency/syncmeth.html'),
      javadoc('java.base/java/lang/Thread.html'),
    ],
    resources: [
      project('Contador compartilhado', 'Faça várias threads incrementarem o mesmo contador, primeiro sem sincronização e depois com synchronized.'),
    ],
  },
  {
    concepts: ['threads-wait-e-notifyall'],
    references: [
      oracle('Guarded Blocks', 'essential/concurrency/guardmeth.html'),
      javadoc('java.base/java/lang/Object.html'),
    ],
    resources: [
      project('Produtor e consumidor', 'Faça uma thread produzir itens e outra consumi-los, coordenadas com wait e notifyAll.'),
    ],
  },

  // JDBC
  {
    concepts: ['jdbc-banco-sgbd-tabela-sql-instalacao-do-oracle'],
    references: [
      oracle('Lesson: JDBC Basics', 'jdbc/basics/index.html'),
      oracle('Establishing a Connection', 'jdbc/basics/connecting.html'),
      javadoc('java.sql/java/sql/package-summary.html'),
    ],
    resources: [
      project('Primeira conexão', 'Instale um banco de dados, crie uma tabela de contatos e conecte-se a ela por um programa Java.'),
    ],
  },
  {
    concepts: ['jdbc-select-driver-connection-statement-e-resultset'],
    references: [
      oracle('Retrieving Values from Result Sets', 'jdbc/basics/retrieving.html'),
      oracle('Processing SQL Statements with JDBC', 'jdbc/basics/processingsqlstatements.html'),
      javadoc('java.sql/java/sql/DriverManager.html'),
      javadoc('java.sql/java/sql/ResultSet.html'),
    ],
    resources: [
      project('Consulta de clientes', 'Liste os clientes de uma tabela com SELECT, mostrando cada coluna do ResultSet.'),
    ],
  },
  {
    concepts: ['jdbc-insert-batch-add-e-executebatch'],
    references: [
      oracle('Using Prepared Statements', 'jdbc/basics/prepared.html'),
      javadoc('java.sql/java/sql/PreparedStatement.html'),
      javadoc('java.sql/java/sql/Statement.html'),
    ],
    resources: [
      project('Importação em lote', 'Insira mil registros com PreparedStatement em lote e compare o tempo com inserções individuais.'),
    ],
  },
  {
    concepts: ['jdbc-crud-create-read-update-e-delete'],
    references: [
      oracle('Using Prepared Statements', 'jdbc/basics/prepared.html'),
      oracle('Retrieving Values from Result Sets', 'jdbc/basics/retrieving.html'),
      javadoc('java.sql/java/sql/Connection.html'),
    ],
    resources: [
      project('CRUD de contatos', 'Implemente cadastro, consulta, alteração e exclusão de contatos em uma classe DAO.'),
    ],
  },
  {
    concepts: ['jdbc-transacao-commit-rollback'],
    references: [
      oracle('Using Transactions', 'jdbc/basics/transactions.html'),
      javadoc('java.sql/java/sql/Connection.html'),
    ],
    resources: [
      project('Transferência entre contas', 'Debite uma conta e credite outra em uma transação, desfazendo tudo com rollback se algo falhar.'),
    ],
  },
]

// Build ---------------------------------------------------------------------------

const concepts = JSON.parse(readFileSync(join(root, 'src/generated/concepts.json'), 'utf8'))
const conceptIds = concepts.map((concept) => concept.id)

const topicByConcept = new Map()
const problems = []

for (const [index, topic] of topics.entries()) {
  if (topic.references.length > 4 || topic.resources.length > 5) {
    problems.push(`topic ${index + 1} (${topic.concepts[0]}): too many references or resources`)
  }

  for (const id of topic.concepts) {
    if (!conceptIds.includes(id)) problems.push(`unknown concept id: ${id}`)
    if (topicByConcept.has(id)) problems.push(`concept in more than one topic: ${id}`)
    topicByConcept.set(id, topic)
  }
}

for (const id of conceptIds) {
  if (!topicByConcept.has(id)) problems.push(`concept without a topic: ${id}`)
}

const dataset = {}
for (const id of conceptIds) {
  const topic = topicByConcept.get(id)

  if (topic) dataset[id] = { references: topic.references, resources: topic.resources }
}

const urls = [...new Set(Object.values(dataset).flatMap(({ references, resources }) =>
  [...references, ...resources].map((item) => item.url).filter(Boolean)))]
const insecure = urls.filter((url) => !url.startsWith('https://'))

if (insecure.length) problems.push(`non-https urls: ${insecure.join(', ')}`)

const sectionCount = (section) =>
  Object.values(dataset).filter((entry) => entry[section].length > 0).length

console.log(`Concept resources
  Total concepts:          ${conceptIds.length}
  With references:         ${sectionCount('references')}
  With resources:          ${sectionCount('resources')}
  Distinct external links: ${urls.length}
Output: ${outputPath}`)

// Oracle answers a missing page with a redirect to its home page, so there only a plain
// 200 is valid; the other sites may redirect to the canonical address.
async function probe(url, attempts = 3) {
  const oracleHost = new URL(url).hostname === 'docs.oracle.com'

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: oracleHost ? 'manual' : 'follow',
        headers: { 'user-agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(20_000),
      })

      if (response.status === 200) return true
      if (response.status === 404 || (oracleHost && response.status >= 300 && response.status < 400)) return false
    } catch {
      // Network hiccup: try again.
    }

    await new Promise((done) => setTimeout(done, 1000 * attempt))
  }

  return false
}

if (checkLinks) {
  const probed = urls.filter((url) => /^https:\/\/(docs\.oracle\.com|dev\.java|junit\.org|www\.hackerrank\.com|exercism\.org)\//.test(url))
  const queue = [...probed]
  const failed = []
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      if (!(await probe(url))) failed.push(url)
    }
  }

  await Promise.all(Array.from({ length: 6 }, worker))

  for (const url of failed) problems.push(`unreachable: ${url}`)
  console.log(`  Links checked:           ${probed.length}`)
}

if (problems.length) {
  console.error(`\n${problems.map((problem) => `  ! ${problem}`).join('\n')}`)
  process.exitCode = 1
} else if (checkOnly) {
  let current = null

  try {
    current = readFileSync(outputPath, 'utf8')
  } catch {
    // A missing file is stale and fails the check below.
  }

  if (current !== JSON.stringify(dataset, null, 2) + '\n') process.exitCode = 1
} else {
  writeFileSync(outputPath, JSON.stringify(dataset, null, 2) + '\n')
}
