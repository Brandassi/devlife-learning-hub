import { concepts as generatedConcepts, knowledgeAreas as generatedAreas } from "./generatedData";
import { getProgressSnapshot } from "./progressService";

export interface CommonTrap {
  trapTitle: string;
  analogy?: string;
  whatHappens: string; // Explicação simples do porquê quebra
  badExample: string;
  howToAvoid: string; // Regra de ouro prática
  goodExample: string;
}

export interface PlaybookAntiPattern {
  title: string;
  problemDescription: string;
  badCode: string;
  goodCode: string;
}

export interface ArchitecturePlaybookChapter {
  moduleId: string;
  title: string;
  subtitle: string;
  badgeLabel: string;
  goldenRules: string[];
  commonTraps: CommonTrap[];
  antiPatterns: PlaybookAntiPattern[];
  productionSnippet: {
    fileName: string;
    description: string;
    code: string;
  };
}

export interface ResolvedPlaybookChapter extends ArchitecturePlaybookChapter {
  unlocked: boolean;
  completedLessons: number;
  totalLessons: number;
  progressPercent: number;
}

// Este capítulo é independente da trilha e está sempre disponível para consulta.
export const GATEWAY_PLAYBOOK_CHAPTER = {
  id: "gateway-governanca",
  title: "Governança de APIs & Gateway",
} as const;

export const PLAYBOOK_CHAPTERS: readonly ArchitecturePlaybookChapter[] = [
  {
    moduleId: "fundamentals",
    title: "Fundamentos, Dinheiro sem Erro de Centavos & Wrapper Classes",
    subtitle: "Como evitar que contas de desconto deem diferença no caixa e por que comparar objetos com '==' é uma cilada.",
    badgeLabel: "Módulo 01 · Fundamentos & Wrappers",
    goldenRules: [
      "Se envolve dinheiro, preço, salário ou taxa financeira, nunca use double ou float: use sempre BigDecimal criado a partir de texto (new BigDecimal(\"10.50\")).",
      "Se o tipo da variável começa com letra maiúscula (Integer, Long, String), compare sempre com .equals() ou Objects.equals(a, b). Guarde o '==' apenas para tipos minúsculos (int, long, boolean).",
      "Cuidado ao converter um Integer que veio do banco ou de um mapa direto para int primitivo: se ele vier null, seu sistema quebra na hora com NullPointerException.",
      "Ao multiplicar dias por horas/segundos para calcular prazos em milissegundos, coloque um 'L' no primeiro número (ex.: 45L * 24 * 60...) para o resultado não estourar o limite do int.",
    ],
    commonTraps: [
      {
        trapTitle: "Usar double ou float para calcular preços, descontos e salários",
        analogy: "É como tentar medir 1/3 de litro usando uma régua comum: sempre sobra uma dízima que não fecha na soma final do caixa.",
        whatHappens:
          "O computador arredonda frações binárias de forma imprecisa. Uma simples soma de 0.1 + 0.2 em double vira 0.30000000000000004, gerando diferença de centavos no fechamento financeiro e boletos rejeitados.",
        badExample: `// O que o aprendiz faz por intuição:
double preco = 10.50;
double taxa = 0.1 + 0.2; // Vira 0.30000000000000004!
double desconto = preco * (1 / 10); // 1 / 10 entre int dá 0!`,
        howToAvoid:
          "Se você precisa calcular dinheiro ou quantidade contábil em T.I. corporativa, use sempre BigDecimal passando String no construtor ou BigDecimal.valueOf() com arredondamento explícito (RoundingMode.HALF_EVEN).",
        goodExample: `// Como o time sênior recomenda:
BigDecimal preco = new BigDecimal("10.50");
BigDecimal taxa = new BigDecimal("0.10");
BigDecimal desconto = preco.multiply(taxa).setScale(2, RoundingMode.HALF_EVEN);`,
      },
      {
        trapTitle: "Comparar dois objetos Integer ou String usando == em vez de .equals()",
        analogy: "Duas notas de R$ 200 têm o mesmo valor, mas são papéis diferentes na carteira. O '==' pergunta se é o mesmo papel; o '.equals()' pergunta se ambas valem 200.",
        whatHappens:
          "O Java guarda em cache números pequenos de -128 a 127. Nos seus testes locais com ID 10 o '==' funciona, mas em produção, quando o pedido chega no número 250, o Java cria objetos separados na memória e (pedidoA == pedidoB) dá falso!",
        badExample: `// O que o aprendiz faz:
Integer pedidoA = 250;
Integer pedidoB = 250;
if (pedidoA == pedidoB) { // Dá FALSE em produção!
    aprovarPedido();
}`,
        howToAvoid:
          "Se o tipo começa com letra maiúscula (Integer, Long, String, BigDecimal), compare sempre usando Objects.equals(a, b) ou .equals(). Deixe o '==' somente para tipos primitivos minúsculos (int, long, boolean).",
        goodExample: `// Como o time sênior recomenda:
Integer pedidoA = 250;
Integer pedidoB = 250;
if (Objects.equals(pedidoA, pedidoB)) { // Sempre TRUE e seguro contra null!
    aprovarPedido();
}`,
      },
    ],
    antiPatterns: [
      {
        title: "Cálculo Monetário com Double vs BigDecimal Corporativo",
        problemDescription:
          "Tipos binários acumulam imprecisão em centavos e '==' em Wrappers compara endereço de memória acima de 127.",
        badCode: `// ANTI-PATTERN: Imprecisão de centavos e comparação de endereço
double preco = 19.90;
double desconto = preco * (1 / 10); // 1/10 trunca para 0!
Integer alcadaA = 500;
Integer alcadaB = 500;
if (alcadaA == alcadaB) { // false em produção!
    aplicarDesconto(desconto);
}`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Precisão exata e igualdade segura
BigDecimal preco = new BigDecimal("19.90");
BigDecimal taxa = new BigDecimal("0.10");
BigDecimal desconto = preco.multiply(taxa).setScale(2, RoundingMode.HALF_EVEN);
Integer alcadaA = 500;
Integer alcadaB = 500;
if (Objects.equals(alcadaA, alcadaB)) {
    aplicarDesconto(desconto);
}`,
      },
    ],
    productionSnippet: {
      fileName: "MoneyCalculator.java",
      description: "Utilitário imutável para cálculo monetário auditável com arredondamento bancário.",
      code: `package com.devlife.playbook.fundamentals;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

public final class MoneyCalculator {
    private static final int SCALE = 2;
    private static final RoundingMode ROUNDING = RoundingMode.HALF_EVEN;

    private MoneyCalculator() {}

    public static BigDecimal applyDiscount(BigDecimal amount, BigDecimal ratePercent) {
        Objects.requireNonNull(amount, "amount não pode ser nulo");
        Objects.requireNonNull(ratePercent, "ratePercent não pode ser nulo");

        BigDecimal factor = BigDecimal.ONE.subtract(
            ratePercent.divide(new BigDecimal("100"), 6, ROUNDING)
        );
        return amount.multiply(factor).setScale(SCALE, ROUNDING);
    }
}`,
    },
  },
  {
    moduleId: "structures",
    title: "Estruturas de Controle, Arrays & Código Limpo sem 'If' Infinito",
    subtitle: "Como não estourar o tamanho de arrays no laço for e como evitar a 'escadinha' de if/else.",
    badgeLabel: "Módulo 02 · Estruturas",
    goldenRules: [
      "Valide os erros logo nas primeiras linhas do método e retorne cedo (Guard Clauses), em vez de colocar um if dentro do outro.",
      "Em Java, uma lista ou array de 5 posições vai do índice 0 até o índice 4. Sempre use '< array.length' (nunca '<=').",
      "Sempre que você só precisa ler os itens de um array do início ao fim, prefira o for-each: 'for (String item : itens)'.",
    ],
    commonTraps: [
      {
        trapTitle: "Usar '<= array.length' no laço for e tentar ler uma posição que não existe",
        analogy: "É como um prédio de 5 andares numerados de 0 a 4: se você tentar subir até o andar 5, dá de cara com o telhado trancado.",
        whatHappens:
          "Na última volta do laço, o código tenta buscar o índice igual ao tamanho total do array (que não existe) e derruba a requisição com ArrayIndexOutOfBoundsException.",
        badExample: `// O que o aprendiz faz:
for (int i = 0; i <= notas.length; i++) {
    soma += notas[i]; // Quebra quando i chega em notas.length!
}`,
        howToAvoid:
          "Se você precisa percorrer todos os itens sem usar o número da posição, use o for-each. Se precisar do índice, use sempre '< array.length' (menor estrito).",
        goodExample: `// Como o time sênior recomenda:
for (int nota : notas) {
    soma += nota; // Limpo, legível e impossível de errar o limite!
}`,
      },
    ],
    antiPatterns: [
      {
        title: "Estouro de Limite em Array vs For-Each com Validação no Topo",
        problemDescription:
          "Usar '<= array.length' estoura o limite superior do array no último elemento.",
        badCode: `// ANTI-PATTERN: Condição <= length lança ArrayIndexOutOfBoundsException
public int somarLote(int[] lotes) {
    int total = 0;
    if (lotes != null) {
        for (int i = 0; i <= lotes.length; i++) {
            total += lotes[i];
        }
    }
    return total;
}`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Validação rápida no topo + for-each seguro
public int somarLote(int[] lotes) {
    if (lotes == null || lotes.length == 0) {
        return 0;
    }
    int total = 0;
    for (int valor : lotes) {
        total += valor;
    }
    return total;
}`,
      },
    ],
    productionSnippet: {
      fileName: "OrderStateRouter.java",
      description: "Roteamento claro de status de pedido com Switch moderno sem risco de esquecer break.",
      code: `package com.devlife.playbook.structures;

public final class OrderStateRouter {
    public enum Status { CRIADO, PAGO, ENVIADO, CANCELADO }

    public static String definirProximaEtapa(Status status) {
        if (status == null) {
            throw new IllegalArgumentException("Status do pedido é obrigatório");
        }
        return switch (status) {
            case CRIADO -> "AGUARDANDO_CONFIRMACAO_PAGAMENTO";
            case PAGO -> "SEPARACAO_LOGISTICA_WMS";
            case ENVIADO -> "MONITORAMENTO_ULTIMA_MILHA";
            case CANCELADO -> "ESTORNO_FINANCEIRO_CONCLUIDO";
        };
    }
}`,
    },
  },
  {
    moduleId: "collections",
    title: "Coleções (Lists, Sets, Maps) sem Travamentos em Produção",
    subtitle: "Como remover itens de uma lista com segurança e evitar que objetos sumam dentro de um HashMap.",
    badgeLabel: "Módulo 03 · Coleções",
    goldenRules: [
      "Nunca chame lista.remove(item) dentro de um for-each comum; use sempre lista.removeIf(condicao).",
      "Declare suas variáveis e retornos pela interface (List, Set, Map) e não pela classe concreta (ArrayList, HashMap).",
      "Se você guardar um objeto seu dentro de um Set ou como chave de um Map, implemente equals() e hashCode() (ou use um Java record).",
    ],
    commonTraps: [
      {
        trapTitle: "Remover um item da lista dentro de um laço for-each comum",
        analogy: "É como puxar um degrau da escada enquanto você ainda está subindo por ela: o contador perde a referência e você tropeça.",
        whatHappens:
          "O Java percebe que a lista mudou de tamanho no meio da contagem e interrompe a execução imediatamente com o famoso erro ConcurrentModificationException.",
        badExample: `// O que o aprendiz faz:
for (String item : lista) {
    if (item.isBlank()) {
        lista.remove(item); // Quebra com ConcurrentModificationException!
    }
}`,
        howToAvoid:
          "Se você precisa limpar ou remover itens de uma coleção por uma condição, use uma única linha com lista.removeIf(...) ou gere uma nova lista filtrada com Stream.",
        goodExample: `// Como o time sênior recomenda:
lista.removeIf(item -> item == null || item.isBlank());`,
      },
    ],
    antiPatterns: [
      {
        title: "Remoção Direta em For-Each vs removeIf()",
        problemDescription:
          "Alterar o tamanho da lista durante o for-each faz o Java abortar o laço para evitar pular elementos.",
        badCode: `// ANTI-PATTERN: Dispara ConcurrentModificationException em runtime
public void expurgarExpirados(List<SessaoAtiva> sessoes) {
    for (SessaoAtiva s : sessoes) {
        if (s.isExpirada()) {
            sessoes.remove(s);
        }
    }
}`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Remoção segura e legível em uma linha
public void expurgarExpirados(List<SessaoAtiva> sessoes) {
    Objects.requireNonNull(sessoes, "sessoes não pode ser nula");
    sessoes.removeIf(SessaoAtiva::isExpirada);
}`,
      },
    ],
    productionSnippet: {
      fileName: "CatalogIndexCache.java",
      description: "Índice em memória com chave record imutável e retorno de lista protegida.",
      code: `package com.devlife.playbook.collections;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public final class CatalogIndexCache {
    public record SkuKey(String tenantId, String skuCode) {}

    private final Map<SkuKey, List<String>> armazensPorSku = new ConcurrentHashMap<>();

    public void atualizarLocais(SkuKey chave, List<String> locais) {
        armazensPorSku.put(chave, List.copyOf(locais));
    }

    public List<String> consultarLocais(SkuKey chave) {
        return armazensPorSku.getOrDefault(chave, List.of());
    }
}`,
    },
  },
  {
    moduleId: "oop",
    title: "Programação Orientada a Objetos (POO): Classes com Porteiro",
    subtitle: "Por que você não deve criar setters para tudo nem entregar a lista interna da sua classe sem proteção.",
    badgeLabel: "Módulo 04 · Orientação a Objetos",
    goldenRules: [
      "Atributos da classe devem ser private (e de preferência final). Quem manda nas regras de alteração é a própria classe.",
      "Nunca devolva uma lista privada direto no getter: retorne List.copyOf(itens) ou Collections.unmodifiableList(itens) para ninguém bagunçar os dados por fora.",
      "Em vez de usar setSaldo(-500), crie métodos com nomes do negócio (ex.: debitar(valor), adicionarItem(item)) que validam se a operação é permitida.",
    ],
    commonTraps: [
      {
        trapTitle: "Criar getters/setters automáticos para tudo e devolver a lista interna da classe sem proteção",
        analogy: "É o famoso 'prédio sem porteiro': a porta tem fechadura (private), mas o getter entrega a chave mestra para qualquer visitante limpar o cofre.",
        whatHappens:
          "Qualquer outra parte do sistema pode chamar cliente.getPedidos().clear() e apagar todos os pedidos da memória sem passar por nenhuma validação da sua classe.",
        badExample: `// O que o aprendiz faz:
public class CarrinhoCompras {
    private List<String> itens = new ArrayList<>();
    public List<String> getItens() {
        return this.itens; // Perigo: quem chamar pode dar .clear()!
    }
}`,
        howToAvoid:
          "Mantenha a lista como private final e, no getter, devolva sempre uma cópia somente-leitura usando List.copyOf(itens) ou Collections.unmodifiableList(itens).",
        goodExample: `// Como o time sênior recomenda:
public class CarrinhoCompras {
    private final List<String> itens = new ArrayList<>();
    public void adicionar(String item) {
        this.itens.add(Objects.requireNonNull(item));
    }
    public List<String> getItens() {
        return List.copyOf(this.itens); // Blindado contra alterações externas!
    }
}`,
      },
    ],
    antiPatterns: [
      {
        title: "Objeto sem Porteiro vs Encapsulamento Protegido com List.copyOf()",
        problemDescription:
          "Devolver a lista interna permite que qualquer tela altere ou apague os itens burlando as regras da classe.",
        badCode: `// ANTI-PATTERN: Qualquer chamador pode fazer pedido.getItens().clear()
public class PedidoCorporativo {
    private final List<String> itens = new ArrayList<>();
    public List<String> getItens() {
        return this.itens;
    }
}`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Encapsulamento blindado com cópia imutável
public class PedidoCorporativo {
    private final List<String> itens = new ArrayList<>();
    public void adicionarItem(String sku) {
        if (sku == null || sku.isBlank()) throw new IllegalArgumentException("SKU inválido");
        this.itens.add(sku.trim());
    }
    public List<String> getItens() {
        return List.copyOf(this.itens);
    }
}`,
      },
    ],
    productionSnippet: {
      fileName: "BankAccountAggregate.java",
      description: "Entidade de domínio com validação de saldo e histórico blindado.",
      code: `package com.devlife.playbook.oop;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

public final class BankAccountAggregate {
    private final String accountId;
    private BigDecimal balance;
    private final List<String> auditLog = new ArrayList<>();

    public BankAccountAggregate(String accountId, BigDecimal openingBalance) {
        this.accountId = Objects.requireNonNull(accountId);
        this.balance = Objects.requireNonNull(openingBalance);
    }

    public void debit(BigDecimal amount, String reason) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Valor de débito deve ser positivo");
        }
        if (this.balance.compareTo(amount) < 0) {
            throw new IllegalStateException("Saldo insuficiente para a operação");
        }
        this.balance = this.balance.subtract(amount);
        this.auditLog.add("DEBIT:" + amount + ":" + reason);
    }

    public BigDecimal getBalance() { return balance; }
    public List<String> getAuditLog() { return List.copyOf(auditLog); }
}`,
    },
  },
  {
    moduleId: "exceptions",
    title: "Tratamento de Exceções: Nunca Esconda a Poeira Debaixo do Tapete",
    subtitle: "Por que o catch vazio é o maior inimigo do suporte e como fechar recursos automaticamente.",
    badgeLabel: "Módulo 05 · Exceções",
    goldenRules: [
      "Nunca deixe um bloco catch vazio: esconder o erro faz o sistema falhar em silêncio sem deixar pistas nos logs.",
      "Ao lançar uma nova exceção dentro do catch, passe a exceção original como segundo parâmetro: new MinhaException(\"Mensagem clara\", erroOriginal).",
      "Sempre abra arquivos e conexões dentro do parêntese do try: 'try (var recurso = ...)' para que o Java feche tudo sozinho mesmo se der erro.",
    ],
    commonTraps: [
      {
        trapTitle: "Fazer um try-catch vazio ou apenas dar e.printStackTrace() e seguir o código",
        analogy: "É como desligar a sirene de incêndio do prédio sem apagar o fogo: o barulho some, mas o problema continua queimando lá dentro.",
        whatHappens:
          "A aplicação engole o erro em silêncio. O cliente clica em finalizar compra, nada acontece na tela, o pedido fica pela metade e o time de suporte passa horas sem achar nada nos logs.",
        badExample: `// O que o aprendiz faz para o compilador parar de reclamar:
try {
    emitirNotaFiscal(pedidoId);
} catch (Exception e) {
    // Deixa vazio ou só imprime no console local
}`,
        howToAvoid:
          "Se você capturou um erro que não dá para resolver ali mesmo, registre o contexto no log oficial e relance uma exceção de negócio passando o erro original ('e') junto.",
        goodExample: `// Como o time sênior recomenda:
try {
    emitirNotaFiscal(pedidoId);
} catch (IOException e) {
    throw new FaturamentoException(
        "Não foi possível emitir a NF do pedido " + pedidoId,
        e // Mantém a causa original para o suporte investigar!
    );
}`,
      },
    ],
    antiPatterns: [
      {
        title: "Engolir Exceção no Catch vs Relançar com Contexto e Causa Raiz",
        problemDescription:
          "Ignorar a exceção ou descartar o objeto 'cause' apaga a linha exata onde o erro aconteceu.",
        badCode: `// ANTI-PATTERN: Esconde a falha ou perde a pilha de chamadas original
try {
    integrarPagamento(pedidoId);
} catch (IOException e) {
    throw new RuntimeException("Falha no pagamento: " + e.getMessage());
}`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Preserva a causa original (cause) integralmente
try {
    integrarPagamento(pedidoId);
} catch (IOException cause) {
    throw new GatewayIntegrationException(
        "Falha ao comunicar com gateway para o pedido " + pedidoId,
        cause
    );
}`,
      },
    ],
    productionSnippet: {
      fileName: "ResilientFileProcessor.java",
      description: "Leitura segura com try-with-resources e preservação da causa original do erro.",
      code: `package com.devlife.playbook.exceptions;

import java.io.BufferedReader;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

public final class ResilientFileProcessor {
    public String readHeaderLine(Path file) {
        try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            String header = reader.readLine();
            if (header == null || header.isBlank()) {
                throw new IllegalStateException("Cabeçalho ausente no arquivo: " + file);
            }
            return header;
        } catch (IOException cause) {
            throw new IllegalStateException("Erro de I/O ao processar arquivo " + file, cause);
        }
    }
}`,
    },
  },
  {
    moduleId: "io",
    title: "Arquivos & I/O sem Vazamento de Memória nem Acentos Quebrados",
    subtitle: "Como ler e gravar arquivos fechando a torneira automaticamente e mantendo acentos perfeitos em qualquer servidor.",
    badgeLabel: "Módulo 06 · Entrada e Saída",
    goldenRules: [
      "Sempre abra leitores e escritores de arquivos dentro de 'try (BufferedReader reader = ...)' para o arquivo nunca ficar preso no sistema operacional.",
      "Defina sempre StandardCharsets.UTF_8 ao ler ou salvar textos, garantindo que palavras com 'ç' e 'ã' não virem símbolos estranhos.",
      "Em classes serializáveis, marque campos de senha ou token com 'transient' para que nunca sejam gravados em disco.",
    ],
    commonTraps: [
      {
        trapTitle: "Abrir um arquivo e chamar .close() apenas na última linha do método",
        analogy: "É como abrir a torneira para encher um balde e ir atender o telefone: se der um imprevisto no caminho, a torneira fica aberta inundando a casa.",
        whatHappens:
          "Se acontecer qualquer erro na metade da leitura do arquivo, o código pula direto para fora do método sem passar pelo .close(). Depois de algumas horas, o servidor Linux atinge o limite de arquivos abertos e trava.",
        badExample: `// O que o aprendiz faz:
BufferedReader reader = Files.newBufferedReader(caminho);
String texto = reader.readLine(); // Se der erro aqui, nunca fecha!
reader.close();`,
        howToAvoid:
          "Sempre declare o BufferedReader ou InputStream dentro dos parênteses do try (try-with-resources) com StandardCharsets.UTF_8.",
        goodExample: `// Como o time sênior recomenda:
try (BufferedReader reader = Files.newBufferedReader(caminho, StandardCharsets.UTF_8)) {
    return reader.readLine(); // Fecha sozinho com 100% de certeza!
}`,
      },
    ],
    antiPatterns: [
      {
        title: "Leitura Manual sem UTF-8 vs Try-With-Resources com NIO.2",
        problemDescription:
          "Ler arquivos sem try-with-resources e sem UTF-8 explícito trava arquivos no servidor e corrompe acentos.",
        badCode: `// ANTI-PATTERN: Encoding dependente do SO e risco de arquivo preso
FileReader fr = new FileReader("relatorio.csv");
int ch = fr.read();
fr.close();`,
        goodCode: `// PADRÃO DE PRODUÇÃO: NIO.2 com UTF-8 explícito e fechamento automático
Path path = Path.of("relatorio.csv");
try (BufferedReader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
    String primeiraLinha = reader.readLine();
}`,
      },
    ],
    productionSnippet: {
      fileName: "AtomicReportWriter.java",
      description: "Gravação de arquivo em UTF-8 com fechamento garantido via NIO.2.",
      code: `package com.devlife.playbook.io;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;

public final class AtomicReportWriter {
    public void writeLines(Path target, List<String> lines) throws IOException {
        Path parent = target.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        try (BufferedWriter writer = Files.newBufferedWriter(
                target,
                StandardCharsets.UTF_8,
                StandardOpenOption.CREATE,
                StandardOpenOption.TRUNCATE_EXISTING)) {
            for (String line : lines) {
                writer.write(line);
                writer.newLine();
            }
        }
    }
}`,
    },
  },
  {
    moduleId: "gui",
    title: "Interfaces Gráficas Fluídas & Separação entre Tela e Regra",
    subtitle: "Como evitar que a janela congele ao clicar em um botão e como tratar campos digitados pelo usuário.",
    badgeLabel: "Módulo 07 · Interface Gráfica",
    goldenRules: [
      "Nunca rode consultas demoradas de banco ou internet direto dentro do clique do botão: isso congela a tela inteira para o usuário.",
      "Trate sempre NumberFormatException quando converter textos digitados pelo usuário para número.",
      "Mantenha fórmulas e cálculos em uma classe separada da janela para conseguir testar tudo sem precisar abrir a tela.",
    ],
    commonTraps: [
      {
        trapTitle: "Rodar uma consulta demorada direto dentro do ActionListener do botão",
        analogy: "É como o caixa do restaurante largar o balcão para ir cozinhar o prato: a fila inteira fica parada esperando até ele voltar.",
        whatHappens:
          "A mesma linha de execução que escuta o clique do botão também desenha a janela. Se ela ficar 5 segundos esperando o banco responder, a janela inteira fica branca e o Windows diz que o programa 'Não Está Respondendo'.",
        badExample: `// O que o aprendiz faz:
botaoBuscar.addActionListener(e -> {
    String relatorio = buscarNoBancoDemorado(); // Trava a janela por 5s!
    labelStatus.setText(relatorio);
});`,
        howToAvoid:
          "Dispare a tarefa demorada em segundo plano (CompletableFuture ou SwingWorker) e volte para a thread da tela apenas para atualizar o texto do componente.",
        goodExample: `// Como o time sênior recomenda:
botaoBuscar.addActionListener(e -> {
    botaoBuscar.setEnabled(false);
    CompletableFuture.supplyAsync(this::buscarNoBancoDemorado)
        .thenAccept(res -> SwingUtilities.invokeLater(() -> {
            labelStatus.setText(res);
            botaoBuscar.setEnabled(true);
        }));
});`,
      },
    ],
    antiPatterns: [
      {
        title: "Travamento da Tela no Clique vs Processamento em Segundo Plano",
        problemDescription:
          "Operações lentas dentro do listener congelam o desenho da janela.",
        badCode: `// ANTI-PATTERN: Congela toda a janela gráfica durante a consulta
botaoConsultar.addActionListener(e -> {
    String dados = servicoRemoto.buscarRelatorioPesado();
    labelResultado.setText(dados);
});`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Trabalha em background e atualiza a tela com segurança
botaoConsultar.addActionListener(e -> {
    botaoConsultar.setEnabled(false);
    CompletableFuture.supplyAsync(servicoRemoto::buscarRelatorioPesado)
        .thenAccept(dados -> SwingUtilities.invokeLater(() -> {
            labelResultado.setText(dados);
            botaoConsultar.setEnabled(true);
        }));
});`,
      },
    ],
    productionSnippet: {
      fileName: "TemperatureConverterController.java",
      description: "Controller separado da tela com conversão segura de texto para número.",
      code: `package com.devlife.playbook.gui;

import java.util.OptionalDouble;

public final class TemperatureConverterController {
    public OptionalDouble parseAndConvertFahrenheitToCelsius(String rawInput) {
        if (rawInput == null || rawInput.isBlank()) {
            return OptionalDouble.empty();
        }
        try {
            double fahrenheit = Double.parseDouble(rawInput.trim().replace(',', '.'));
            double celsius = (fahrenheit - 32.0) * 5.0 / 9.0;
            return OptionalDouble.of(Math.round(celsius * 100.0) / 100.0);
        } catch (NumberFormatException ex) {
            return OptionalDouble.empty();
        }
    }
}`,
    },
  },
  {
    moduleId: "threads",
    title: "Threads & Execução Paralela sem Perder Contagens",
    subtitle: "A diferença real entre .start() e .run() e como somar contadores quando vários acessos acontecem juntos.",
    badgeLabel: "Módulo 08 · Threads & Concorrência",
    goldenRules: [
      "Para rodar em paralelo de verdade, chame sempre thread.start(). Chamar thread.run() roda tudo na mesma fila e trava quem chamou.",
      "Quando várias requisições mexem no mesmo contador ao mesmo tempo, não use 'contador++': use AtomicInteger.incrementAndGet().",
      "Se uma thread precisa ler uma variável booleana para saber quando parar, use AtomicBoolean ou volatile.",
    ],
    commonTraps: [
      {
        trapTitle: "Usar int contador++ compartilhado entre várias requisições simultâneas",
        analogy: "Duas pessoas olham para um placar marcando '10' ao mesmo tempo, somam 1 de cabeça e ambas escrevem '11' no quadro — uma das somas simplesmente desapareceu.",
        whatHappens:
          "Em horário de pico, duas threads leem o mesmo número antes de a outra salvar, sobrescrevendo o valor. No fim do dia, o contador de vendas ou acessos bate errado.",
        badExample: `// O que o aprendiz faz:
public class ContadorAcessos {
    private int acessos = 0;
    public void registrar() {
        acessos++; // Perde contagens quando duas pessoas entram juntas!
    }
}`,
        howToAvoid:
          "Se uma variável numérica é compartilhada entre várias threads, troque o int comum por AtomicInteger e use incrementAndGet().",
        goodExample: `// Como o time sênior recomenda:
public class ContadorAcessos {
    private final AtomicInteger acessos = new AtomicInteger(0);
    public int registrar() {
        return acessos.incrementAndGet(); // Fila atômica: nunca perde 1 acesso!
    }
}`,
      },
    ],
    antiPatterns: [
      {
        title: "Contador ++ sem Sincronização vs AtomicInteger",
        problemDescription:
          "Múltiplas threads executando 'count++' ao mesmo tempo sobrescrevem o valor uma da outra.",
        badCode: `// ANTI-PATTERN: Perde incrementos sob acessos simultâneos
public class RequestCounter {
    private int count = 0;
    public void hit() { count++; }
    public int get() { return count; }
}`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Operação atômica segura para alta concorrência
public class RequestCounter {
    private final AtomicInteger count = new AtomicInteger(0);
    public int hit() { return count.incrementAndGet(); }
    public int get() { return count.get(); }
}`,
      },
    ],
    productionSnippet: {
      fileName: "GracefulWorkerLoop.java",
      description: "Worker em segundo plano com parada limpa e contador atômico.",
      code: `package com.devlife.playbook.threads;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

public final class GracefulWorkerLoop implements Runnable {
    private final AtomicBoolean running = new AtomicBoolean(true);
    private final AtomicLong processedCount = new AtomicLong(0);

    @Override
    public void run() {
        while (running.get() && !Thread.currentThread().isInterrupted()) {
            processedCount.incrementAndGet();
            Thread.onSpinWait();
        }
    }

    public void shutdown() {
        running.set(false);
    }

    public long getProcessedCount() {
        return processedCount.get();
    }
}`,
    },
  },
  {
    moduleId: "jdbc",
    title: "Banco de Dados & JDBC: Blindagem contra Invasão e Queda do Servidor",
    subtitle: "Por que nunca somar texto com '+' dentro do SQL e como fechar conexões e transações sem travar o banco.",
    badgeLabel: "Módulo 09 · JDBC & Banco de Dados",
    goldenRules: [
      "Nunca concatene variáveis com '+' dentro de uma string SQL: use sempre PreparedStatement com pontos de interrogação '?'.",
      "Sempre coloque Connection, PreparedStatement e ResultSet dentro de um bloco try (...) para devolver a conexão ao banco assim que a consulta terminar.",
      "Quando fizer duas gravações que dependem uma da outra (transação), faça conn.rollback() dentro do catch se algo falhar.",
    ],
    commonTraps: [
      {
        trapTitle: "Concatenar variáveis de texto direto no SQL e esquecer a conexão aberta",
        analogy: "Concatenar texto no SQL é como assinar um cheque em branco e deixar o cliente preencher o valor; esquecer a conexão aberta é ocupar todas as mesas do restaurante mesmo depois de os clientes irem embora.",
        whatHappens:
          "Abre brecha grave de SQL Injection (um invasor pode digitar comandos no campo de e-mail para ler ou apagar tabelas) e esgota o limite de conexões do MySQL em poucos minutos, derrubando todo o sistema.",
        badExample: `// O que o aprendiz faz:
Statement st = conn.createStatement();
String sql = "SELECT * FROM users WHERE email = '" + email + "'";
ResultSet rs = st.executeQuery(sql); // Vulnerável a invasão e vaza conexão!`,
        howToAvoid:
          "Use sempre PreparedStatement com interrogações '?' para preencher os parâmetros e coloque a conexão dentro do parêntese do try (try-with-resources).",
        goodExample: `// Como o time sênior recomenda:
String sql = "SELECT id, username FROM users WHERE email = ?";
try (Connection conn = pool.getConnection();
     PreparedStatement ps = conn.prepareStatement(sql)) {
    ps.setString(1, email); // Blindado contra SQL Injection!
    try (ResultSet rs = ps.executeQuery()) {
        // Lê os dados e fecha tudo automaticamente ao sair do bloco
    }
}`,
      },
    ],
    antiPatterns: [
      {
        title: "SQL Concatenado e Cursores Abertos vs PreparedStatement com Try-With-Resources",
        problemDescription:
          "Concatenar parâmetros expõe o banco a invasão e não usar try-with-resources esgota as conexões disponíveis.",
        badCode: `// ANTI-PATTERN: Vulnerável a SQL Injection e vaza cursor
Statement st = conn.createStatement();
ResultSet rs = st.executeQuery(
    "SELECT id FROM users WHERE username = '" + user + "'"
);`,
        goodCode: `// PADRÃO DE PRODUÇÃO: Parametrização segura e fechamento automático
String sql = "SELECT id FROM users WHERE username = ?";
try (PreparedStatement ps = conn.prepareStatement(sql)) {
    ps.setString(1, user);
    try (ResultSet rs = ps.executeQuery()) {
        // leitura segura do ResultSet
    }
}`,
      },
    ],
    productionSnippet: {
      fileName: "TransactionalBatchRepository.java",
      description: "Template JDBC seguro com transação atômica, gravação em lote e rollback automático em caso de erro.",
      code: `package com.devlife.playbook.jdbc;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.List;

public final class TransactionalBatchRepository {
    public record LedgerEntry(String accountId, BigDecimal amount) {}

    public int[] salvarLancamentosEmLote(Connection conn, List<LedgerEntry> entries) throws SQLException {
        boolean previousAutoCommit = conn.getAutoCommit();
        conn.setAutoCommit(false);
        String sql = "INSERT INTO ledger_entries (account_id, amount) VALUES (?, ?)";

        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            for (LedgerEntry entry : entries) {
                ps.setString(1, entry.accountId());
                ps.setBigDecimal(2, entry.amount());
                ps.addBatch();
            }
            int[] affected = ps.executeBatch();
            conn.commit();
            return affected;
        } catch (SQLException ex) {
            conn.rollback();
            throw ex;
        } finally {
            conn.setAutoCommit(previousAutoCommit);
        }
    }
}`,
    },
  },
];

function normalizePlaybookQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function matchesPlaybookChapterQuery(
  chapter: ArchitecturePlaybookChapter,
  query: string,
): boolean {
  const normalizedQuery = normalizePlaybookQuery(query);
  if (!normalizedQuery) {
    return true;
  }

  const searchableText = [
    chapter.title,
    chapter.subtitle,
    chapter.badgeLabel,
    chapter.moduleId,
    ...chapter.goldenRules,
    ...chapter.commonTraps.flatMap((trap) => [
      trap.trapTitle,
      trap.analogy ?? "",
      trap.whatHappens,
      trap.badExample,
      trap.goodExample,
      trap.howToAvoid,
    ]),
    ...chapter.antiPatterns.flatMap((pattern) => [
      pattern.title,
      pattern.problemDescription,
      pattern.badCode,
      pattern.goodCode,
    ]),
    chapter.productionSnippet.fileName,
    chapter.productionSnippet.description,
    chapter.productionSnippet.code,
  ].join(" ");

  return normalizePlaybookQuery(searchableText).includes(normalizedQuery);
}

/**
 * Retorna os capítulos do Playbook que estão desbloqueados com base nos IDs de módulos concluídos.
 */
export function getUnlockedPlaybookChapters(
  completedModuleIds: Iterable<string>,
): ArchitecturePlaybookChapter[] {
  const completedSet = new Set(completedModuleIds);
  return PLAYBOOK_CHAPTERS.filter((chapter) => completedSet.has(chapter.moduleId));
}

/**
 * Calcula o estado completo de todos os capítulos do Playbook a partir do progresso real do aluno.
 * Um capítulo é desbloqueado quando o módulo foi concluído (ou possui aulas concluídas na trilha ativa),
 * garantindo que os módulos já estudados pelo aluno estejam disponíveis para consulta imediata.
 */
export function getPlaybookChaptersWithStatus(): {
  chapters: ResolvedPlaybookChapter[];
  unlockedCount: number;
  fullyCompletedCount: number;
  totalChapters: number;
} {
  const snapshot = getProgressSnapshot();
  const completedModuleIds: string[] = [];

  const chapters: ResolvedPlaybookChapter[] = PLAYBOOK_CHAPTERS.map((chapter) => {
    const areaConcepts = generatedConcepts.filter((c) => c.areaId === chapter.moduleId);
    const totalLessons = areaConcepts.length;
    const completedLessons = areaConcepts.filter((c) => snapshot.completedIds.has(c.id)).length;
    const progressPercent =
      totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);

    const isModuleCompleted = totalLessons > 0 && completedLessons === totalLessons;
    if (isModuleCompleted) {
      completedModuleIds.push(chapter.moduleId);
    }

    const areaMeta = generatedAreas.find((a) => a.id === chapter.moduleId);
    const unlocked = isModuleCompleted || completedLessons > 0 || (areaMeta?.learnedConcepts ?? 0) > 0;

    return {
      ...chapter,
      unlocked,
      completedLessons,
      totalLessons,
      progressPercent,
    };
  });

  const strictlyUnlocked = getUnlockedPlaybookChapters(completedModuleIds);

  return {
    chapters,
    unlockedCount: chapters.filter((c) => c.unlocked).length + 1,
    fullyCompletedCount: strictlyUnlocked.length,
    totalChapters: chapters.length + 1,
  };
}
