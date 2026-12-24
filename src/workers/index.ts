/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Entrypoint do worker de background
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  FILA DE CERTIFICADOS (FASE 6)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O worker processa a fila `certificates`: renderiza o PDF/SVG, envia ao storage
 *  e marca o certificado como emitido. É o trabalho que NÃO pode rodar no ciclo de
 *  uma requisição HTTP (ver `src/lib/certificates/queue.ts`).
 *
 *  O que ele também faz, desde a FASE 2:
 *    • valida que o processo consegue falar com Redis e PostgreSQL;
 *    • expõe um ciclo de vida com shutdown gracioso (SIGTERM/SIGINT);
 *    • mantém o container vivo e saudável, para que o `depends_on` do compose
 *      tenha significado em vez de reiniciar em loop.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  FILA DE E-MAILS E VARREDURA DE PRAZOS (FASE 15)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Dois jobs moram na fila `emails`: `deliver` (entrega uma mensagem do outbox) e
 *  `review-deadlines` (job REPETÍVEL, de 6 em 6 horas, que avisa quem tem parecer
 *  perto do prazo ou vencido). O agendamento é registrado pelo próprio worker no
 *  start — `upsertJobScheduler` com id fixo, então subir dez vezes não cria dez
 *  varreduras.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  CONTEXTO DE TENANT NO WORKER
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O job carrega `tenantId` no payload e cada operação abre a própria transação com
 *  `withTenant`. Não existe "worker global" lendo dados de todos os tenants: o
 *  paralelismo do BullMQ não pode virar brecha de isolamento. A varredura de prazos
 *  respeita a mesma regra — ela percorre instituição por instituição (ver
 *  `reminder-service.ts`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import 'dotenv/config';
import { Redis } from 'ioredis';
import { Worker, type Job } from 'bullmq';

import { reportLoggedErrors } from '@/lib/observability/error-sink';
import { flushErrorReports } from '@/lib/observability/error-tracking';
import { logger } from '@/lib/observability/logger';
import { incCounter } from '@/lib/observability/metrics';
import { enforceBootSecurity } from '@/lib/platform/boot-security';

/**
 * Import de TIPO: apagado na compilação, portanto não arrasta o módulo da fila
 * (nem o `bullmq`) para dentro do bundle do worker antes de ser necessário.
 */
import type { CertificateJobData } from '@/lib/certificates/queue';
import type { EmailJobData } from '@/lib/communication/email-queue';

// Antes de qualquer conexão: processo inseguro não abre fila nem banco (ADR-585).
enforceBootSecurity('worker');
reportLoggedErrors('worker');

/**
 * Exceção fora de um job deixa o processo em estado desconhecido: relata, e sai com erro
 * para o Docker subir outro. Continuar seria atender a fila com memória suspeita.
 */
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (error: unknown) => {
    logger.error('worker: exceção não tratada', { event, error });
    void flushErrorReports().finally(() => process.exit(1));
  });
}

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 4);
const rawRateMax = Number(process.env.EMAIL_WORKER_RATE_MAX ?? 8);
const emailRateMax = Number.isFinite(rawRateMax) && rawRateMax > 0 ? Math.floor(rawRateMax) : 8;
const rawRateDuration = Number(process.env.EMAIL_WORKER_RATE_DURATION_MS ?? 1_000);
const emailRateDurationMs =
  Number.isFinite(rawRateDuration) && rawRateDuration > 0 ? Math.floor(rawRateDuration) : 1_000;

logger.info('worker: inicializando', {
  concurrency,
  emailRateMax,
  emailRateDurationMs,
  pid: process.pid,
});

const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null, // exigido pelo BullMQ
  lazyConnect: true,
});

// Sem listener de erro, queda momentânea do Redis emite EventEmitter uncaught e derruba o processo antes do retry.
redis.on('error', (error) => {
  logger.warn('worker: erro transitório no cliente Redis de heartbeat', {
    error: error instanceof Error ? error.message : String(error),
  });
});

let shuttingDown = false;

async function start(): Promise<void> {
  // ── Verificação de dependências ────────────────────────────────────────────
  try {
    await redis.connect();
    const pong = await redis.ping();
    logger.info('worker: Redis respondeu', { pong });
  } catch (error) {
    // Falhar rápido e com mensagem clara é melhor que subir "saudável" e
    // descobrir o problema só quando o primeiro job for enfileirado.
    logger.error('worker: Redis inacessível no start', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }

  const { disconnectDb } = await import('@/lib/db/tenant-client');
  const { adminPrisma } = await import('@/lib/db/admin-client');
  const { generateCertificate } = await import('@/lib/certificates/certificate-service');
  const { CERTIFICATE_QUEUE_NAME, redisConnection } = await import('@/lib/certificates/queue');

  // O banco é validado aqui também: um worker sem banco não tem utilidade.
  try {
    await adminPrisma.$queryRaw`SELECT 1`;
    logger.info('worker: PostgreSQL respondeu');
  } catch (error) {
    logger.error('worker: PostgreSQL inacessível no start', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }

  const { isSigningConfigured } = await import('@/lib/certificates/signer');
  if (!isSigningConfigured()) {
    /**
     * Sem segredo de assinatura, todo certificado sairia com assinatura vazia —
     * e um documento sem assinatura é indistinguível de um documento falso. O
     * worker avisa ALTO e continua vivo (a fila pode estar vazia), mas cada job
     * vai falhar com o motivo correto.
     */
    logger.warn('worker: CERTIFICATE_HMAC_SECRET ausente ou curto', {
      consequence: 'toda emissão de certificado vai falhar',
    });
  }

  // ── Fila de certificados ───────────────────────────────────────────────────
  const worker = new Worker<CertificateJobData>(
    CERTIFICATE_QUEUE_NAME,
    async (job: Job<CertificateJobData>) => {
      const { tenantId, certificateId } = job.data;

      if (!tenantId || !certificateId) {
        throw new Error('Job inválido: tenantId e certificateId são obrigatórios.');
      }

      logger.info('worker: gerando certificado', {
        certificateId,
        tenantId,
        attempt: job.attemptsMade + 1,
      });

      const result = await generateCertificate({ tenantId, certificateId });

      if (!result.ok) {
        // Lançar faz o BullMQ aplicar o backoff e contabilizar a falha — o motivo
        // fica gravado no próprio job e no certificado (`failureReason`).
        throw new Error(`[${result.code}] ${result.message}`);
      }

      logger.info('worker: certificado emitido', { certificateId, sizeBytes: result.sizeBytes });

      return { storageKey: result.storageKey, contentHash: result.contentHash };
    },
    {
      connection: redisConnection(),
      concurrency,
    },
  );

  worker.on('failed', (job, error) => {
    const maxAttempts = job?.opts.attempts ?? 1;
    const deadLetter = Boolean(job && job.attemptsMade >= maxAttempts);
    if (deadLetter) {
      incCounter('certificate_jobs_dead_letter_total');
    }

    logger.error('worker: job de certificado falhou', {
      jobId: job?.id ?? null,
      certificateId: job?.data?.certificateId ?? null,
      tenantId: job?.data?.tenantId ?? undefined,
      attempt: job?.attemptsMade ?? 1,
      maxAttempts,
      deadLetter,
      error: error.message,
    });
  });

  worker.on('completed', (job) => {
    logger.info('worker: job de certificado concluído', {
      jobId: job.id ?? null,
      certificateId: job.data?.certificateId ?? null,
      tenantId: job.data?.tenantId ?? undefined,
      durationMs: job.finishedOn && job.processedOn ? job.finishedOn - job.processedOn : null,
    });
  });

  logger.info('worker: fila de certificados registrada', { queue: CERTIFICATE_QUEUE_NAME });

  // ── Fila de e-mails (FASE 15) ──────────────────────────────────────────────
  const {
    ATTENDANCE_SWEEP_JOB,
    AUDIT_PARTITIONS_JOB,
    CONFIRMATION_SWEEP_JOB,
    DEMAND_DUE_JOB,
    EMAIL_QUEUE_NAME,
    EMAIL_RETENTION_JOB,
    EVENT_STATUS_JOB,
    PUSH_NOTIFICATIONS_JOB,
    FILE_SCAN_JOB,
    REVIEW_DEADLINES_JOB,
    scheduleAutomationJobs,
  } =
    await import('@/lib/communication/email-queue');
  const { deliverEmail } = await import('@/lib/communication/email-service');
  const { runReviewDeadlineScan } = await import('@/lib/communication/reminder-service');
  const { runTrackedJob } = await import('@/lib/platform/job-runs');
  const { JOB_CATALOG } = await import('@/domain/platform/job-catalog');
  /** O tipo entra por import de tipo: `type` não vale na desestruturação de um `import()` dinâmico. */
  type JobKey = import('@/domain/platform/job-catalog').JobKey;

  const emailWorker = new Worker<EmailJobData>(
    EMAIL_QUEUE_NAME,
    async (job: Job<EmailJobData>) => {
      /**
       * ═══════════════════════════════════════════════════════════════════════════
       *  ROTINAS AUTOMÁTICAS (FASE 36) — TODAS PASSAM POR `runTrackedJob`
       *
       *  ───────────────────────────────────────────────────────────────────────────
       *  O QUE MUDOU NESTA FASE
       *  ───────────────────────────────────────────────────────────────────────────
       *  Cada rotina existia com o próprio `if` e o próprio `console.log`. Agora
       *  todas abrem e fecham um registro em `job_runs`, o que dá três coisas de uma
       *  vez: **histórico** (a governança mostra quando rodou, quantos itens tratou e
       *  por que falhou), **exclusão mútua** (uma execução por rotina, decidida pelo
       *  índice único parcial) e **falha contida** (uma varredura que explode vira
       *  `FAILED` no registro, em vez de derrubar o worker ou as outras rotinas).
       *
       *  O `trigger` vem do dado do job: `MANUAL` quando alguém clicou em "executar
       *  agora" no painel, `SCHEDULE` quando foi o relógio.
       * ═══════════════════════════════════════════════════════════════════════════
       */
      const trigger = job.data?.trigger === 'MANUAL' ? ('MANUAL' as const) : ('SCHEDULE' as const);

      const runTracked = async (key: JobKey, run: () => Promise<number>) => {
        const outcome = await runTrackedJob(key, run, {
          trigger,
          actorId: job.data?.actorId ?? null,
        });

        if (outcome.status === 'SKIPPED') {
          logger.info('worker: rotina pulada por execução simultânea', { key });
        } else if (outcome.status === 'FAILED') {
          logger.error('worker: rotina falhou', { key, error: outcome.error });
        } else {
          logger.info('worker: rotina concluída', {
            key,
            items: outcome.items,
            label: JOB_CATALOG[key].itemsLabel,
          });
        }

        return outcome;
      };

      /**
       * Fechamento automático das presenças abertas (FASE 31): quem esqueceu de
       * registrar a saída recebe a saída no FIM DA ATIVIDADE — o número não depende
       * de quando esta varredura rodou, o que importa para quem audita e para quem
       * reemite certificado.
       */
      if (job.name === ATTENDANCE_SWEEP_JOB) {
        const { runAttendanceSweep } = await import('@/lib/events/attendance-sweep');

        return runTracked('attendance-sweep', async () => {
          const sweep = await runAttendanceSweep();

          logger.info('worker: varredura de presenças executada', {
            closed: sweep.closed,
            tenants: sweep.tenants,
            minutes: sweep.minutes,
            pending: sweep.pending,
          });

          return sweep.closed;
        });
      }

      /**
       * Confirmação de vaga (FASE 34): a MESMA passada avisa quem está perto do
       * prazo e libera a vaga de quem já venceu. A ordem importa — o lembrete só olha
       * prazo futuro, a liberação só olha prazo vencido, e nenhuma inscrição recebe
       * os dois.
       */
      if (job.name === CONFIRMATION_SWEEP_JOB) {
        const { runConfirmationReminderScan, runConfirmationExpirySweep } = await import(
          '@/lib/events/confirmation-service'
        );

        return runTracked('registration-confirmation-sweep', async () => {
          const reminders = await runConfirmationReminderScan();
          const expiry = await runConfirmationExpirySweep();

          logger.info('worker: confirmação de vaga executada', {
            reminded: reminders.reminded,
            released: expiry.released,
            promoted: expiry.promoted,
          });

          return expiry.released + expiry.promoted;
        });
      }

      /**
       * Prazos das demandas internas do evento (FASE 38): avisa quem é responsável
       * pela demanda que vence amanhã e por aquelas já vencidas — uma vez por dia e
       * por pessoa, porque a `dedupeKey` do aviso carrega o dia LOCAL do evento.
       */
      if (job.name === DEMAND_DUE_JOB) {
        const { runDemandDueSweep } = await import('@/lib/events/demand-service');

        return runTracked('demand-due', async () => {
          const sweep = await runDemandDueSweep();

          logger.info('worker: varredura de demandas executada', {
            dueSoon: sweep.dueSoon,
            overdue: sweep.overdue,
            failures: sweep.failures,
            tenants: sweep.tenants,
          });

          return sweep.dueSoon + sweep.overdue;
        });
      }

      if (job.name === REVIEW_DEADLINES_JOB) {
        return runTracked('review-deadlines', async () => {
          const scan = await runReviewDeadlineScan();

          logger.info('worker: varredura de prazos de parecer executada', {
            dueSoon: scan.dueSoon,
            overdue: scan.overdue,
            deduplicated: scan.deduplicated,
          });

          return scan.dueSoon + scan.overdue;
        });
      }

      /**
       * ─── Inspeção dos arquivos enviados (FASE 36) ─────────────────────────────
       *  Roda o que nasceu `PENDING`: o arquivo fica invisível ao comitê até o
       *  veredito (o portão está em `canServeFile`). Inspeção indisponível NÃO é
       *  veredito — o arquivo continua pendente e a próxima passada tenta de novo.
       */
      if (job.name === FILE_SCAN_JOB) {
        const { runFileScanSafely } = await import('@/lib/review/file-scan-service');

        return runTracked('file-scan', async () => {
          const scan = await runFileScanSafely();

          logger.info('worker: inspeção de arquivos executada', {
            scanned: scan.scanned,
            clean: scan.clean,
            infected: scan.infected,
            failed: scan.failed,
          });

          return scan.scanned;
        });
      }

      /**
       * ─── Partições da auditoria (FASE 36) ─────────────────────────────────────
       *  A FASE 13 deixou isto para o cron do host. Trazer para cá tira a dependência
       *  de alguém configurar agendador na máquina — e o mês virando sem partição é o
       *  tipo de falha que só aparece quando alguém tenta auditar.
       */
      if (job.name === AUDIT_PARTITIONS_JOB) {
        const { ensureAuditPartitions } = await import('@/lib/platform/partition-service');

        return runTracked('audit-partitions', async () => {
          const outcome = await ensureAuditPartitions();

          if (!outcome.ok) throw new Error(outcome.message);

          logger.info('worker: partições de auditoria verificadas', {
            created: outcome.result.created.length,
            rescued: outcome.result.rescued,
          });

          return outcome.result.created.length;
        });
      }

      /** Prazo dos e-mails guardados (FASE 204). Prazo inválido é falha visível, não padrão. */
      if (job.name === EMAIL_RETENTION_JOB) {
        const { readEmailRetentionDays } = await import('@/domain/communication/email-retention-rules');
        const { purgeExpiredEmails } = await import('@/lib/platform/email-retention-service');

        return runTracked('email-retention', async () => {
          const policy = readEmailRetentionDays(process.env.EMAIL_RETENTION_DAYS);
          if (!policy.ok) throw new Error(policy.message);

          const purged = await purgeExpiredEmails({ days: policy.days });
          logger.info('worker: conteúdo de e-mails antigos apagado', { purged, days: policy.days });
          return purged;
        });
      }

      /**
       * Situação dos eventos (FASE 181): grava a situação que o relógio já sabe, só
       * para a frente. Falha de UMA instituição não derruba as outras — a passada
       * conta e segue; o registro em `job_runs` sai com o total atualizado.
       */
      if (job.name === EVENT_STATUS_JOB) {
        const { runEventStatusSweep } = await import('@/lib/events/event-status-sweep');

        return runTracked('event-status', async () => {
          const sweep = await runEventStatusSweep();

          logger.info('worker: situação dos eventos atualizada', {
            changed: sweep.changed,
            tenants: sweep.tenants,
            failures: sweep.failures,
          });

          return sweep.changed;
        });
      }

      /**
       * Avisos no celular e no navegador: lê o sino de quem tem aparelho registrado e avisa o que
       * é novo. Sem nenhum dos dois configurado não há o que registrar em `job_runs`: a tela
       * diz "Nunca rodou", que é a verdade.
       */
      if (job.name === PUSH_NOTIFICATIONS_JOB) {
        const { isAnyPushConfigured, runPushSweep } = await import('@/lib/platform/push/push-sweep');
        if (!isAnyPushConfigured()) return { status: 'DISABLED' };

        return runTracked('push-notifications', async () => {
          const sweep = await runPushSweep();

          if (sweep.sent + sweep.removed + sweep.failures > 0) {
            logger.info('worker: notificações enviadas', { ...sweep });
          }

          return sweep.sent;
        });
      }

      const { emailMessageId, tenantId } = job.data;

      if (!emailMessageId) {
        throw new Error('Job inválido: emailMessageId é obrigatório.');
      }

      logger.info('worker: entregando e-mail', {
        emailMessageId,
        tenantId: tenantId ?? undefined,
        attempt: job.attemptsMade + 1,
      });

      const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      const result = await deliverEmail({ emailMessageId, tenantId, finalAttempt });

      if (!result.ok) {
        /**
         * Falha TRANSITÓRIA volta para a fila (o BullMQ aplica o backoff); falha
         * definitiva (chave inválida, remetente não verificado) fica registrada no
         * outbox com o motivo e NÃO é retentada — insistir só gasta cota.
         */
        if (result.retryable) {
          throw new Error(`[RETRYABLE] ${result.message}`);
        }

        logger.warn('worker: e-mail não entregue', {
          emailMessageId,
          tenantId: tenantId ?? undefined,
          message: result.message,
        });

        return { status: 'FAILED', reason: result.message };
      }

      return { status: result.status, driver: result.driver };
    },
    {
      connection: redisConnection(),
      concurrency,
      // Limita taxa para respeitar cotas por segundo de provedores SMTP/Resend em picos de campanha.
      limiter: { max: emailRateMax, duration: emailRateDurationMs },
    },
  );

  emailWorker.on('failed', (job, error) => {
    const maxAttempts = job?.opts.attempts ?? 1;
    const deadLetter = Boolean(job && job.attemptsMade >= maxAttempts);
    if (deadLetter) {
      incCounter('email_jobs_dead_letter_total');
    }

    logger.error('worker: entrega de e-mail falhou', {
      jobId: job?.id ?? null,
      emailMessageId: job?.data?.emailMessageId ?? null,
      tenantId: job?.data?.tenantId ?? undefined,
      attempt: job?.attemptsMade ?? 1,
      maxAttempts,
      deadLetter,
      error: error.message,
    });
  });

  emailWorker.on('completed', (job) => {
    logger.info('worker: job de e-mail concluído', {
      jobId: job.id ?? null,
      name: job.name,
      emailMessageId: job.data?.emailMessageId ?? null,
      tenantId: job.data?.tenantId ?? undefined,
      durationMs: job.finishedOn && job.processedOn ? job.finishedOn - job.processedOn : null,
    });
  });

  // O agendador é registrado aqui, com id fixo: reiniciar o worker reagenda em vez
  // de acumular varreduras.
  /**
   * As rotinas são agendadas a partir do CATÁLOGO (`SCHEDULED_JOBS`): acrescentar
   * uma rotina é acrescentar uma linha lá, e o log desta linha diz o que ficou de
   * fora — antes eram três booleanos escritos à mão, e a quarta rotina não apareceria
   * em lugar nenhum.
   */
  const { scheduled, failed } = await scheduleAutomationJobs();

  logger.info('worker: fila de e-mails e rotinas registradas', {
    queue: EMAIL_QUEUE_NAME,
    scheduledCount: scheduled.length,
    scheduled,
    failed,
  });

  // ── Shutdown gracioso ──────────────────────────────────────────────────────
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info('worker: sinal de encerramento recebido', { signal });

    try {
      // `close()` espera o job em andamento terminar: matar no meio deixaria um
      // certificado em GENERATING para sempre (e um e-mail pela metade).
      await worker.close();
      await emailWorker.close();
      await redis.quit();
      await disconnectDb();
      await adminPrisma.$disconnect();
    } catch {
      // Nada a fazer no encerramento.
    }

    logger.info('worker: encerrado');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  setInterval(() => {
    // Heartbeat: confirma que Redis segue acessível. Um worker que perdeu o
    // broker precisa se reiniciar, não ficar "vivo" sem consumir nada.
    void redis.ping().catch(() => {
      logger.error('worker: Redis inacessível no heartbeat; reiniciando');
      process.exit(1);
    });
  }, 30_000);
}

start().catch((error) => {
  logger.error('worker: falha ao iniciar', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
