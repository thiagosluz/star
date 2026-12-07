import type { TxClient } from '@/lib/db/tenant-client';
import type { CertificateWork } from '@/domain/certificates/certificate-rules';
import { cpfFromFormResponses } from '@/domain/events/registration-form-rules';

// ─── O contexto do documento: quem, onde, quando e o quê ────────────────────
// Separado do `certificate-service` na F188 para ele continuar sob o teto da F119
// (ADR-479): a leitura do contexto cresceu com os trabalhos do certificado de autoria.

export interface CertificateContext {
  userName: string;
  tenantName: string;
  eventTitle: string;
  eventStartsAt: Date | null;
  eventEndsAt: Date | null;
  activityTitle: string | null;
  timeZone: string;
  /**
   * CPF em DÍGITOS, lido do formulário de inscrição no evento (dívida E54) — `null`
   * quando a pessoa não informou ou o número não confere.
   */
  cpf: string | null;
  /** Título do trabalho que a pessoa enviou neste evento — `null` para quem não submeteu. */
  presentationTitle: string | null;
  /** Os trabalhos ACEITOS de que a pessoa é autora, com os coautores (F188). */
  works: CertificateWork[];
}

export async function loadCertificateContext(
  tx: TxClient,
  input: { tenantId: string; eventId: string; userId: string; activityId: string | null; withWorks?: boolean },
): Promise<CertificateContext | null> {
  const [user, tenant, event, activity, registration, submission, accepted] = await Promise.all([
    tx.user.findUnique({ where: { id: input.userId }, select: { name: true } }),
    tx.tenant.findUnique({ where: { id: input.tenantId }, select: { name: true, timezone: true } }),
    tx.event.findFirst({
      where: { id: input.eventId, deletedAt: null },
      select: { title: true, startsAt: true, endsAt: true, timezone: true },
    }),
    input.activityId
      ? tx.activity.findFirst({ where: { id: input.activityId }, select: { title: true } })
      : Promise.resolve(null),
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O CPF VEM DA INSCRIÇÃO NO EVENTO (dívida E54)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A inscrição do EVENTO é a de `activityId: null` — é nela que o formulário é
     *  preenchido (as inscrições em atividade herdam a pessoa, não o formulário). A
     *  leitura é a mais recente: quem se inscreveu, cancelou e voltou tem duas linhas.
     */
    tx.registration.findFirst({
      where: {
        tenantId: input.tenantId,
        eventId: input.eventId,
        userId: input.userId,
        activityId: null,
      },
      orderBy: { createdAt: 'desc' },
      select: { formResponses: true },
    }),
    /**
     * O TÍTULO DA APRESENTAÇÃO é o do trabalho que a pessoa enviou neste evento.
     *
     * Rascunho, retirada e cancelamento ficam FORA: não são apresentação — quem
     * escreveu e desistiu antes de enviar não tem título para constar em documento.
     */
    tx.submission.findFirst({
      where: {
        tenantId: input.tenantId,
        eventId: input.eventId,
        submittedById: input.userId,
        deletedAt: null,
        status: { notIn: ['DRAFT', 'WITHDRAWN', 'CANCELED'] },
      },
      orderBy: { createdAt: 'desc' },
      select: { title: true },
    }),
    input.withWorks ? loadCertificateWorks(tx, input) : Promise.resolve([]),
  ]);

  if (!user || !tenant || !event) return null;

  return {
    userName: user.name,
    tenantName: tenant.name,
    eventTitle: event.title,
    eventStartsAt: event.startsAt,
    eventEndsAt: event.endsAt,
    activityTitle: activity?.title ?? null,
    // F188: as datas do documento são as do EVENTO, no fuso dele (ADR-638), não no da instituição.
    timeZone: event.timezone ?? tenant.timezone ?? 'UTC',
    cpf: cpfFromFormResponses(registration?.formResponses ?? null),
    presentationTitle: submission?.title ?? null,
    works: accepted,
  };
}

// ─── Os trabalhos do certificado de AUTORIA (F188, ADR-679) ─────────────────
// O certificado de autoria diz QUAL trabalho e com QUEM. A régua é a mesma da
// elegibilidade (`loadFacts`): trabalho ACEITO em que a pessoa consta entre os autores.
async function loadCertificateWorks(
  tx: TxClient,
  input: { tenantId: string; eventId: string; userId: string },
): Promise<CertificateWork[]> {
  const accepted = await tx.submission.findMany({
    where: {
      tenantId: input.tenantId,
      eventId: input.eventId,
      status: 'ACCEPTED',
      deletedAt: null,
      authors: { some: { userId: input.userId } },
    },
    orderBy: { createdAt: 'asc' },
    select: {
      title: true,
      authors: {
        orderBy: { authorOrder: 'asc' },
        select: { userId: true, guestName: true, user: { select: { name: true } } },
      },
    },
  });
  return accepted.map((work) => ({
    title: work.title,
    // Quem recebe o certificado não é coautor de si mesmo; convidado sem conta entra pelo nome.
    coauthors: work.authors
      .filter((author) => author.userId !== input.userId)
      .map((author) => author.user?.name ?? author.guestName ?? '')
      .filter((name) => name.trim().length > 0),
  }));
}
