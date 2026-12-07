-- FASE 187 (ADR-669): cidade conferida pela lista do IBGE.
--
-- O nome em `city` passa a ser o OFICIAL do município, e o código é o que o filtro da
-- vitrine compara. Nulo = sem cidade (ou, no evento, cidade fora do Brasil). Os dados
-- antigos NÃO são reescritos aqui: a correção é a rotina `npm run locations:normalize`,
-- que relata o que não reconhece em vez de adivinhar.
ALTER TABLE "tenants" ADD COLUMN "cityIbgeCode" INTEGER;
ALTER TABLE "events" ADD COLUMN "cityIbgeCode" INTEGER;
