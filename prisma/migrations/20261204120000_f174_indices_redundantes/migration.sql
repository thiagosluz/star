-- FASE 174 — três índices que repetiam a restrição UNIQUE da mesma coluna.
--
-- `@unique` já cria um índice B-tree na coluna; o `@@index([coluna])` ao lado era
-- um segundo índice idêntico, que o banco mantinha a cada escrita e o planejador
-- nunca precisava. Saem só os NÃO únicos: a restrição (a regra) continua.
-- Achados por `npm run db:indexes` (regra em src/domain/platform/index-usage-rules.ts).
DROP INDEX IF EXISTS "user_email_idx";
DROP INDEX IF EXISTS "registrations_badgeToken_idx";
DROP INDEX IF EXISTS "certificates_validationCode_idx";
