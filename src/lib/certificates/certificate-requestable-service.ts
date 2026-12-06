import { eligibleKindsFor, type CertificateKind } from '@/domain/certificates/certificate-rules';
import { withTenant } from '@/lib/db/tenant-client';
import { loadFacts } from '@/lib/certificates/certificate-service';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O QUE A PRÓPRIA PESSOA PODE EMITIR AGORA (F184 · ADR-656)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Arquivo próprio porque `certificate-service` tem teto de tamanho (F119). A régua
 *  continua a da emissão: `loadFacts` vem de lá, e nada aqui decide diferente.
 */
export interface RequestableCertificate {
  eventId: string;
  eventTitle: string;
  kind: CertificateKind;
}

/**
 * Os pares evento × tipo que a pessoa conseguiria emitir AGORA.
 *
 * A tela oferecia os 30 eventos da instituição × os sete tipos, e a recusa só vinha
 * depois do clique — o participante escolhia "palestrante" num evento a que nunca
 * foi. Aqui a régua é a MESMA da emissão (`loadFacts` + `evaluateEligibility` via
 * `eligibleKindsFor`), então o que aparece no formulário é o que `issueCertificate`
 * aceita, e o que ela recusaria nem aparece. O que já foi emitido sai da lista: o
 * documento pronto está logo acima, na lista de documentos.
 *
 * Só entram eventos com algum vínculo da pessoa (inscrição, palestra, parecer ou
 * autoria): sem vínculo não há fato que torne um tipo possível, e ler os fatos de
 * evento alheio seria custo sem resposta.
 */
export async function listRequestableCertificates(input: {
  tenantId: string;
  userId: string;
  now?: Date;
}): Promise<RequestableCertificate[]> {
  const now = input.now ?? new Date();

  return withTenant(input.tenantId, async (tx) => {
    const events = await tx.event.findMany({
      where: {
        tenantId: input.tenantId,
        deletedAt: null,
        status: { not: 'DRAFT' },
        OR: [
          { registrations: { some: { userId: input.userId, deletedAt: null, status: { in: ['CONFIRMED', 'ATTENDED'] } } } },
          { activities: { some: { speakers: { some: { userId: input.userId } } } } },
          { submissions: { some: { deletedAt: null, authors: { some: { userId: input.userId } } } } },
          { submissions: { some: { reviews: { some: { reviewerId: input.userId, submittedAt: { not: null } } } } } },
        ],
      },
      orderBy: { startsAt: 'desc' },
      take: 30,
      select: { id: true, title: true },
    });

    if (events.length === 0) return [];

    const issued = await tx.certificate.findMany({
      where: {
        tenantId: input.tenantId,
        userId: input.userId,
        activityId: null,
        eventId: { in: events.map((event) => event.id) },
      },
      select: { eventId: true, kind: true },
    });
    const taken = new Set(issued.map((row) => `${row.eventId}:${row.kind}`));

    const result: RequestableCertificate[] = [];
    for (const event of events) {
      const { facts, policy } = await loadFacts(tx, {
        tenantId: input.tenantId,
        eventId: event.id,
        userId: input.userId,
        now,
      });
      const { kind: _ignored, ...base } = facts;
      for (const kind of eligibleKindsFor(base, policy)) {
        if (!taken.has(`${event.id}:${kind}`)) result.push({ eventId: event.id, eventTitle: event.title, kind });
      }
    }
    return result;
  });
}
