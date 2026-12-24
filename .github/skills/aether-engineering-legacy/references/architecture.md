# Arquitetura pragmática

Comece pelos requisitos funcionais e atributos de qualidade mensuráveis (latência, disponibilidade, consistência, custo, privacidade), não pela escolha de framework. Declare as hipóteses que não são conhecidas.

## Decisões típicas

- Monólito modular: escolha inicial frequente quando equipe pequena e domínio em evolução; módulos com limites claros evitam complexidade distribuída.
- Microsserviços: justifique por isolamento operacional, autonomia de equipes, escala ou fronteiras de domínio; considere redes, observabilidade, contratos, falhas parciais, custo e consistência.
- Sincronia vs eventos: sincronia para resposta imediata necessária; eventos para desacoplamento temporal. Defina versionamento, entrega duplicada, ordenação, retentativas e consumidores idempotentes.
- SQL vs NoSQL: decida por consultas reais, relações, transações, invariantes e padrões de acesso, não tendência.
- Cache: especifique chave, validade, invalidação, concorrência e comportamento sem cache. Nunca use cache como substituto de autorização.
- Se houver múltiplas fronteiras de confiança, documente identidades, escopo, dados e quem autoriza cada ação.

## Saída esperada

Contexto; interfaces; fluxo de dados; armazenamento e invariantes; principais falhas; segurança; testes; migração e rollback; alternativas rejeitadas. Use diagrama simples quando ajudar. Registre decisões significativas no template ADR. Projete o caminho evolutivo, sem construir componentes hipotéticos antecipadamente.
