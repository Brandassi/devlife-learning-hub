import extraChallenges from "../data/lessonChallengesExtra.json";
import authoredExplanations from "../data/lessonChallengeExplanations.json";

export interface LessonPrReviewChallenge {
  conceptId: string;
  prTitle: string;
  codeSnippet: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  // Why each parecer is right or wrong, in the order of `options` (shown after the answer).
  optionExplanations?: string[];
}

const DEFAULT_PR_QUESTION =
  "Como Tech Lead revisor deste código, qual apontamento técnico você deve fazer antes de aprovar?";

export const AUTHORED_PR_CHALLENGES: readonly LessonPrReviewChallenge[] = [
  // 1. Fundamentos & Tipos
  {
    conceptId: "introducao",
    prTitle: "PR #101: Script de deploy e empacotamento nativo do motor de faturamento",
    codeSnippet: `public class BillingBootstrap {
    public static void main(String[] args) {
        String osArch = System.getProperty("os.arch");
        if (!osArch.equals("amd64")) {
            throw new IllegalStateException("Recompile o código-fonte .java para esta arquitetura!");
        }
        System.out.println("Motor de faturamento iniciado.");
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Aprovar o bloqueio de arquitetura, pois o compilador javac gera instruções assembly específicas do processador local.",
      "Remover a trava de arquitetura de CPU: o javac gera bytecode (.class) neutro de plataforma e cabe à JVM de cada servidor traduzi-lo via JIT para o hardware hospedeiro.",
      "Alterar o método main para retornar int em vez de void para sinalizar o código de saída ao Linux.",
      "Substituir System.getProperty por variáveis globais estáticas compiladas em C++.",
    ],
    correctIndex: 1,
    explanation:
      "O bytecode Java (.class) é independente de arquitetura e sistema operacional (Write Once, Run Anywhere). Bloquear a execução por 'os.arch' viola a portabilidade da JVM, que já abstrai o hardware via interpretador e compilador JIT.",
  },
  {
    conceptId: "tipos-primitivos",
    prTitle: "PR #142: Otimização do cálculo de descontos e rateio em pedidos do checkout",
    codeSnippet: `public class CalculadoraCheckout {
    public double calcularTotalComDesconto(int qtdItens, double precoUnitario) {
        double subtotal = qtdItens * precoUnitario;
        double taxaDesconto = 1 / 10; // 10% de desconto promocional
        return subtotal - (subtotal * taxaDesconto);
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O método está correto e aplicará 10% de desconto com precisão de ponto flutuante.",
      "A expressão '1 / 10' realiza divisão inteira (resultando em 0.0) e o uso de 'double' para valores monetários sofre de imprecisão binária IEEE 754; deve-se usar BigDecimal com RoundingMode.",
      "O tipo int em 'qtdItens' causará NullPointerException caso o carrinho esteja vazio.",
      "Deve-se trocar double por float para dobrar a capacidade de casas decimais no cálculo financeiro.",
    ],
    correctIndex: 1,
    explanation:
      "Há dois bugs críticos de engenharia: primeiro, a divisão entre literais int (1 / 10) trunca o resultado para 0 antes de converter para double, zerando o desconto; segundo, valores monetários em Java corporativo exigem BigDecimal para evitar erros de arredondamento binário (IEEE 754).",
  },
  {
    conceptId: "variaveis-e-sintaxe",
    prTitle: "PR #148: Cálculo de frete expresso com acumulador de faixa de CEP",
    codeSnippet: `public class CalculadoraFrete {
    private double taxaBase = 15.0;

    public double estimarEntrega(boolean expresso) {
        if (expresso) {
            double taxaBase = 35.0; // Acréscimo de urgência
        }
        return taxaBase;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Solicitar correção imediata: a declaração 'double taxaBase = 35.0' dentro do if faz variable shadowing da variável de instância e morre ao fim do bloco, retornando sempre 15.0.",
      "Aprovar o PR, pois a variável declarada no bloco if sobrescreve automaticamente o atributo da classe.",
      "Solicitar a remoção do tipo boolean, pois Java só aceita inteiros 0 e 1 em estruturas condicionais.",
      "Marcar o método como abstract para forçar a leitura do atributo atualizado.",
    ],
    correctIndex: 0,
    explanation:
      "Declarar 'double taxaBase' dentro do escopo do bloco if cria uma nova variável local (shadowing) cujo ciclo de vida se encerra na chave de fechamento do if. O método sempre retornará o atributo de instância (15.0), ignorando o frete expresso.",
  },
  {
    conceptId: "operadores-matematicos",
    prTitle: "PR #154: Geração de janela de expiração de token de longa duração",
    codeSnippet: `public class TokenExpirationService {
    public long calcularTimestampExpiracao(long agoraMillis) {
        // Expira em 45 dias (em milissegundos)
        long janelaMillis = 45 * 24 * 60 * 60 * 1000;
        return agoraMillis + janelaMillis;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O cálculo é seguro porque a variável de destino 'janelaMillis' foi declarada como long.",
      "Bloquear o merge: a multiplicação é avaliada inteiramente em 32 bits (int) antes da atribuição ao long, sofrendo integer overflow (valor negativo/truncado); o primeiro literal deve ser '45L'.",
      "Substituir o operador '*' pelo operador '^' para exponenciação nativa em Java.",
      "Converter 'agoraMillis' para short a fim de economizar memória na stack.",
    ],
    correctIndex: 1,
    explanation:
      "Em Java, literais numéricos inteiros sem sufixo são do tipo int (limite máximo ~2,14 bilhões). Como 45 dias em milissegundos (3.888.000.000) ultrapassa Integer.MAX_VALUE, ocorre overflow aritmético silencioso antes da promoção para long. Usar '45L' força a expressão inteira para 64 bits.",
  },
  {
    conceptId: "constantes-e-modificador-final",
    prTitle: "PR #161: Definição de limites operacionais de PIX no serviço de tesouraria",
    codeSnippet: `public class PoliticaPix {
    public static double LIMITE_NOTURNO = 1000.00;

    public boolean permiteTransferencia(double valor, boolean horarioNoturno) {
        return !horarioNoturno || valor <= LIMITE_NOTURNO;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "A constante está protegida contra alterações porque seu identificador está em letras maiúsculas.",
      "Exigir o modificador 'final' (public static final BigDecimal LIMITE_NOTURNO): sem 'final', qualquer classe do sistema pode mutar o atributo estático em runtime, criando falha de segurança concorrente.",
      "Remover o modificador 'static' para que a JVM aloque a constante no pool de strings.",
      "Trocar 'public' por 'transient' para impedir modificações externas.",
    ],
    correctIndex: 1,
    explanation:
      "Um campo 'public static' sem 'final' é um estado global mutável. Em ambientes multithread corporativos, qualquer ponto do código pode alterar PoliticaPix.LIMITE_NOTURNO acidentalmente ou maliciosamente. Constantes reais exigem 'static final' e tipo imutável.",
  },

  // 2. Wrapper Classes & Autoboxing
  {
    conceptId: "wrapper-classes-envolucros-de-tipos-primitivos",
    prTitle: "PR #189: Validação de alçada de aprovação de pedidos corporativos B2B",
    codeSnippet: `public class ValidadorAlcada {
    public boolean aprovarAutomaticamente(Integer codigoCentroCusto, Integer codigoAutorizado) {
        if (codigoCentroCusto == codigoAutorizado) {
            return true;
        }
        return false;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Aprovar o código, pois o operador '==' compara o valor numérico de qualquer instância Integer.",
      "Rejeitar o uso de '==' entre objetos Integer: fora do intervalo de cache (-128 a 127), '==' compara referências de memória e retorna false para valores iguais (ex.: 500 == 500); deve-se usar Objects.equals(a, b).",
      "Converter os parâmetros para String e compará-los com o operador '=='.",
      "Aumentar o heap da JVM para que o operador '==' funcione para números acima de 127.",
    ],
    correctIndex: 1,
    explanation:
      "O uso de '==' entre objetos Integer fora do intervalo -128 a 127 (IntegerCache da JVM) compara referências de memória e não o valor numérico, provocando falha intermitente em produção quando os códigos passam de 127. A comparação segura entre Wrappers deve usar Objects.equals().",
  },
  {
    conceptId: "autoboxing",
    prTitle: "PR #194: Consolidação de pontuação de fidelidade de clientes sem histórico",
    codeSnippet: `public class FidelidadeService {
    public int somarPontos(Map<String, Integer> saldosPorCliente, String clienteId) {
        int pontosAtuais = saldosPorCliente.get(clienteId);
        return pontosAtuais + 100;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Quando o cliente não existe no Map, get() retorna null e o unboxing implícito para 'int' converte automaticamente para 0.",
      "Apontar bug crítico de NullPointerException: se o cliente não estiver no Map, get() retorna null e o unboxing implícito para o tipo primitivo 'int' invoca null.intValue(), quebrando a requisição; usar getOrDefault(clienteId, 0).",
      "O Map<String, Integer> não compila porque coleções Java aceitam apenas tipos primitivos.",
      "O método deve lançar ClassCastException ao somar int com literal numérico.",
    ],
    correctIndex: 1,
    explanation:
      "Quando 'saldosPorCliente.get(clienteId)' retorna null para um cliente novo, a atribuição direta para 'int pontosAtuais' força a JVM a executar o unboxing implícito (chamando .intValue() na referência nula), disparando NullPointerException imediato em produção.",
  },

  // 3. POO & Design
  {
    conceptId: "orientacao-a-objetos-oo",
    prTitle: "PR #210: Entidade de domínio de Conta Corrente com ajuste direto de saldo",
    codeSnippet: `public class ContaCorrente {
    public BigDecimal saldo = BigDecimal.ZERO;
    public String titular;
}

// Em outro serviço:
conta.saldo = conta.saldo.subtract(new BigDecimal("5000.00"));`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Aprovar o modelo anêmico com atributos públicos, pois elimina chamadas de métodos e melhora o encapsulamento.",
      "Solicitar refatoração para encapsulamento rico: tornar os atributos private e expor métodos de domínio (debitar/creditar) que validem saldo disponível e invariantes de negócio dentro da própria entidade.",
      "Manter os atributos public, mas adicionar a palavra-chave 'synchronized' na declaração da classe.",
      "Transformar todos os campos em variáveis globais estáticas.",
    ],
    correctIndex: 1,
    explanation:
      "Expor o estado interno como 'public' viola o encapsulamento e espalha regras de negócio pelos serviços consumidores, permitindo que o saldo fique inconsistente ou negativo sem passar por auditoria e validação de domínio.",
  },
  {
    conceptId: "metodos-get-e-set-encapsulamento",
    prTitle: "PR #224: Exposição do histórico de transações auditadas da carteira digital",
    codeSnippet: `public final class CarteiraAuditada {
    private final List<String> transacoes = new ArrayList<>();

    public void registrar(String codigoTransacao) {
        transacoes.add(Objects.requireNonNull(codigoTransacao));
    }

    public List<String> getTransacoes() {
        return this.transacoes;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Como o atributo 'transacoes' é 'private final', a lista retornada por getTransacoes() já é 100% imutável.",
      "Apontar vazamento de referência interna: retornar 'this.transacoes' diretamente permite que o chamador execute getTransacoes().clear() e apague a auditoria; o getter deve retornar Collections.unmodifiableList(transacoes) ou List.copyOf(transacoes).",
      "Remover o modificador 'final' do atributo para impedir que elementos sejam adicionados.",
      "Alterar o retorno do getter para ArrayList<String> para restringir mutações.",
    ],
    correctIndex: 1,
    explanation:
      "O modificador 'final' em um atributo de coleção impede apenas que a referência aponte para outra lista, mas não impede que o conteúdo da lista seja alterado. Retornar a referência direta do ArrayList quebra o encapsulamento; deve-se retornar uma visão imutável ou cópia defensiva.",
  },
  {
    conceptId: "polimorfismo-sobrescrita-de-metodos",
    prTitle: "PR #238: Implementação de igualdade lógica para chave de cache de Produto",
    codeSnippet: `public class ChaveProduto {
    private final String sku;

    public ChaveProduto(String sku) {
        this.sku = sku;
    }

    @Override
    public boolean equals(Object obj) {
        if (this == obj) return true;
        if (!(obj instanceof ChaveProduto other)) return false;
        return Objects.equals(this.sku, other.sku);
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O código cumpre integralmente o contrato de objetos Java para uso em HashSet e HashMap.",
      "Bloquear aprovação: a classe sobrescreve equals() mas omite hashCode(), violando o contrato de Object e fazendo com que instâncias com mesmo SKU não sejam encontradas em HashMap ou sejam duplicadas em HashSet.",
      "O método equals() deveria receber ChaveProduto como parâmetro em vez de Object.",
      "A anotação @Override causa erro de compilação em métodos herdados de Object.",
    ],
    correctIndex: 1,
    explanation:
      "O contrato fundamental de java.lang.Object determina que objetos iguais segundo equals() DEVEM produzir o mesmo hashCode(). Omitir hashCode() faz com que duas instâncias com o mesmo SKU caiam em buckets diferentes de um HashMap ou HashSet, gerando vazamento de cache e duplicatas.",
  },

  // 4. Exceções
  {
    conceptId: "exception-try-catch-e-finally",
    prTitle: "PR #255: Leitura de arquivo de remessa bancária CNAB no job noturno",
    codeSnippet: `public class LeitorRemessaCnab {
    public String lerPrimeiraLinha(Path arquivo) throws IOException {
        BufferedReader reader = Files.newBufferedReader(arquivo);
        String linha = reader.readLine();
        if (linha == null) {
            throw new IllegalStateException("Arquivo de remessa vazio");
        }
        reader.close();
        return linha;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O método fecha corretamente o arquivo em todos os cenários possíveis de execução.",
      "Exigir o uso de try-with-resources: se readLine() lançar IOException ou se o arquivo estiver vazio (lançando IllegalStateException), reader.close() nunca será executado, causando vazamento de descritores de arquivo (file descriptors) no servidor.",
      "Substituir o throw por System.exit(1) para liberar a memória do sistema operacional.",
      "Remover a cláusula throws IOException da assinatura para evitar vazamento de recursos.",
    ],
    correctIndex: 1,
    explanation:
      "Chamar reader.close() manualmente no final do método deixa o recurso aberto sempre que uma exceção ocorre antes dessa linha. O padrão obrigatório desde o Java 7 para qualquer Closeable/AutoCloseable é o bloco try-with-resources, que garante o fechamento determinístico.",
  },
  {
    conceptId: "exception-multi-catch-stacktrace-e-throws",
    prTitle: "PR #262: Integração com gateway externo de antifraude de cartões",
    codeSnippet: `public class AntifraudeClient {
    public void notificarTransacao(String transacaoId) {
        try {
            enviarPayloadHttp(transacaoId);
        } catch (Exception e) {
            // Ignora erro para não travar a tela
        }
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Excelente prática de resiliência, pois blocos catch vazios evitam que erros apareçam nos logs de produção.",
      "Rejeitar o catch vazio (exception swallowing): engolir Exception silenciosamente oculta falhas graves de rede, timeout e serialização sem rastreabilidade nem stack trace, tornando incidentes impossíveis de diagnosticar.",
      "Trocar catch (Exception e) por catch (Throwable t) mantendo o bloco vazio.",
      "Usar e.getMessage() sem registrar log nem propagar exceção de domínio.",
    ],
    correctIndex: 1,
    explanation:
      "Bloco catch vazio ('exception swallowing') é uma das piores antipráticas em sistemas distribuídos: falhas críticas na comunicação com o antifraude passam despercebidas, sem métricas nem stack trace nos logs estruturados, comprometendo a observabilidade da plataforma.",
  },
  {
    conceptId: "exception-hierarquia-das-classes",
    prTitle: "PR #269: Handler global de processamento de lotes de notas fiscais",
    codeSnippet: `public class ProcessadorLoteNfe {
    public void executarLote(List<String> xmls) {
        try {
            validarLote(xmls);
        } catch (Throwable t) {
             tentarReprocessarEmMemoria(xmls);
        }
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Capturar Throwable é recomendado para tratar OutOfMemoryError com reprocessamento em memória.",
      "Não se deve capturar Throwable ou Error (como OutOfMemoryError / StackOverflowError) para lógica de retentativa de negócio, pois indicam estado irrecuperável da JVM; capture apenas subtipos de Exception específicos.",
      "Error é uma exceção verificada (checked) que o compilador obriga a declarar na cláusula throws.",
      "RuntimeException herda diretamente de Error na hierarquia padrão do Java.",
    ],
    correctIndex: 1,
    explanation:
      "Na hierarquia de Throwable, a ramificação Error (OutOfMemoryError, VirtualMachineError) representa falhas fatais da JVM. Capturar Throwable e tentar reprocessar o lote em memória durante um OutOfMemoryError agrava o colapso do processo.",
  },

  // 5. Coleções
  {
    conceptId: "collection-introducao",
    prTitle: "PR #281: Higienização de pedidos expirados na fila em memória",
    codeSnippet: `public class HigienizadorPedidos {
    public void removerCancelados(List<Pedido> pedidos) {
        for (Pedido pedido : pedidos) {
            if (pedido.isCancelado()) {
                pedidos.remove(pedido);
            }
        }
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O laço for-each remove elementos da lista com segurança em qualquer implementação de List.",
      "Bloquear o PR: chamar pedidos.remove(pedido) diretamente dentro de um enhanced for-loop invalida o modCount do iterador e lança ConcurrentModificationException em runtime; deve-se usar pedidos.removeIf(Pedido::isCancelado) ou Iterator.remove().",
      "Trocar ArrayList por LinkedList resolve o ConcurrentModificationException sem mudar o laço.",
      "Usar pedidos.clear() dentro do if para remover apenas o item atual.",
    ],
    correctIndex: 1,
    explanation:
      "Os iteradores das coleções padrão de java.util são fail-fast: modificar estruturalmente a coleção diretamente durante um for-each desincroniza o contador de modificações (expectedModCount != modCount) e dispara ConcurrentModificationException. A solução idiomática é Collection.removeIf() ou Iterator.remove().",
  },
  {
    conceptId: "collection-map",
    prTitle: "PR #295: Cache de sessão indexado por objeto mutável de contexto",
    codeSnippet: `public class GerenciadorSessaoCache {
    private final Map<FiltroSessao, String> cache = new HashMap<>();

    public void registrarEAtualizar(FiltroSessao filtro, String token) {
        cache.put(filtro, token);
        filtro.setRegiao("SUDESTE"); // Altera campo usado no hashCode() e equals()
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O HashMap recalcula automaticamente a posição do bucket sempre que um setter da chave é chamado.",
      "Apontar bug grave de perda de entrada no HashMap: mutar um atributo que participa de hashCode()/equals() após o put() altera o hash da chave sem movê-la de bucket, tornando o registro órfão e inacessível em chamadas futuras de get().",
      "O método put() cria um clone profundo (deep copy) automático de qualquer chave em Java.",
      "HashMap não utiliza hashCode(), apenas o endereço físico de memória da chave.",
    ],
    correctIndex: 1,
    explanation:
      "Chaves de HashMap e elementos de HashSet devem ser imutáveis. Quando o estado que compõe o hashCode() de uma chave muda após a inserção, o HashMap procura a chave no novo bucket durante o get(), não a encontra e causa vazamento lógico de memória.",
  },
  {
    conceptId: "collection-set",
    prTitle: "PR #302: Deduplicação de clientes importados de planilha corporativa",
    codeSnippet: `public class ImportadorClientes {
    public Set<ClienteImportado> deduplicar(List<ClienteImportado> brutos) {
        return new HashSet<>(brutos);
    }
}
// Obs.: ClienteImportado possui apenas atributos, construtor e getters (sem equals/hashCode).`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O HashSet deduplicará automaticamente os clientes comparando todos os seus atributos via reflexão.",
      "Solicitar implementação de equals() e hashCode() (ou conversão de ClienteImportado para record): sem eles, HashSet usa a implementação padrão de Object (identidade de memória), mantendo clientes duplicados com mesmo CPF.",
      "Trocar HashSet por ArrayList para garantir unicidade automática sem equals().",
      "Adicionar a interface Serializable na classe ClienteImportado para ativar a deduplicação.",
    ],
    correctIndex: 1,
    explanation:
      "O HashSet depende exclusivamente de hashCode() e equals() para detectar duplicatas. Se a classe não os sobrescreve (ou não é um Java record), cada 'new ClienteImportado(...)' terá um hash de identidade distinto e nenhuma deduplicação lógica ocorrerá.",
  },

  // 6. JDBC & Conexões
  {
    conceptId: "jdbc-select-driver-connection-statement-e-resultset",
    prTitle: "PR #318: Busca de colaboradores por filtro de login no módulo administrativo",
    codeSnippet: `public class UsuarioJdbcRepository {
    public Optional<String> buscarEmailPorUsername(Connection conn, String username) throws SQLException {
        Statement stmt = conn.createStatement();
        String sql = "SELECT email FROM users WHERE username = '" + username + "'";
        ResultSet rs = stmt.executeQuery(sql);
        return rs.next() ? Optional.of(rs.getString("email")) : Optional.empty();
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Aprovar a query, pois concatenar strings em Statement é mais rápido e seguro que PreparedStatement.",
      "Rejeitar imediatamente por vulnerabilidade crítica de SQL Injection e vazamento de cursores: substituir por PreparedStatement com placeholder '?' dentro de um bloco try-with-resources.",
      "Apenas adicionar username.trim() antes da concatenação já elimina 100% do risco de SQL Injection.",
      "Manter Statement e fechar apenas a Connection no final da aplicação.",
    ],
    correctIndex: 1,
    explanation:
      "Concatenar entradas do usuário diretamente na string SQL permite ataques de SQL Injection (ex.: `' OR '1'='1`) e impede o reaproveitamento do plano de execução no banco. Além disso, Statement e ResultSet abertos fora de try-with-resources esgotam os cursores do SGBD.",
  },
  {
    conceptId: "jdbc-transacao-commit-rollback",
    prTitle: "PR #325: Transferência de saldo entre centro de custos com dupla gravação SQL",
    codeSnippet: `public class TransferenciaOrcamentoDao {
    public void transferir(Connection conn, long origemId, long destinoId, BigDecimal valor) throws SQLException {
        conn.setAutoCommit(false);
        debitarCentroCusto(conn, origemId, valor);
        creditarCentroCusto(conn, destinoId, valor); // Pode lançar SQLException
        conn.commit();
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Se creditarCentroCusto() lançar SQLException, o JDBC executa rollback e restaura o autoCommit sozinho.",
      "Exigir bloco try-catch com conn.rollback() no catch e restauração de setAutoCommit(true) no finally: sem rollback explícito, a falha no crédito mantém os locks da transação abertos e deixa a conexão inconsistente ao retornar para o pool.",
      "Habilitar setAutoCommit(true) antes das duas queries para garantir atomicidade entre elas.",
      "Remover conn.commit() para que o banco efetive a transação automaticamente.",
    ],
    correctIndex: 1,
    explanation:
      "Em transações manuais JDBC (autoCommit = false), se a segunda operação falhar e nenhuma cláusula catch invocar conn.rollback(), a transação fica pendurada segurando locks de linha no banco e corrompe o estado da conexão devolvida ao Connection Pool.",
  },
  {
    conceptId: "jdbc-insert-batch-add-e-executebatch",
    prTitle: "PR #331: Importação em lote de 10.000 eventos de telemetria no MySQL",
    codeSnippet: `public class TelemetriaBatchWriter {
    public void salvarEventos(Connection conn, List<Evento> eventos) throws SQLException {
        for (Evento ev : eventos) {
            try (PreparedStatement ps = conn.prepareStatement("INSERT INTO eventos (id, tipo) VALUES (?, ?)")) {
                ps.setString(1, ev.id());
                ps.setString(2, ev.tipo());
                ps.executeUpdate();
            }
        }
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Recriar o PreparedStatement a cada iteração do loop é a forma mais eficiente de usar o driver JDBC.",
      "Refatorar para processamento em lote real: preparar o PreparedStatement uma única vez fora do laço, usar ps.addBatch() em cada item e disparar ps.executeBatch() em janelas controladas, reduzindo 10.000 round-trips de rede.",
      "Usar Statement.executeQuery() dentro do loop para inserções mais rápidas.",
      "Abrir uma nova Connection com DriverManager dentro do for para cada registro.",
    ],
    correctIndex: 1,
    explanation:
      "Preparar a instrução SQL e executar executeUpdate() individualmente dentro de um laço de 10.000 itens gera 10.000 viagens de rede (round-trips) ao banco. O padrão de alta performance exige um único PreparedStatement fora do laço combinado com addBatch() e executeBatch().",
  },

  // 7. Threads & Concorrência
  {
    conceptId: "threads-synchronized",
    prTitle: "PR #340: Contador compartilhado de requisições autenticadas no gateway",
    codeSnippet: `public class MetricasGateway {
    private int totalRequisicoes = 0;

    public void registrarAcesso() {
        totalRequisicoes++;
    }

    public int getTotalRequisicoes() {
        return totalRequisicoes;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "O operador '++' é uma instrução atômica indivisível na JVM e nunca perde incrementos entre threads.",
      "Apontar condição de corrida (Race Condition): 'totalRequisicoes++' realiza leitura, incremento e escrita sem sincronização, perdendo contagens sob concorrência; usar AtomicInteger.incrementAndGet() ou sincronização adequada.",
      "Adicionar a palavra-chave 'volatile' em 'totalRequisicoes' torna o operador '++' atômico.",
      "Mudar o tipo de int para Integer resolve a concorrência automaticamente.",
    ],
    correctIndex: 1,
    explanation:
      "O operador de pós-incremento (++) compila para múltiplas instruções de bytecode (getfield, iconst_1, iadd, putfield). Duas threads lendo o mesmo valor simultaneamente sobrescrevem o resultado uma da outra (lost update). AtomicInteger garante atomicidade lock-free via CAS.",
  },
  {
    conceptId: "threads-start-sleep-e-ciclo-de-vida",
    prTitle: "PR #344: Disparo assíncrono de geração de relatório em background",
    codeSnippet: `public class RelatorioAsyncWorker {
    public void dispararGeracao(Runnable tarefaPesada) {
        Thread worker = new Thread(tarefaPesada, "relatorio-worker");
        worker.run();
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "Chamar worker.run() inicia uma nova thread do sistema operacional em paralelo imediatamente.",
      "Corrigir chamada para worker.start(): invocar run() diretamente executa a tarefa de forma síncrona na própria thread chamadora, bloqueando a requisição HTTP em vez de criar uma nova pilha de execução.",
      "Substituir worker.run() por Thread.sleep(0) para iniciar a thread.",
      "Uma instância de Thread só executa em paralelo se o método run() for chamado duas vezes.",
    ],
    correctIndex: 1,
    explanation:
      "Em Java, chamar Thread.run() apenas executa o método comum na thread atual, sem envolver o escalonador do sistema operacional. Somente Thread.start() aloca uma nova call stack nativa e agenda a execução concorrente.",
  },

  // 8. Strings & I/O
  {
    conceptId: "stringbuffer-e-stringbuilder",
    prTitle: "PR #352: Geração de relatório CSV com 50.000 linhas para exportação financeira",
    codeSnippet: `public class ExportadorCsvService {
    public String gerarCsv(List<Lancamento> lancamentos) {
        String csv = "ID;VALOR;DATA\\n";
        for (Lancamento item : lancamentos) {
            csv = csv + item.id() + ";" + item.valor() + ";" + item.data() + "\\n";
        }
        return csv;
    }
}`,
    question: DEFAULT_PR_QUESTION,
    options: [
      "A concatenação com '+' dentro de laços grandes é O(1) porque a classe String em Java é mutável.",
      "Solicitar substituição por StringBuilder: como String é imutável, concatenar com '+' em um loop de 50.000 iterações aloca dezenas de milhares de objetos intermediários na Heap com complexidade quadrática O(n²), pressionando o Garbage Collector.",
      "Trocar String por Character[] para evitar o uso de memória RAM.",
      "Manter '+' e invocar System.gc() ao final de cada iteração do laço.",
    ],
    correctIndex: 1,
    explanation:
      "Strings em Java são imutáveis. Cada concatenação 'csv = csv + ...' dentro de um laço precisa copiar todo o conteúdo acumulado até aquele momento para um novo array de bytes na Heap, degradando severamente a latência e gerando alta pressão no Garbage Collector. O uso de StringBuilder mantém um único buffer mutável.",
  },
];

// Every lesson has its own challenge: the first ones written in this file, the others in src/data/lessonChallengesExtra.json
// (a question is optional there and falls back to the default one). The explanations of each option of the first ones are
// kept in src/data/lessonChallengeExplanations.json.
const explanationsByConceptId: Record<string, string[]> = authoredExplanations;
const extras: LessonPrReviewChallenge[] = (extraChallenges as Array<Omit<LessonPrReviewChallenge, "question"> & { question?: string }>).map((item) => ({
  ...item,
  question: item.question ?? DEFAULT_PR_QUESTION,
}));

const authoredByConceptId = new Map<string, LessonPrReviewChallenge>(
  [...AUTHORED_PR_CHALLENGES, ...extras].map((item) => [item.conceptId, { ...item, optionExplanations: item.optionExplanations ?? explanationsByConceptId[item.conceptId] }]),
);

function deterministicNumber(seed: string, min: number, max: number): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return min + (Math.abs(hash) % (max - min + 1));
}

function toJavaIdentifier(title: string): string {
  const cleaned = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("");
  return cleaned || "CoreModule";
}

/**
 * Resolve o desafio de Code Review para uma aula específica.
 * Retorna o cenário específico do catálogo autoral quando cadastrado ou gera
 * dinamicamente um cenário técnico autoral baseado na área e no título da aula,
 * sem jamais recorrer ao antigo exercises.json.
 */
export function resolveChallengeForConcept(
  conceptId: string,
  conceptTitle = "Arquitetura Java",
  areaId = "fundamentals",
): LessonPrReviewChallenge {
  const authored = authoredByConceptId.get(conceptId);
  if (authored) {
    return authored;
  }

  const prNum = deterministicNumber(conceptId, 110, 490);
  const classBase = toJavaIdentifier(conceptTitle);

  switch (areaId) {
    case "jdbc":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Refatoração da camada de persistência em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Repository {
    public void atualizarRegistro(Connection conn, String chave, BigDecimal valor) throws SQLException {
        Statement stmt = conn.createStatement();
        stmt.executeUpdate("UPDATE lancamentos SET valor = " + valor + " WHERE chave = '" + chave + "'");
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "Aprovar o código, pois Statement concatena parâmetros com menor latência no driver JDBC.",
          "Solicitar substituição por PreparedStatement parametrizado ('?') dentro de um bloco try-with-resources, eliminando o risco de SQL Injection e garantindo o fechamento determinístico do cursor no SGBD.",
          "Manter Statement e envolver a chamada em um catch vazio para ocultar falhas de constraint.",
          "Instanciar uma nova Connection estática compartilhada entre todas as threads do servidor.",
        ],
        correctIndex: 1,
        explanation:
          "No módulo JDBC, toda interação com o banco deve usar PreparedStatement com bind de parâmetros ('?') para impedir SQL Injection e permitir cache de plano de execução, além de try-with-resources para não vazar cursores e conexões do pool.",
      };

    case "exceptions":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Tratamento de falhas e resiliência em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Service {
    public void processarOperacao(String payload) {
        try {
            validarContrato(payload);
        } catch (Exception e) {
            System.out.println("Erro ignorado");
        }
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "Engolir a exceção com System.out.println é suficiente para auditoria em produção.",
          "Rejeitar o mascaramento da exceção: capturar Exception genérica sem preservar a causa raiz (stack trace) nem lançar uma exceção de domínio específica compromete a observabilidade e deixa a operação em estado inconsistente.",
          "Substituir catch (Exception e) por catch (Throwable t) vazio.",
          "Remover todas as validações para evitar que exceções sejam lançadas.",
        ],
        correctIndex: 1,
        explanation:
          "Boas práticas de arquitetura Java exigem que exceções sejam tratadas especificamente, preservando a causa original (chaining com 'new DomainException(msg, e)') e registrando o contexto estruturado, sem engolir falhas silenciosamente.",
      };

    case "collections":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Estruturação e indexação em memória com ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Catalogo {
    private final ArrayList<String> itens = new ArrayList<>();

    public ArrayList<String> listarAtivos() {
        for (String item : itens) {
            if (item.isBlank()) {
                itens.remove(item);
            }
        }
        return itens;
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "Retornar o tipo concreto ArrayList e remover itens dentro do for-each é thread-safe.",
          "Apontar dois problemas arquiteturais: a remoção direta dentro do for-each lança ConcurrentModificationException (usar removeIf) e a assinatura pública deve expor a interface List<String> com cópia imutável.",
          "Substituir String por Object para evitar checagens de tipo em tempo de compilação.",
          "Trocar o for-each por recursão infinita para limpar a lista.",
        ],
        correctIndex: 1,
        explanation:
          "Em coleções Java, modificar a estrutura diretamente durante um for-each dispara ConcurrentModificationException no iterador fail-fast. Além disso, métodos públicos devem programar voltados para a interface (List) e proteger a coleção interna contra mutações externas.",
      };

    case "oop":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Modelagem de domínio e contrato de ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Domain {
    public String status = "PENDENTE";
    public List<String> historico = new ArrayList<>();

    public void alterarStatus(String novoStatus) {
        status = novoStatus;
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "Manter atributos públicos facilita o acesso direto por qualquer camada da aplicação.",
          "Exigir encapsulamento forte: tornar os atributos private, validar transições de estado nos métodos de negócio e expor o histórico apenas como leitura imutável (List.copyOf), preservando as invariantes da classe.",
          "Tornar todos os atributos static para compartilhar o estado entre todos os clientes.",
          "Remover os métodos da classe e manipular os dados apenas por arrays globais.",
        ],
        correctIndex: 1,
        explanation:
          "O encapsulamento e a proteção de invariantes são pilares de Orientação a Objetos em Java: atributos expostos como public permitem que classes externas alterem o estado sem validação, acoplando todo o sistema aos detalhes internos de implementação.",
      };

    case "threads":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Coordenação concorrente de workers em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Worker implements Runnable {
    private boolean ativo = true;
    private int processados = 0;

    @Override
    public void run() {
        while (ativo) {
            processados++;
        }
    }

    public void parar() {
        this.ativo = false;
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "A flag booleana 'ativo' sem sincronização garante visibilidade imediata entre núcleos de CPU.",
          "Apontar falha de visibilidade de memória (Java Memory Model) e condição de corrida: sem 'volatile' (ou AtomicBoolean), a thread worker pode fazer cache local de 'ativo = true' e nunca parar, além de 'processados++' não ser atômico.",
          "Chamar worker.run() em vez de start() resolve o problema de visibilidade entre threads.",
          "Usar Thread.stop() depreciado para encerrar a JVM abruptamente.",
        ],
        correctIndex: 1,
        explanation:
          "Segundo o Java Memory Model (JMM), variáveis lidas e escritas por múltiplas threads sem 'volatile', 'synchronized' ou classes atômicas (java.util.concurrent.atomic) não têm garantia de visibilidade imediata entre caches de CPU (L1/L2), causando loops infinitos em produção.",
      };

    case "io":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Pipeline de leitura e escrita de arquivos em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Storage {
    public String carregarConteudo(Path caminho) throws IOException {
        BufferedReader reader = Files.newBufferedReader(caminho);
        StringBuilder sb = new StringBuilder();
        String linha;
        while ((linha = reader.readLine()) != null) {
            sb.append(linha).append("\\n");
        }
        reader.close();
        return sb.toString();
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "O fechamento manual ao final do método evita qualquer vazamento de descritor de arquivo.",
          "Solicitar o uso de try-with-resources ao abrir o BufferedReader e definir explicitamente o Charset (StandardCharsets.UTF_8), garantindo o fechamento do stream mesmo em caso de IOException no meio da leitura.",
          "Substituir StringBuilder por concatenação de String com '+' dentro do laço while.",
          "Ignorar IOException com um bloco catch vazio.",
        ],
        correctIndex: 1,
        explanation:
          "Operações de I/O em Java devem sempre utilizar try-with-resources para garantir que descritores de arquivos do sistema operacional sejam liberados caso ocorra uma exceção durante a leitura, além de especificar explicitamente a codificação (UTF-8) para evitar corrupção de caracteres entre ambientes.",
      };

    case "gui":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Responsividade e tratamento de eventos em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Controller {
    public void aoClicarBotaoBuscar(JButton botao, JLabel statusLabel) {
        botao.addActionListener(evento -> {
            String resultado = executarConsultaPesadaNoBanco(); // Leva 5 segundos
            statusLabel.setText(resultado);
        });
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "Executar consultas de 5 segundos diretamente no ActionListener mantém a interface gráfica fluida.",
          "Apontar bloqueio da Event Dispatch Thread (EDT): operações lentas de I/O ou banco dentro do listener congelam toda a janela Swing; o processamento pesado deve rodar em background e atualizar o componente na EDT.",
          "Componentes Swing devem ser atualizados concorrentemente por múltiplas threads sem sincronização.",
          "Trocar JButton por variáveis estáticas elimina a necessidade de listeners.",
        ],
        correctIndex: 1,
        explanation:
          "Em interfaces gráficas Java (Swing), os listeners de eventos executam na Event Dispatch Thread (EDT), que também é responsável por desenhar a tela. Executar bloqueios de rede ou banco na EDT congela a interface inteira; tarefas longas devem ser desacopladas da thread de UI.",
      };

    case "structures":
      return {
        conceptId,
        prTitle: `PR #${prNum}: Controle de fluxo e limites de indexação em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Processor {
    public int somarElementos(int[] valores) {
        int soma = 0;
        for (int i = 0; i <= valores.length; i++) {
            soma += valores[i];
        }
        return soma;
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "A condição 'i <= valores.length' percorre o array sem erros porque arrays Java são indexados a partir de 1.",
          "Corrigir erro clássico de off-by-one: arrays em Java são indexados de 0 até length - 1; a condição 'i <= valores.length' tentará acessar o índice valores[valores.length] e lançará ArrayIndexOutOfBoundsException.",
          "Arrays em Java redimensionam seu tamanho automaticamente quando o índice ultrapassa length.",
          "Substituir 'int soma = 0' por uma referência nula.",
        ],
        correctIndex: 1,
        explanation:
          "Todo array em Java possui índices válidos de 0 a length - 1. Usar '<=' em vez de '<' na condição de parada do laço causa ArrayIndexOutOfBoundsException na última iteração; sempre que o índice não for necessário, prefira o enhanced for-loop (for (int v : valores)).",
      };

    default:
      return {
        conceptId,
        prTitle: `PR #${prNum}: Padronização arquitetural e segurança de tipos em ${conceptTitle}`,
        codeSnippet: `public class ${classBase}Component {
    public boolean validarCodigoOperacao(String codigoRecebido) {
        if (codigoRecebido.trim() == "ATIVO") {
            return true;
        }
        return false;
    }
}`,
        question: DEFAULT_PR_QUESTION,
        options: [
          "O código está pronto para produção, pois '==' é a forma recomendada de comparar Strings e referências em Java.",
          "Solicitar correção em dois pontos: invocar codigoRecebido.trim() sem checar null pode lançar NullPointerException, e comparar Strings com '==' verifica referência de memória (que falha após trim()); usar \"ATIVO\".equals(codigoRecebido != null ? codigoRecebido.trim() : null).",
          "Manter '==' e remover o método trim() para evitar validações.",
          "Converter o retorno booleano para texto livre sem tipagem.",
        ],
        correctIndex: 1,
        explanation:
          "Comparar objetos String com '==' verifica se ambas as variáveis apontam para a mesma instância na memória, e métodos como trim() ou substring() criam novas instâncias na Heap, fazendo '==' retornar false mesmo para textos idênticos. A comparação de valor em Java exige equals(), prevenindo também NullPointerException.",
      };
  }
}
