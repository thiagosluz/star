/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — De qual evento é este item? (FASE 199 · ADR-715)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O `eventId` DO FORMULÁRIO NÃO BASTA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O formulário manda DUAS coisas: o evento e o item (o sorteio, a cota, a sala). Com
 *  a permissão valendo para a instituição inteira, tanto fazia se elas combinavam.
 *  Com a permissão valendo para UM evento, conferir só o evento abriria todos: basta
 *  mandar o próprio evento e o id de um sorteio alheio.
 *
 *  Então quem responde de qual evento é o item é o BANCO. A resposta tem três formas:
 *  o evento, `null` (não existe, ou é da instituição) e `UNBOUND` — o palestrante
 *  recém-cadastrado, que ainda não está em atividade nenhuma e não é de ninguém.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { can, type Principal } from '@/domain/rbac/authorization';
import type { Permission } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { withTenant, type TxClient } from '@/lib/db/tenant-client';

export const UNBOUND = 'UNBOUND' as const;

/** Um evento, `UNBOUND`, ou `null` quando o item não é de evento nenhum. */
export type TargetEvent = string | null;

type Resolver = (tx: TxClient, tenantId: string, id: string, eventId?: string) => Promise<TargetEvent>;

const RESOLVERS = {
  room: async (tx, tenantId, id) =>
    (await tx.room.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ?? null,

  activity: async (tx, tenantId, id) =>
    (await tx.activity.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ?? null,

  track: async (tx, tenantId, id) =>
    (await tx.track.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ?? null,

  call: async (tx, tenantId, id) =>
    (await tx.callForProposals.findFirst({ where: { id, tenantId }, select: { eventId: true } }))
      ?.eventId ?? null,

  registration: async (tx, tenantId, id) =>
    (await tx.registration.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ??
    null,

  confirmationItem: async (tx, tenantId, id) =>
    (
      await tx.registrationConfirmationItem.findFirst({
        where: { id, tenantId },
        select: { registration: { select: { eventId: true } } },
      })
    )?.registration.eventId ?? null,

  certificate: async (tx, tenantId, id) =>
    (await tx.certificate.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ??
    null,

  certificateTemplate: async (tx, tenantId, id) =>
    (await tx.certificateTemplate.findFirst({ where: { id, tenantId }, select: { eventId: true } }))
      ?.eventId ?? null,

  raffle: async (tx, tenantId, id) =>
    (await tx.raffle.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ?? null,

  raffleRound: async (tx, tenantId, id) =>
    (
      await tx.raffleRound.findFirst({
        where: { id, tenantId },
        select: { raffle: { select: { eventId: true } } },
      })
    )?.raffle.eventId ?? null,

  raffleWinner: async (tx, tenantId, id) =>
    (
      await tx.raffleWinner.findFirst({
        where: { id, tenantId },
        select: { raffle: { select: { eventId: true } } },
      })
    )?.raffle.eventId ?? null,

  sponsor: async (tx, tenantId, id) =>
    (await tx.sponsor.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ?? null,

  sponsorTier: async (tx, tenantId, id) =>
    (await tx.sponsorTier.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ??
    null,

  sponsorUser: async (tx, tenantId, id) =>
    (
      await tx.sponsorUser.findFirst({
        where: { id, tenantId },
        select: { sponsor: { select: { eventId: true } } },
      })
    )?.sponsor.eventId ?? null,

  sponsorQr: async (tx, tenantId, id) =>
    (await tx.sponsorQrCode.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ??
    null,

  pageBlock: async (tx, tenantId, id) =>
    (
      await tx.pageBlock.findFirst({
        where: { id, tenantId },
        select: { page: { select: { eventId: true } } },
      })
    )?.page.eventId ?? null,

  pageVersion: async (tx, tenantId, id) =>
    (
      await tx.eventPageVersion.findFirst({
        where: { id, tenantId },
        select: { page: { select: { eventId: true } } },
      })
    )?.page.eventId ?? null,

  mediaAsset: async (tx, tenantId, id) =>
    (await tx.mediaAsset.findFirst({ where: { id, tenantId }, select: { eventId: true } }))?.eventId ??
    null,

  proceedingsEntry: async (tx, tenantId, id) =>
    (
      await tx.proceedingsEntry.findFirst({
        where: { id, tenantId },
        select: { volume: { select: { eventId: true } } },
      })
    )?.volume.eventId ?? null,

  speakerLink: async (tx, tenantId, id) =>
    (
      await tx.activitySpeaker.findFirst({
        where: { id, tenantId },
        select: { activity: { select: { eventId: true } } },
      })
    )?.activity.eventId ?? null,

  speakerMaterial: async (tx, tenantId, id) =>
    (
      await tx.speakerMaterial.findFirst({
        where: { id, tenantId },
        select: { activity: { select: { eventId: true } } },
      })
    )?.activity.eventId ?? null,

  /**
   * EDITAR a ficha: ela é da instituição e aparece em todos os eventos da pessoa. Só é
   * "deste evento" enquanto não estiver em nenhum outro.
   */
  speakerProfile: async (tx, tenantId, id) => {
    const events = await speakerEvents(tx, tenantId, id);
    if (!events) return null;
    if (events.length === 0) return UNBOUND;
    return events.length === 1 ? events[0]! : null;
  },

  /** VINCULAR a ficha: basta ela já ser vista neste evento, ou ainda não ser de nenhum. */
  speakerVisible: async (tx, tenantId, id, eventId) => {
    const events = await speakerEvents(tx, tenantId, id);
    if (!events) return null;
    if (events.length === 0) return UNBOUND;
    return eventId && events.includes(eventId) ? eventId : null;
  },
} satisfies Record<string, Resolver>;

async function speakerEvents(tx: TxClient, tenantId: string, id: string): Promise<string[] | null> {
  const profile = await tx.speakerProfile.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { activityLinks: { select: { activity: { select: { eventId: true } } } } },
  });
  if (!profile) return null;

  return [...new Set(profile.activityLinks.map((link) => link.activity.eventId))];
}

export type EventTargetKind = keyof typeof RESOLVERS;

/** Os itens que a ação vai mexer: um id ou uma lista. Vazio (`null`, `undefined`, `''`) é "não veio". */
export type EventTargetRefs = Partial<Record<EventTargetKind, unknown>>;

/**
 * O ÚNICO evento de tudo o que veio: o declarado e o de cada item. `null` quando não há
 * um só — porque um item é de outro evento, é da instituição, não existe ou tem id
 * malformado. Quem chama trata todos do mesmo jeito: recusa.
 */
export async function resolveEventTarget(input: {
  tenantId: string;
  /** `undefined`: a ação não declara evento, vale o dos itens. `null`: é da instituição. */
  eventId?: unknown;
  refs?: EventTargetRefs;
}): Promise<string | null> {
  const declared = input.eventId === undefined ? undefined : isUuid(input.eventId) ? String(input.eventId) : null;
  if (declared === null) return null;

  const refs = Object.entries(input.refs ?? {})
    .flatMap(([kind, value]) => (Array.isArray(value) ? value : [value]).map((id: unknown) => [kind, id]))
    .filter(([, id]) => id !== undefined && id !== null && id !== '') as [EventTargetKind, unknown][];

  if (refs.some(([, id]) => !isUuid(id))) return null;

  const found = await withTenant(input.tenantId, async (tx) => {
    const events: TargetEvent[] = [];
    for (const [kind, id] of refs) {
      const resolve: Resolver = RESOLVERS[kind];
      events.push(await resolve(tx, input.tenantId, String(id), declared));
    }
    return events;
  });

  const bound = found.filter((event) => event !== UNBOUND);
  if (bound.includes(null)) return null;

  const distinct = new Set([...(declared ? [declared] : []), ...(bound as string[])]);
  return distinct.size === 1 ? [...distinct][0]! : null;
}

/**
 * A pergunta das ROTAS de arquivo, que já resolveram a pessoa e só têm o id do item:
 * vale na instituição, ou no evento de que o item é.
 */
export async function canOnEventItem(
  principal: Principal,
  permission: Permission,
  refs: EventTargetRefs,
): Promise<boolean> {
  if (can(principal, permission, { scope: 'TENANT' })) return true;
  if (!principal.tenantId || !can(principal, permission, { scope: 'EVENT' })) return false;

  const eventId = await resolveEventTarget({ tenantId: principal.tenantId, refs });
  return eventId !== null && can(principal, permission, { scope: 'EVENT', eventId });
}
