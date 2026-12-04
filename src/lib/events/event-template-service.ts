/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAR UM TEMPLATE AO EVENTO RECÉM-CRIADO (FASE 176)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  CADA PEÇA PASSA PELO SERVIÇO QUE A CRIARIA À MÃO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A página nasce por `ensureHomePage` + `seedRecommendedBlocks` (com a versão no
 *  histórico e a auditoria deles), e o modelo de certificado por
 *  `saveCertificateTemplate` (com a conferência de posse do evento e a validação do
 *  desenho). Escrever as linhas aqui seria uma segunda porta de criação — e a
 *  segunda porta é a que esquece a versão inicial da página ou a validação do
 *  layout.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O EVENTO JÁ EXISTE QUANDO O TEMPLATE RODA — E CONTINUA EXISTINDO SE ELE FALHAR
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Página e certificado são conveniência: a falha de uma peça vira aviso na
 *  resposta ("faça pelo painel do evento"), nunca desfaz o evento. É a régua da
 *  invariante 8 aplicada à montagem: o acessório não derruba o principal.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { saveCertificateTemplate } from '@/lib/certificates/certificate-template-service';
import { ensureHomePage, seedRecommendedBlocks } from '@/lib/admin/landing-service';
import { withTenant } from '@/lib/db/tenant-client';
import { logger } from '@/lib/observability/logger';
import {
  findEventTemplate,
  planEventTemplate,
  templateCertificateName,
  type EventTemplateId,
  type EventTemplateOutcome,
} from '@/domain/events/event-templates';

export async function applyEventTemplate(input: {
  tenantId: string;
  actorId: string;
  eventId: string;
  templateId: EventTemplateId;
  canManagePage: boolean;
  canManageCertificates: boolean;
}): Promise<{ ok: true; outcome: EventTemplateOutcome } | { ok: false; code: 'NOT_FOUND'; message: string }> {
  const template = findEventTemplate(input.templateId);
  if (!template) return { ok: false, code: 'NOT_FOUND', message: 'Template desconhecido.' };

  const state = await withTenant(input.tenantId, async (tx) => {
    const [event, page, certificateTemplates] = await Promise.all([
      tx.event.findFirst({
        where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
        select: { title: true },
      }),
      tx.eventPage.findFirst({
        where: { eventId: input.eventId, tenantId: input.tenantId, deletedAt: null },
        orderBy: [{ isHome: 'desc' }, { displayOrder: 'asc' }],
        select: { _count: { select: { blocks: true } } },
      }),
      tx.certificateTemplate.count({ where: { tenantId: input.tenantId, eventId: input.eventId } }),
    ]);

    return { event, pageBlockCount: page?._count.blocks ?? 0, certificateTemplates };
  });

  if (!state.event) return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };

  const plan = planEventTemplate({
    pageBlockCount: state.pageBlockCount,
    eventCertificateTemplateExists: state.certificateTemplates > 0,
    canManagePage: input.canManagePage,
    canManageCertificates: input.canManageCertificates,
  });

  const failed: ('page' | 'certificate')[] = [];
  let pageBlocks = 0;
  let certificateCreated = false;

  if (plan.page === 'CREATE') {
    const page = await ensureHomePage({ tenantId: input.tenantId, eventId: input.eventId, actorId: input.actorId });
    const seeded = page.ok
      ? await seedRecommendedBlocks({
          tenantId: input.tenantId,
          eventId: input.eventId,
          actorId: input.actorId,
          types: template.pageBlocks,
        })
      : page;

    if (seeded.ok) {
      pageBlocks = seeded.created;
    } else {
      failed.push('page');
      logger.warn(`[template] página não montada (${template.id}): ${seeded.message}`);
    }
  }

  if (plan.certificate === 'CREATE') {
    const saved = await saveCertificateTemplate({
      tenantId: input.tenantId,
      actorId: input.actorId,
      name: templateCertificateName(template, state.event.title),
      eventId: input.eventId,
      kind: null,
      presetId: template.certificatePresetId,
    });

    if (saved.ok) {
      certificateCreated = true;
    } else {
      failed.push('certificate');
      logger.warn(`[template] modelo de certificado não criado (${template.id}): ${saved.message}`);
    }
  }

  return { ok: true, outcome: { template: template.id, pageBlocks, certificateCreated, plan, failed } };
}
