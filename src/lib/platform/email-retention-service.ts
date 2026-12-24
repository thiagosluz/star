/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PRAZO DOS E-MAILS GUARDADOS (FASE 204 · ADR-742)
 *
 *  Usa a conexão de plataforma porque a passada atravessa as instituições e alcança as
 *  mensagens sem instituição (verificação e redefinição de senha). `UPDATE`, nunca
 *  `DELETE`: a linha guarda a chave que impede o mesmo e-mail de sair duas vezes.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { emailRetentionCutoff } from '@/domain/communication/email-retention-rules';
import { Prisma } from '@/generated/prisma/client';
import { adminPrisma } from '@/lib/db/admin-client';

const BATCH_SIZE = 1_000;
/** Teto por passada: o primeiro dia com anos de acúmulo se resolve em algumas noites. */
const MAX_BATCHES = 50;

/** O endereço e o motivo da falha saem junto: o provedor costuma citar o endereço no erro. */
const CLEARED = Prisma.sql`
  -- O que ainda esperava na fila não tem mais o que entregar.
  status = CASE WHEN status = 'QUEUED' THEN 'SKIPPED'::"EmailStatus" ELSE status END,
  html = '', text = '', payload = '{}'::jsonb, error = NULL,
  "to" = regexp_replace("to", '^(.?).*@', '\\1***@'),
  "contentPurgedAt" = now(), "updatedAt" = now()`;

export interface EmailRetentionScope {
  now?: Date;
  days: number;
  /** Restringe a uma instituição (uso dos testes). */
  tenantId?: string;
}

const expired = (input: EmailRetentionScope) => Prisma.sql`
  "contentPurgedAt" IS NULL
  AND "createdAt" < ${emailRetentionCutoff(input.now ?? new Date(), input.days)}
  ${input.tenantId ? Prisma.sql`AND "tenantId" = ${input.tenantId}::uuid` : Prisma.empty}`;

export async function countExpiredEmails(input: EmailRetentionScope): Promise<number> {
  const [row] = await adminPrisma.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS total FROM email_messages WHERE ${expired(input)}`;
  return row?.total ?? 0;
}

export async function purgeExpiredEmails(input: EmailRetentionScope): Promise<number> {
  let purged = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const count = await adminPrisma.$executeRaw`
      UPDATE email_messages SET ${CLEARED}
       WHERE id IN (
         SELECT id FROM email_messages WHERE ${expired(input)}
          ORDER BY "createdAt" LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED
       )`;
    purged += count;
    if (count < BATCH_SIZE) break;
  }
  return purged;
}

/**
 * Conta encerrada não espera o prazo: a tela promete que os dados pessoais saíram, e o
 * corpo do e-mail tem nome, evento e endereço.
 */
export async function purgeEmailsOfClosedAccount(input: { userId: string; email: string }): Promise<number> {
  return adminPrisma.$executeRaw`
    UPDATE email_messages SET ${CLEARED}
     WHERE "contentPurgedAt" IS NULL
       AND ("toUserId" = ${input.userId}::uuid OR "to" = ${input.email.trim().toLowerCase()})`;
}
