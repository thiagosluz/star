'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Server Actions — Painel administrativo
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A GUARDA É A MESMA EM TODAS, E NÃO É O MENU
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Cada ação resolve sessão, vínculo e permissão ANTES de tocar em qualquer dado.
 *  Esconder o botão no painel é conveniência de interface; a barreira é aqui —
 *  uma Server Action é um endpoint HTTP.
 *
 *  As permissões usadas são as da modelagem da FASE 2 (`event:create`,
 *  `activity:create`, `track:manage`, `card-template:manage`, `task:manage`,
 *  `certificate:issue`, `certificate:revoke`, `registration:checkin`), nunca uma
 *  permissão nova inventada para o painel.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { type ActionGuardState, guardAction, guardEventAction } from '@/lib/auth/guard-action';
import {
  formZonedDateTime,
  formInt as toInt,
  formNullableInt as toOptionalInt,
  formNullableText as nullable,
} from '@/lib/http/form-data';
import { readRequestMeta } from '@/lib/http/request-meta';
import {
  EVENT_MODULE_KEYS,
  type EventModulesConfig,
} from '@/domain/events/event-modules-rules';
import { revalidateTenantArea, TENANT_CACHE_AREAS } from '@/lib/cache/revalidate-area';
import { requirePlatformPermission } from '@/lib/platform/guard';
import { decideReport } from '@/lib/platform/profile-moderation';
import {
  DECISION_NOTE_MAX_LENGTH,
  PROFILE_MODERATION_ACTIONS,
  decisionNoteProblemMessage,
} from '@/domain/profile/profile-moderation-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { can } from '@/domain/rbac/authorization';
import { applyEventTemplate } from '@/lib/events/event-template-service';
import {
  buildEventCreatedQuery,
  eventTemplateSummary,
  findEventTemplate,
  parseEventTemplateId,
  type EventTemplateOutcome,
} from '@/domain/events/event-templates';
import { tenantPath } from '@/domain/tenancy/resolution';
import { PUBLIC_TENANTS_TAG } from '@/lib/platform/directory-service';
import { invalidatePublicEventCacheBySlug } from '@/lib/cache/public-read-cache';
import { DEFAULT_RUBRIC } from '@/domain/review/review-rules';
import { buildRubricFromRows } from '@/domain/review/review-rules';
import { CARD_RARITIES, CARD_TRIGGERS, TASK_KINDS, XP_SOURCE_KINDS } from '@/domain/gamification/types';
import { normalizeMissionForm } from '@/domain/gamification/mission-form-rules';
import { isValidTimeZone, zonedWallTimeToInstant } from '@/domain/events/scheduling-rules';
import { ACTIVITY_DESCRIPTION_MAX } from '@/domain/events/activity-rules';
import { parseWorkloadHours } from '@/domain/events/schedule-ux-rules';
import { buildCardTriggerCondition } from '@/domain/gamification/card-distribution-rules';
import { collectionBonusError } from '@/domain/gamification/card-collection-rules';
import { DEFAULT_TILT } from '@/domain/gamification/card-rules';
import { effectFieldsFromForm, glowFromForm } from '@/domain/gamification/card-effect';
import {
  deleteActivity,
  deleteRoom,
  saveActivity,
  getEventTimeZone,
  saveEvent,
  saveRoom,
  saveTrack,
} from '@/lib/admin/catalog-service';
import type { EventCategoryKey } from '@/domain/events/event-category-rules';
import {
  deleteCardTemplate,
  deleteMission,
  retryCertificateGeneration,
  saveCardTemplate,
  saveMission,
} from '@/lib/admin/gamification-admin-service';
import { revokeCertificate } from '@/lib/certificates/certificate-service';
import { confirmRegistration } from '@/lib/events/confirmation-service';
import { resolveConfirmationItem } from '@/lib/events/confirmation-service';
import { concordarPt } from '@/domain/shared/text-rules';

export type AdminActionState = ActionGuardState;

// ───────────────────────────────────────────────────────────────────────────────
//  Evento, sala, atividade e trilha
// ───────────────────────────────────────────────────────────────────────────────
const eventSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(3, 'O identificador deve ter ao menos 3 caracteres.')
    .max(63)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas minúsculas, números e hífen (sem hífen nas pontas).'),
  title: z.string().trim().min(4, 'O título deve ter ao menos 4 caracteres.').max(200),
  status: z.enum([
    'DRAFT',
    'PUBLISHED',
    'REGISTRATION_OPEN',
    'REGISTRATION_CLOSED',
    'IN_PROGRESS',
    'FINISHED',
    'CANCELED',
    'ARCHIVED',
  ]),
  modality: z.enum(['IN_PERSON', 'ONLINE', 'HYBRID']),
  timezone: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .refine(isValidTimeZone, 'Fuso horário desconhecido. Use o nome do fuso, ex.: America/Bahia.'),
  startsAt: z.string().min(1, 'Informe o início.'),
  endsAt: z.string().min(1, 'Informe o término.'),
});

/**
 * Lê vários campos `datetime-local` no mesmo fuso; o primeiro inválido vira a
 * mensagem para quem digitou (FASE 182).
 */
function readWallTimes<K extends string>(
  formData: FormData,
  timeZone: string,
  fields: readonly K[],
): { ok: true; dates: Record<K, Date | null> } | { ok: false; message: string } {
  const dates = {} as Record<K, Date | null>;
  for (const field of fields) {
    const read = formZonedDateTime(formData.get(field), timeZone);
    if (!read.ok) return read;
    dates[field] = read.date;
  }
  return { ok: true, dates };
}

export async function saveEventAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = eventSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventId: nullable(formData.get('eventId')) ?? undefined,
    slug: formData.get('slug'),
    title: formData.get('title'),
    /**
     * F183 (ADR-646): evento NOVO nasce rascunho, venha o que vier no formulário. O
     * campo saiu da tela de criação, e o servidor não confia na ausência dele: um
     * formulário forjado com `status=REGISTRATION_OPEN` não pula o guia de partida.
     */
    status: nullable(formData.get('eventId')) ? formData.get('status') : 'DRAFT',
    modality: formData.get('modality'),
    timezone: formData.get('timezone'),
    startsAt: formData.get('startsAt'),
    endsAt: formData.get('endsAt'),
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Verifique os campos do evento.',
      details: parsed.error.issues.map((issue) => issue.message),
    };
  }

  const auth = await guardEventAction<AdminActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    eventId: parsed.data.eventId ?? null,
  });
  if (!auth.ok) return auth.state;

  /**
   * FASE 182 (ADR-638): as quatro datas são hora de parede NO FUSO DO EVENTO — o fuso
   * que está no mesmo formulário, logo acima. `new Date(texto)` lia no fuso do processo
   * (UTC no contêiner) e gravava o evento das 09:00 às 06:00 de Salvador.
   */
  const eventDates = readWallTimes(formData, parsed.data.timezone, [
    'startsAt',
    'endsAt',
    'registrationOpensAt',
    'registrationClosesAt',
  ]);
  if (!eventDates.ok) return { ok: false, code: 'INVALID_INPUT', message: eventDates.message };
  if (!eventDates.dates.startsAt || !eventDates.dates.endsAt) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe o início e o término do evento.' };
  }

  const result = await saveEvent({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    eventId: parsed.data.eventId,
    slug: parsed.data.slug,
    title: parsed.data.title,
    subtitle: nullable(formData.get('subtitle')),
    summary: nullable(formData.get('summary')),
    description: nullable(formData.get('description')),
    status: parsed.data.status,
    // F188 · S14: o formulário escolhe entre Rascunho, Publicado, Cancelado e Arquivado.
    statusIsManualChoice: true,
    modality: parsed.data.modality,
    category: (nullable(formData.get('category')) as EventCategoryKey | null) ?? null,
    startsAt: eventDates.dates.startsAt,
    endsAt: eventDates.dates.endsAt,
    timezone: parsed.data.timezone,
    capacity: nullable(formData.get('capacity')) ? toInt(formData.get('capacity')) : null,
    venueName: nullable(formData.get('venueName')),
    city: nullable(formData.get('city')),
    state: nullable(formData.get('state')),
    /**
     * FASE 68: o endereço da sala online do EVENTO. O campo chega CRU — a validação
     * (só http/https, porque isto vira `href` na página pública) é do domínio, dentro
     * de `saveEvent`, que é o único caminho de escrita e por isso vale para todo
     * chamador.
     */
    onlineUrl: nullable(formData.get('onlineUrl')),
    primaryColor: nullable(formData.get('primaryColor')),
    theme: nullable(formData.get('primaryColor')) ? { primaryColor: nullable(formData.get('primaryColor')) } : {},
    registrationOpensAt: eventDates.dates.registrationOpensAt,
    registrationClosesAt: eventDates.dates.registrationClosesAt,
    // FASE 68: o interruptor da chamada. A caixa vem do formulário; a JANELA da
    // chamada não é mais do evento — ela é da chamada, em `/chamadas`.
    usesCall: formData.get('usesCall') === 'on',
    // FASE 12 (item I3): sem marcar, a inscrição segue aberta a qualquer conta —
    // o padrão desde a FASE 10. A caixa vem do formulário do painel.
    registrationRequiresMembership: formData.get('registrationRequiresMembership') === 'on',
    // FASE 158: módulos opcionais escolhidos já na criação do evento.
    ...(formData.get('modulesConfigured') === '1'
      ? {
          modules: Object.fromEntries(
            EVENT_MODULE_KEYS.map((key) => [key, formData.get(`module_${key}`) === 'true']),
          ) as EventModulesConfig,
        }
      : {}),
  });

  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug, includeDirectory: true });
  revalidatePath(tenantPath(parsed.data.tenantSlug, '/administracao/eventos'));

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A VITRINE PÚBLICA MUDA QUANDO UM EVENTO É PUBLICADO (FASE 9)
   * ─────────────────────────────────────────────────────────────────────────────
   *  O diretório ordena as instituições por VOLUME DE EVENTOS ABERTOS, e essa
   *  contagem é cacheada. Publicar um evento muda a ordem da vitrine — sem esta
   *  invalidação, a instituição que acabou de abrir inscrições continuaria
   *  aparecendo depois das outras por até cinco minutos.
   *
   *  A invalidação só acontece quando o status é de evento ABERTO: rascunho não
   *  aparece no diretório, e invalidar por rascunho seria trabalho sem efeito.
   */
  if (parsed.data.status === 'PUBLISHED' || parsed.data.status === 'REGISTRATION_OPEN') {
    revalidateTag(PUBLIC_TENANTS_TAG, 'max');
    revalidatePath('/organizacoes');
  }

  if (!result.ok) return { ok: false, code: result.code, message: result.message, details: result.details };

  /**
   * ─── O TEMPLATE RODA DEPOIS DO EVENTO, E SÓ NA CRIAÇÃO (FASE 176) ─────────
   *  O evento já está gravado; página e certificado são aplicados pelos serviços
   *  que os criariam à mão, cada um com a permissão dele. A falha de uma peça vira
   *  aviso na mensagem — o evento criado não volta atrás por causa da página.
   *  Editar um evento nunca reaplica template: o formulário de edição não o envia,
   *  e o `created` é a segunda trava.
   */
  const templateId = result.created ? parseEventTemplateId(formData.get('templateId')) : null;
  let templateMessage = '';
  let appliedOutcome: EventTemplateOutcome | null = null;
  let modulesFromTemplate = false;

  if (templateId) {
    const template = findEventTemplate(templateId);
    const applied = await applyEventTemplate({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      eventId: result.eventId,
      templateId,
      canManagePage: can(auth.principal, PERMISSIONS.PAGE_MANAGE, { scope: 'TENANT' }),
      canManageCertificates: can(auth.principal, PERMISSIONS.EVENT_MANAGE, { scope: 'TENANT' }),
      canManageTracks: can(auth.principal, PERMISSIONS.TRACK_MANAGE, { scope: 'TENANT' }),
    });

    if (applied.ok) {
      const postedModules = formData.get('modulesConfigured') === '1'
        ? EVENT_MODULE_KEYS.every((key) => (formData.get(`module_${key}`) === 'true') === template?.modules[key])
        : false;
      appliedOutcome = applied.outcome;
      modulesFromTemplate = postedModules;
      templateMessage = ` ${eventTemplateSummary(applied.outcome, { modulesFromTemplate: postedModules })}`;
      revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${result.eventId}`), 'layout');
    }
  }

  if (result.created && formData.get('afterSave') === 'redirect') {
    const query = buildEventCreatedQuery(appliedOutcome, modulesFromTemplate);
    redirect(
      `${tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${result.eventId}`)}?${query.toString()}`,
    );
  }

  return {
    ok: true,
    message: `${result.created ? 'Evento criado.' : 'Evento atualizado.'}${templateMessage}`,
    data: { eventId: result.eventId },
  };
}

/**
 * Cria ou edita uma sala (revisão da FASE 3).
 *
 * `roomId` presente = edição. A capacidade é OPCIONAL: em branco, a sala não declara
 * limite, e quem limita é a lotação da atividade. A validação de forma fica aqui
 * (nome, negativos explícitos) e a de REGRA fica no serviço — reduzir a capacidade
 * abaixo do que as atividades já usam é recusado lá, com o número que impede.
 */
export async function saveRoomAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardEventAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    eventId: formData.get('eventId'),
    refs: { room: formData.get('roomId') },
  });
  if (!auth.ok) return auth.state;

  const eventId = String(formData.get('eventId') ?? '');
  const name = nullable(formData.get('name'));
  const capacity = toOptionalInt(formData.get('capacity'));

  if (!z.string().uuid().safeParse(eventId).success || !name) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe o nome da sala.' };
  }

  if (capacity !== null && capacity < 0) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'A capacidade da sala não pode ser negativa. Deixe em branco para uma sala sem limite.',
    };
  }

  const result = await saveRoom({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    eventId,
    roomId: nullable(formData.get('roomId')) ?? undefined,
    name,
    capacity,
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.evento(eventId));

  return result.ok
    ? { ok: true, message: result.created ? 'Sala criada.' : 'Sala atualizada.' }
    : { ok: false, code: result.code, message: result.message };
}

/**
 * Exclui uma sala (revisão da FASE 3).
 *
 * Mesma permissão da criação: quem monta a programação é quem corrige o cadastro. A
 * recusa quando a sala está em uso vem do serviço, com a contagem e o caminho
 * (trocar a sala das atividades) — a exclusão de uma sala referenciada apagaria a
 * referência em silêncio, porque a FK é `ON DELETE SET NULL`.
 */
export async function deleteRoomAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = z
    .object({
      tenantSlug: z.string().trim().min(1).max(63),
      eventId: z.string().uuid(),
      roomId: z.string().uuid(),
    })
    .safeParse({
      tenantSlug: formData.get('tenantSlug'),
      eventId: formData.get('eventId'),
      roomId: formData.get('roomId'),
    });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos.' };
  }

  const auth = await guardEventAction<AdminActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    eventId: parsed.data.eventId,
    refs: { room: parsed.data.roomId },
  });
  if (!auth.ok) return auth.state;

  const result = await deleteRoom({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    eventId: parsed.data.eventId,
    roomId: parsed.data.roomId,
  });

  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/programacao`),
    'layout',
  );

  return result.ok
    ? { ok: true, message: `Sala “${result.name}” excluída.` }
    : { ok: false, code: result.code, message: result.message };
}

/**
 * Lê as exigências da confirmação de vaga do formulário (FASE 34, `required` na FASE 37).
 *
 * As linhas chegam em LISTAS PARALELAS (`requirementKind[]`, `requirementLabel[]`,
 * `requirementNote[]`), como a rubrica da chamada (FASE 33) e a autoria da submissão
 * (FASE 17): é o que permite adicionar e remover linhas na tela sem indexar nomes de
 * campo. Linha sem descrição é DESCARTADA aqui — o domínio recusaria a lista inteira
 * por causa de uma linha em branco que o organizador nem viu.
 *
 * ─── A OBRIGATORIEDADE VEM COMO ÍNDICES, NÃO COMO LISTA PARALELA ──────────────
 *  Uma caixa marcada manda UM valor (o índice da linha) e uma desmarcada não manda
 *  nada — diferente dos campos de texto, que mandam vazio. Ler `requirementRequired`
 *  como lista paralela faria a marcação escorregar de linha na primeira vez que alguém
 *  deixasse uma em branco no meio (as listas teriam tamanhos diferentes). O índice é a
 *  chave, e ele resolve isso de uma vez.
 */
function readConfirmationRequirements(
  formData: FormData,
): { kind: string; label: string; note: string; required: boolean }[] {
  const kinds = formData.getAll('requirementKind').map((value) => String(value));
  const labels = formData.getAll('requirementLabel').map((value) => String(value));
  const notes = formData.getAll('requirementNote').map((value) => String(value));
  const requiredIndexes = new Set(formData.getAll('requirementRequired').map((value) => String(value)));

  const rows: { kind: string; label: string; note: string; required: boolean }[] = [];

  for (let index = 0; index < labels.length; index += 1) {
    const label = (labels[index] ?? '').trim();
    if (!label) continue;

    rows.push({
      kind: (kinds[index] ?? '').trim(),
      label,
      note: (notes[index] ?? '').trim(),
      required: requiredIndexes.has(String(index)),
    });
  }

  return rows;
}

const CARGA_ILEGIVEL = 'Informe a carga horária em horas: 4, 1,5 ou 1h30.';

const activitySchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  activityId: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(63)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Identificador inválido.'),
  title: z.string().trim().min(4, 'O título deve ter ao menos 4 caracteres.').max(200),
  type: z.enum([
    'LECTURE',
    'MINI_COURSE',
    'WORKSHOP',
    'ROUND_TABLE',
    'HACKATHON',
    'POSTER_SESSION',
    'ORAL_PRESENTATION',
    'CULTURAL',
    'OTHER',
  ]),
  /**
   * F183 (ADR-649): só a INTENÇÃO se escolhe. Lotada, em andamento e concluída são
   * calculadas (`activityLiveStatus`) — gravá-las à mão era o que deixava a atividade
   * "Em andamento" na semana seguinte.
   */
  status: z.enum(['DRAFT', 'SCHEDULED', 'CANCELED'], {
    message: 'Escolha Rascunho, Programada ou Cancelada.',
  }),
  modality: z.enum(['IN_PERSON', 'ONLINE', 'HYBRID']),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  workloadMinutes: z.coerce
    .number({ message: CARGA_ILEGIVEL })
    .int(CARGA_ILEGIVEL)
    .min(1, CARGA_ILEGIVEL)
    .max(10_000, CARGA_ILEGIVEL),
});

/**
 * A carga chega em HORAS do formulário (`workloadHours`, F183) e em minutos de quem
 * chama a action por fora (`workloadMinutes`). O texto ilegível NÃO vira 60 em silêncio:
 * vira `undefined`, e o zod recusa com a mensagem do campo.
 */
function readWorkloadMinutes(formData: FormData): unknown {
  const horas = formData.get('workloadHours');
  if (typeof horas === 'string') return parseWorkloadHours(horas) ?? undefined;
  return formData.get('workloadMinutes') ?? 60;
}

export async function saveActivityAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = activitySchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventId: formData.get('eventId'),
    activityId: nullable(formData.get('activityId')) ?? undefined,
    slug: formData.get('slug'),
    title: formData.get('title'),
    type: formData.get('type'),
    status: formData.get('status'),
    modality: formData.get('modality'),
    startsAt: formData.get('startsAt'),
    endsAt: formData.get('endsAt'),
    workloadMinutes: readWorkloadMinutes(formData),
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Verifique os campos da atividade.',
      details: parsed.error.issues.map((issue) => issue.message),
    };
  }

  const auth = await guardEventAction<AdminActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.ACTIVITY_CREATE,
    eventId: parsed.data.eventId,
    refs: { activity: parsed.data.activityId, room: formData.get('roomId') },
  });
  if (!auth.ok) return auth.state;

  const activityDescription = nullable(formData.get('description'));
  if (activityDescription && activityDescription.length > ACTIVITY_DESCRIPTION_MAX) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `A descrição passa de ${ACTIVITY_DESCRIPTION_MAX.toLocaleString('pt-BR')} caracteres. Resuma o texto.`,
    };
  }

  /** FASE 182 (ADR-638): a hora digitada é a do EVENTO, lida no fuso gravado nele. */
  const activityTimeZone = await getEventTimeZone(auth.tenantId, parsed.data.eventId);
  const activityDates = readWallTimes(formData, activityTimeZone, ['startsAt', 'endsAt']);
  if (!activityDates.ok) return { ok: false, code: 'INVALID_INPUT', message: activityDates.message };
  if (!activityDates.dates.startsAt || !activityDates.dates.endsAt) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe o início e o término da atividade.' };
  }

  const result = await saveActivity({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    eventId: parsed.data.eventId,
    activityId: parsed.data.activityId,
    slug: parsed.data.slug,
    title: parsed.data.title,
    description: activityDescription,
    type: parsed.data.type,
    status: parsed.data.status,
    modality: parsed.data.modality,
    startsAt: activityDates.dates.startsAt,
    endsAt: activityDates.dates.endsAt,
    workloadMinutes: parsed.data.workloadMinutes,
    capacity: nullable(formData.get('capacity')) ? toInt(formData.get('capacity')) : null,
    waitlistEnabled: formData.get('waitlistEnabled') === 'on',
    roomId: nullable(formData.get('roomId')),
    /** FASE 68: a atividade pode ter a PRÓPRIA sala online (ou repetir a do evento). */
    onlineUrl: nullable(formData.get('onlineUrl')),
    isFeatured: formData.get('isFeatured') === 'on',
    checkInEnabled: formData.get('checkInEnabled') !== 'off',
    /**
     * A caixa vem marcada por padrão (inscrição individual). O domínio aplica o
     * padrão do tipo quando o valor não chega — assim um cliente que não conhece o
     * campo (a API interna, um teste) continua criando atividade coerente.
     */
    requiresRegistration: formData.get('requiresRegistration') === 'on',
    /**
     * ─── Confirmação de vaga com prazo (FASE 34) ──────────────────────────────
     * O organizador escolhe no cadastro da atividade. Ausente/`AUTO` = a vaga é
     * confirmada no ato da inscrição, e nada mais nesta fase se aplica.
     */
    confirmationPolicy: formData.get('confirmationPolicy') === 'REQUIRED' ? 'REQUIRED' : 'AUTO',
    confirmationWindowDays: nullable(formData.get('confirmationWindowDays'))
      ? toInt(formData.get('confirmationWindowDays'))
      : null,
    confirmationRequirements: readConfirmationRequirements(formData),
    confirmationPlace: nullable(formData.get('confirmationPlace')),
    confirmationInstructions: nullable(formData.get('confirmationInstructions')),
  });

  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/programacao`),
    'layout',
  );
  // A programação pública e a página do evento mudam quando a atividade muda.
  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, '/eventos'), 'layout');

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message, details: result.details };
  }

  /**
   * A atividade ABERTA alcança quem já estava inscrito no evento — e a mensagem
   * diz quantos entraram: "aberta a todos" precisa dizer a quantos.
   */
  const automatic =
    result.autoEnrolled > 0
      ? concordarPt(` ${result.autoEnrolled} inscrição(ões) do evento incluída(s) automaticamente.`)
      : '';

  if (result.created && formData.get('afterSave') === 'redirect') {
    const query = new URLSearchParams({ criada: '1' });
    if (result.autoEnrolled > 0) query.set('incluidas', String(result.autoEnrolled));
    redirect(
      `${tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/programacao`)}?${query.toString()}`,
    );
  }

  return {
    ok: true,
    message: `${result.created ? 'Atividade criada.' : 'Atividade atualizada.'}${automatic}`,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Confirmação de vaga (FASE 34)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Registra a confirmação de uma vaga, pela EQUIPE.
 *
 * A permissão é `registration:update:any` — a mesma de quem corrige uma inscrição
 * pelo painel, e não uma permissão nova: confirmar é atualizar a situação de uma
 * inscrição que a pessoa já fez. Quem confirma é a equipe (decisão do humano nesta
 * fase), então não há caminho de autosserviço: o `actorId` vem da sessão e vai para a
 * trilha, que é o que responde "quem recebeu este pagamento?" depois.
 */
export async function confirmRegistrationAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = z
    .object({
      tenantSlug: z.string().trim().min(1).max(63),
      eventId: z.string().uuid(),
      registrationId: z.string().uuid(),
    })
    .safeParse({
      tenantSlug: formData.get('tenantSlug'),
      eventId: formData.get('eventId'),
      registrationId: formData.get('registrationId'),
    });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Confirmação inválida.' };
  }

  const auth = await guardEventAction<AdminActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.REGISTRATION_UPDATE_ANY,
    eventId: parsed.data.eventId,
    refs: { registration: parsed.data.registrationId },
  });
  if (!auth.ok) return auth.state;

  const { ipAddress, userAgent } = await readRequestMeta();

  const result = await confirmRegistration({
    tenantId: auth.tenantId,
    registrationId: parsed.data.registrationId,
    actorId: auth.userId,
    ipAddress,
    userAgent,
  });

  /**
   * A fila PRECISA ser relida: a linha confirmada sai dos pendentes e entra nos
   * confirmados, e o contador da atividade muda. Sem a releitura a tela continuaria
   * oferecendo "Confirmar" para quem já foi confirmado — e o segundo clique receberia
   * "já confirmada", que parece defeito.
   */
  revalidatePath(
    tenantPath(
      parsed.data.tenantSlug,
      `/administracao/eventos/${parsed.data.eventId}/confirmacoes`,
    ),
  );
  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/programacao`),
    'layout',
  );

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  return {
    ok: true,
    message: `Vaga de ${result.personName} em “${result.activityTitle}” confirmada.${
      result.emailQueued ? ' O aviso foi enviado por e-mail.' : ''
    }`,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Confirmação POR ITEM (FASE 37 — dívida E48)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Marca UM item do checklist da inscrição: recebido ou dispensado pela organização.
 *
 * A permissão é a MESMA de confirmar a vaga (`registration:update:any`): quem recebe o
 * item no balcão é quem confirma a vaga, e separar as duas permissões criaria o caso
 * absurdo de alguém poder dizer "recebi o alimento" sem poder dizer "a vaga está dele".
 *
 * Quando esta marcação fecha o checklist, o SERVIÇO confirma a vaga pelo caminho de
 * sempre — e o retorno diz isso à tela, para o balcão saber que não precisa clicar mais
 * nada (`autoConfirmed`).
 */
export async function resolveConfirmationItemAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = z
    .object({
      tenantSlug: z.string().trim().min(1).max(63),
      eventId: z.string().uuid(),
      registrationId: z.string().uuid(),
      itemId: z.string().uuid(),
      status: z.enum(['RECEIVED', 'WAIVED']),
      note: z.string().trim().max(300).optional(),
    })
    .safeParse({
      tenantSlug: formData.get('tenantSlug'),
      eventId: formData.get('eventId'),
      registrationId: formData.get('registrationId'),
      itemId: formData.get('itemId'),
      status: formData.get('status'),
      note: (formData.get('note') as string) || undefined,
    });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Item inválido.' };
  }

  const auth = await guardEventAction<AdminActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.REGISTRATION_UPDATE_ANY,
    eventId: parsed.data.eventId,
    refs: {
      registration: parsed.data.registrationId,
      confirmationItem: parsed.data.itemId,
    },
  });
  if (!auth.ok) return auth.state;

  const { ipAddress, userAgent } = await readRequestMeta();

  const result = await resolveConfirmationItem({
    tenantId: auth.tenantId,
    registrationId: parsed.data.registrationId,
    itemId: parsed.data.itemId,
    status: parsed.data.status,
    actorId: auth.userId,
    note: parsed.data.note ?? null,
    ipAddress,
    userAgent,
  });

  /**
   * A releitura é obrigatória mesmo quando nada visual mudou: o checklist daquela
   * inscrição mudou de estado. E quando a vaga se confirma sozinha, a LINHA MUDA DE
   * LISTA (sai de pendentes, entra em confirmadas) — sem revalidar, o balcão veria a
   * vaga ainda pendente com o checklist completo (armadilha 76 ao contrário: a tela
   * precisa refletir o fato que a action acabou de gravar).
   */
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/confirmacoes`),
  );
  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/programacao`),
    'layout',
  );

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  const verb = result.status === 'RECEIVED' ? 'recebido' : 'dispensado pela organização';

  return {
    ok: true,
    message: result.autoConfirmed
      ? `“${result.label}” ${verb}. ${result.summary} — a vaga foi CONFIRMADA automaticamente.`
      : `“${result.label}” ${verb}. ${result.summary}${
          result.missingMessage ? ` · ${result.missingMessage}` : ''
        }`,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Exclusão de atividade (revisão da FASE 3)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Exclui uma atividade — recusando quando já há gente inscrita ou presença.
 *
 * A permissão é a mesma da criação (`activity:create`): quem monta a programação é
 * quem corrige o cadastro. O serviço decide pelo domínio e a mensagem de recusa
 * chega pronta, com a contagem e o caminho alternativo (cancelar).
 */
export async function deleteActivityAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const parsed = z
    .object({
      tenantSlug: z.string().trim().min(1).max(63),
      eventId: z.string().uuid(),
      activityId: z.string().uuid(),
    })
    .safeParse({
      tenantSlug: formData.get('tenantSlug'),
      eventId: formData.get('eventId'),
      activityId: formData.get('activityId'),
    });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos.' };
  }

  const auth = await guardEventAction<AdminActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.ACTIVITY_CREATE,
    eventId: parsed.data.eventId,
    refs: { activity: parsed.data.activityId },
  });
  if (!auth.ok) return auth.state;

  const result = await deleteActivity({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    eventId: parsed.data.eventId,
    activityId: parsed.data.activityId,
  });

  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/programacao`),
    'layout',
  );
  await invalidatePublicEventCacheBySlug({ tenantSlug: parsed.data.tenantSlug });
  revalidatePath(tenantPath(parsed.data.tenantSlug, '/eventos'), 'layout');

  return result.ok
    ? { ok: true, message: `Atividade “${result.title}” excluída.` }
    : { ok: false, code: result.code, message: result.message };
}

export async function saveTrackAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardEventAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.TRACK_MANAGE,
    eventId: formData.get('eventId'),
    refs: { track: formData.get('trackId') },
  });
  if (!auth.ok) return auth.state;

  const eventId = String(formData.get('eventId') ?? '');
  const slug = nullable(formData.get('slug'));
  const name = nullable(formData.get('name'));

  if (!z.string().uuid().safeParse(eventId).success || !slug || !name) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe identificador e nome da trilha.' };
  }

  /**
   * A rubrica chega como listas paralelas (rótulo, peso, nota máxima) e mais a chave
   * oculta de cada linha.
   *
   * Listas paralelas evitam exigir JSON do organizador — e a conversão vive no DOMÍNIO
   * (`buildRubricFromRows`), a mesma que o painel da chamada usa: a chave é derivada do
   * rótulo na linha nova e preservada na linha que já existe, e linha sem rótulo é
   * descartada. Vazio significa "use a rubrica padrão".
   */
  const rubric = buildRubricFromRows({
    keys: formData.getAll('rubricKey'),
    labels: formData.getAll('rubricLabel'),
    weights: formData.getAll('rubricWeight'),
    maxScores: formData.getAll('rubricMaxScore'),
  });

  const result = await saveTrack({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    eventId,
    trackId: nullable(formData.get('trackId')) ?? undefined,
    slug,
    name,
    description: nullable(formData.get('description')),
    color: nullable(formData.get('color')),
    maxSubmissionsPerAuthor: toInt(formData.get('maxSubmissionsPerAuthor'), 0),
    requiresBlindReview: formData.get('requiresBlindReview') !== 'off',
    rubric: rubric.length > 0 ? rubric : DEFAULT_RUBRIC,
    requiredReviews: Math.max(1, toInt(formData.get('requiredReviews'), 2)),
    acceptanceThreshold: toInt(formData.get('acceptanceThreshold'), 70),
    rejectThreshold: toInt(formData.get('rejectThreshold'), 45),
    isActive: formData.get('isActive') !== 'off',
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.evento(eventId));

  if (!result.ok) return { ok: false, code: result.code, message: result.message, details: result.details };

  return {
    ok: true,
    message: `${result.created ? 'Trilha criada' : 'Trilha atualizada'}.${result.rubricWarning ? ` ${result.rubricWarning}` : ''}`,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Cartas e missões
// ───────────────────────────────────────────────────────────────────────────────
export async function saveCardTemplateAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
  });
  if (!auth.ok) return auth.state;

  const slug = nullable(formData.get('slug'));
  const name = nullable(formData.get('name'));
  const rarity = String(formData.get('rarity') ?? '');
  const trigger = String(formData.get('trigger') ?? '');

  if (!slug || !name) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe identificador e nome da carta.' };
  }

  if (!(CARD_RARITIES as readonly string[]).includes(rarity)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Raridade inválida.' };
  }

  if (!(CARD_TRIGGERS as readonly string[]).includes(trigger)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Gatilho inválido.' };
  }

  /**
   * Condição do gatilho e regras de distribuição (FASE 178 · ADR-627). A montagem e a
   * recusa moram no domínio: campo de limiar vazio não vira mais `0` — que fazia a
   * carta nunca cair — e sim a mensagem no formulário.
   */
  const built = buildCardTriggerCondition({
    trigger,
    threshold: nullable(formData.get('conditionThreshold')),
    streak: nullable(formData.get('conditionStreak')),
    level: nullable(formData.get('conditionLevel')),
    chance: nullable(formData.get('dropChance')),
    distribution: nullable(formData.get('distribution')),
    perUserMax: nullable(formData.get('perUserMax')),
  });
  if (!built.ok) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Revise as regras da carta.',
      details: built.errors.map((error) => error.message),
    };
  }
  const bonusError = collectionBonusError({ trigger, eventId: nullable(formData.get('eventId')) });
  if (bonusError) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Revise as regras da carta.', details: [bonusError] };
  }
  /** A carta-bônus é uma por pessoa, qualquer que seja a distribuição escolhida (ADR-634). */
  const condition = trigger === 'COLLECTION_COMPLETE' ? { ...built.condition, perUser: 1 } : built.condition;

  /** Leitura de texto do formulário, no formato que as regras do domínio esperam. */
  const read = (key: string) => nullable(formData.get(key));

  const result = await saveCardTemplate({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    cardTemplateId: nullable(formData.get('cardTemplateId')) ?? undefined,
    eventId: nullable(formData.get('eventId')),
    slug,
    name,
    description: nullable(formData.get('description')),
    lore: nullable(formData.get('lore')),
    rarity: rarity as never,
    trigger: trigger as never,
    triggerCondition: condition,
    levelRequired: Math.max(1, toInt(formData.get('levelRequired'), 1)),
    dropWeight: Math.max(1, toInt(formData.get('dropWeight'), 100)),
    maxSupply: Math.max(0, toInt(formData.get('maxSupply'), 0)),
    isActive: formData.get('isActive') !== 'off',
    isSecret: formData.get('isSecret') === 'on',
    palette: {
      primary: read('palettePrimary'),
      secondary: nullable(formData.get('paletteSecondary')),
      glow: glowFromForm(read),
      text: nullable(formData.get('paletteText')),
    },
    art: {
      imageUrl: nullable(formData.get('artImageUrl')),
      ...effectFieldsFromForm(read),
      tilt: toInt(formData.get('artTilt'), DEFAULT_TILT),
      backUrl: nullable(formData.get('artBackUrl')),
    },
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.cartas);

  return result.ok
    ? { ok: true, message: result.created ? 'Carta criada.' : 'Carta atualizada.' }
    : { ok: false, code: result.code, message: result.message, details: result.details };
}

export async function saveMissionAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.TASK_MANAGE,
  });
  if (!auth.ok) return auth.state;

  const slug = nullable(formData.get('slug'));
  const name = nullable(formData.get('name'));
  const kind = String(formData.get('kind') ?? '');
  const trigger = String(formData.get('trigger') ?? '');

  if (!slug || !name) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Informe identificador e nome da missão.' };
  }

  if (!(TASK_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Tipo de missão inválido.' };
  }

  if (!(XP_SOURCE_KINDS as readonly string[]).includes(trigger)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Gatilho inválido.' };
  }

  /**
   * As datas chegam como hora de parede (`datetime-local`) no fuso da instituição —
   * o mesmo contrato das chamadas (`call-actions.ts`). Fuso desconhecido vale UTC.
   */
  const rawTimezone = String(formData.get('timezone') ?? '');
  const timezone = isValidTimeZone(rawTimezone) ? rawTimezone : 'UTC';
  const invalidDates: ('startsAt' | 'endsAt')[] = [];
  const readWallTime = (field: 'startsAt' | 'endsAt'): Date | null => {
    const text = nullable(formData.get(field));
    if (!text) return null;
    const instant = zonedWallTimeToInstant(text, timezone);
    if (!instant) invalidDates.push(field);
    return instant;
  };
  const startsAt = readWallTime('startsAt');
  const endsAt = readWallTime('endsAt');

  const minutesText = nullable(formData.get('targetMinutes'));
  const normalized = normalizeMissionForm({
    kind,
    trigger,
    currentTrigger: nullable(formData.get('currentTrigger')),
    repeatEveryHours: toInt(formData.get('repeatEveryHours'), 0),
    activityType: nullable(formData.get('targetActivityType')),
    minutes: minutesText ? toInt(minutesText) : null,
    trackId: nullable(formData.get('targetTrackId')),
    startsAt,
    endsAt,
    invalidDates,
  });
  if (!normalized.ok) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Revise a missão.',
      details: normalized.errors.map((error) => error.message),
    };
  }

  const result = await saveMission({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    taskDefinitionId: nullable(formData.get('taskDefinitionId')) ?? undefined,
    eventId: nullable(formData.get('eventId')),
    slug,
    name,
    description: nullable(formData.get('description')),
    kind: kind as never,
    trigger: trigger as never,
    target: {
      count: Math.max(1, toInt(formData.get('targetCount'), 1)),
      ...normalized.target,
    },
    xpReward: Math.max(0, toInt(formData.get('xpReward'), 0)),
    rewardCardTemplateId: nullable(formData.get('rewardCardTemplateId')),
    startsAt,
    endsAt,
    repeatEveryHours: normalized.repeatEveryHours,
    isActive: formData.get('isActive') !== 'off',
    isVisible: formData.get('isVisible') !== 'off',
    displayOrder: toInt(formData.get('displayOrder'), 0),
    /** Caixa desmarcada não vai no formulário: o marcador `autoClaimField` diz que o campo existia. */
    autoClaim: formData.has('autoClaimField') ? formData.get('autoClaim') === 'on' : undefined,
    /** Campo ausente (formulário antigo) não apaga a sequência gravada; vazio é "sem anterior". */
    prerequisiteTaskId: formData.has('prerequisiteTaskId') ? nullable(formData.get('prerequisiteTaskId')) : undefined,
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.missoes);

  return result.ok
    ? { ok: true, message: result.created ? 'Missão criada.' : 'Missão atualizada.' }
    : { ok: false, code: result.code, message: result.message, details: result.details };
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  EXCLUIR CARTA E MISSÃO (FASE 43)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A exclusão é **lógica** nos dois casos, e a mensagem diz o que aconteceu com o que
 *  já foi conquistado: nada. A carta sai do catálogo mas fica no álbum de quem a
 *  ganhou; a missão sai da lista mas o progresso e o XP resgatado continuam.
 *
 *  A carta em uso como prêmio é RECUSADA pelo serviço, com a contagem — a tela já
 *  mostra onde ela é usada, então a recusa chega como confirmação do que estava à
 *  vista, não como surpresa.
 */
export async function deleteCardTemplateAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
  });
  if (!auth.ok) return auth.state;

  const cardTemplateId = String(formData.get('cardTemplateId') ?? '');
  if (!z.string().uuid().safeParse(cardTemplateId).success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Carta inválida.' };
  }

  const result = await deleteCardTemplate({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    cardTemplateId,
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.cartas);

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message, details: result.details };
  }

  return {
    ok: true,
    message:
      result.ownedBy > 0
        ? concordarPt(`Carta excluída do catálogo. Ela continua no álbum de quem já a ganhou (${result.ownedBy} pessoa(s)).`)
        : 'Carta excluída do catálogo.',
  };
}

export async function deleteMissionAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.TASK_MANAGE,
  });
  if (!auth.ok) return auth.state;

  const taskDefinitionId = String(formData.get('taskDefinitionId') ?? '');
  if (!z.string().uuid().safeParse(taskDefinitionId).success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Missão inválida.' };
  }

  const result = await deleteMission({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    taskDefinitionId,
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.missoes);

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message, details: result.details };
  }

  return {
    ok: true,
    message:
      result.completions > 0
        ? concordarPt(`Missão excluída. Quem progrediu (${result.completions} pessoa(s)) mantém o histórico e o XP já resgatado.`)
        : 'Missão excluída.',
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Certificados (reprocessar e revogar)
// ───────────────────────────────────────────────────────────────────────────────
export async function retryCertificateAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardEventAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.CERTIFICATE_ISSUE,
    refs: { certificate: formData.get('certificateId') },
  });
  if (!auth.ok) return auth.state;

  const certificateId = String(formData.get('certificateId') ?? '');
  if (!z.string().uuid().safeParse(certificateId).success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Certificado inválido.' };
  }

  const result = await retryCertificateGeneration({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    certificateId,
  });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.certificados);

  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  return {
    ok: true,
    message: result.generated
      ? 'Certificado gerado agora.'
      : result.queued
        ? 'Certificado enviado para a fila de geração.'
        : 'Certificado já estava emitido.',
  };
}

export async function revokeCertificateAdminAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '').trim();
  const auth = await guardEventAction<AdminActionState>({
    tenantSlug,
    permission: PERMISSIONS.CERTIFICATE_REVOKE,
    refs: { certificate: formData.get('certificateId') },
  });
  if (!auth.ok) return auth.state;

  const certificateId = String(formData.get('certificateId') ?? '');
  const reason = nullable(formData.get('reason'));

  if (!z.string().uuid().safeParse(certificateId).success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Certificado inválido.' };
  }

  if (!reason || reason.length < 8) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Descreva o motivo da revogação (mínimo 8 caracteres).' };
  }

  const result = await revokeCertificate({ tenantId: auth.tenantId, certificateId, reason });

  revalidateTenantArea(tenantSlug, TENANT_CACHE_AREAS.certificados);

  return result.ok
    ? { ok: true, message: 'Certificado revogado.' }
    : { ok: false, code: result.code, message: result.message };
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ATENÇÃO: ARQUIVO 'use server' SÓ EXPORTA FUNÇÃO ASSÍNCRONA
 * ─────────────────────────────────────────────────────────────────────────────
 *  Este arquivo teve, por engano, um helper síncrono (`newFormKey`) exportado. O
 *  `tsc` e o ESLint passaram; o `next build` recusou ("Server Actions must be async
 *  functions"). E como o `docker compose up --build` preserva o container anterior
 *  quando o build falha, o efeito visível foi um 404 na rota nova — com o processo
 *  parecendo saudável. Toda função utilitária deste arquivo precisa ser `async`.
 */

// ───────────────────────────────────────────────────────────────────────────────
//  Moderação da denúncia de perfil (FASE 56 · dívida E62)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * ─── UMA AÇÃO DE PLATAFORMA NUM ARQUIVO DE PAINEL DE INSTITUIÇÃO ───────────────
 *
 *  A guarda aqui NÃO é a `guard(...)` do resto do arquivo: é
 *  `requirePlatformPermission`, a mesma de `/superadmin`. E tem de ser, porque a
 *  denúncia tem casa mas a MEDIDA é global — o `@handle` é o mesmo em todas as
 *  instituições, e deixar cada casa decidir faria o mesmo conteúdo ser julgado de
 *  formas diferentes.
 *
 *  Ela vive neste arquivo porque a fila de denúncias é a única tela de moderação, e
 *  este é o ponto de entrada das ações administrativas — o mesmo motivo pelo qual a
 *  guarda é declarada DENTRO de cada ação: é ela que separa os dois mundos, e não o
 *  arquivo em que a função mora.
 */
export async function decideProfileReportAction(
  _prev: AdminActionState | null,
  formData: FormData,
): Promise<AdminActionState> {
  const operator = await requirePlatformPermission();

  const parsed = z
    .object({
      reportId: z.string().uuid(),
      /**
       * Os dois botões do formulário mandam o MESMO campo (`action`): o valor vem do
       * botão que foi clicado, e é isso que faz a tela funcionar sem JavaScript.
       */
      action: z.enum(PROFILE_MODERATION_ACTIONS),
      note: z
        .string()
        .min(1, 'Escreva a justificativa da decisão.')
        /** O teto aqui é o dobro da coluna: quem explica o limite é `decisionNoteProblem`. */
        .max(DECISION_NOTE_MAX_LENGTH * 2, decisionNoteProblemMessage('TOO_LONG')),
    })
    .safeParse({
      reportId: formData.get('reportId'),
      action: formData.get('action'),
      note: formData.get('note'),
    });

  if (!parsed.success) {
    const sentNote = formData.get('note');

    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Revise a decisão.',
      details: parsed.error.issues.map((issue) => issue.message),
      /** O texto digitado volta (armadilha 5): a recusa não apaga a justificativa. */
      data: { note: typeof sentNote === 'string' ? sentNote : '' },
    };
  }

  const result = await decideReport({
    reportId: parsed.data.reportId,
    action: parsed.data.action,
    note: parsed.data.note,
    actorId: operator.userId,
  });

  if (!result.ok) {
    return {
      ok: false,
      code: result.code,
      message: result.message,
      details: result.details,
      data: { note: parsed.data.note },
    };
  }

  revalidatePath('/superadmin/denuncias');

  return {
    ok: true,
    message:
      result.status === 'ACTIONED'
        ? `Perfil ocultado. ${result.effect}`
        : `Denúncia dispensada. ${result.effect}`,
    data: {
      reportId: result.reportId,
      status: result.status,
      hiddenProfile: result.hiddenProfile,
      effect: result.effect,
    },
  };
}
