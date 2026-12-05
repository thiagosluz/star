/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Central do participante: diretório e ficha (FASE 32)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A PERGUNTA QUE ESTE SERVIÇO RESPONDE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  "Quem são as pessoas desta instituição, o que elas viveram aqui e o que nós
 *  falamos com elas?" — atravessando TODOS os eventos, e não um por vez.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  TRÊS DECISÕES QUE EXPLICAM O CÓDIGO ABAIXO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  1. **Quem conta como participante é uma UNIÃO** (`PARTICIPANT_UNION_SQL`): quem
 *     tem vínculo de participante ∪ quem tem qualquer inscrição. Olhar só o vínculo
 *     esconderia gente que está na lista de presença; olhar só a inscrição esconderia
 *     quem se cadastrou e ainda não se inscreveu em nada — justamente quem a
 *     instituição quer convidar.
 *  2. **A agregação acontece no BANCO, em uma consulta por seção.** A alternativa
 *     (trazer as pessoas e depois consultar cada uma) é o N+1 clássico: com 40
 *     pessoas passa, com 400 o diretório fica inutilizável — e o modo de falha é
 *     lento, não errado, então ninguém percebe até o dia do evento.
 *  3. **`null` não é `0`.** Toda métrica derivada vem do domínio
 *     (`attendanceRate`, `averageMinutesPerVisit`), que devolve ausência de dado
 *     quando não há denominador. A tela mostra "—" e não inventa percentual.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A FICHA É LEITURA AUDITADA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Abrir a ficha de alguém é acessar dado pessoal agregado — nome, e-mail, tudo o
 *  que a pessoa fez e tudo o que recebeu. Isso entra na trilha
 *  (`AuditAction.READ`), com autor e instante. A LISTA não entra (é consulta de
 *  trabalho, com e-mail mascarado); a FICHA entra, porque é a decisão de olhar uma
 *  pessoa. Mesma lógica do nome mascarado no resultado público (ADR-139): o dado
 *  aparece quando há razão, e a razão fica registrada.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { withTenant, type TxClient } from '@/lib/db/tenant-client';
import type { CsvValue } from '@/domain/participants/participant-rules';
import { EXPORT_FILTER_LABELS, exportFiltersLine } from '@/domain/exports/export-rules';
import { errorMessage } from '@/lib/db/prisma-errors';
import { recordAudit } from '@/lib/admin/audit';
import { instantToZonedWallTime } from '@/domain/events/scheduling-rules';
import {
  CSV_MAX_ROWS,
  ENGAGEMENT_LABELS,
  MAX_PARTICIPANT_PAGE_SIZE,
  PARTICIPANT_LIMIT,
  PARTICIPANT_ORIGIN_LABELS,
  attendanceRate,
  averageMinutesPerVisit,
  certificateCoverage,
  engagementOf,
  maskEmail,
  resolveParticipantPage,
  type AttendanceRate,
  type EngagementTag,
  type ParticipantOrigin,
  type ParticipantPage,
} from '@/domain/participants/participant-rules';
import { logger } from '@/lib/observability/logger';

export type ParticipantErrorCode = 'NOT_FOUND' | 'INVALID_INPUT' | 'INTERNAL' | 'CONVERSATION_CLOSED';

export type ParticipantResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: ParticipantErrorCode; message: string };

// ───────────────────────────────────────────────────────────────────────────────
//  A união que define "participante da instituição"
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Vínculo de participante ∪ qualquer inscrição no tenant.
 *
 * `UNION` (e não `UNION ALL`) porque uma pessoa costuma estar nas duas pontas: o
 * vínculo nasce com a primeira inscrição (FASE 10). Sem o `DISTINCT`, ela apareceria
 * duas vezes no diretório — e a contagem de participantes da instituição mentiria.
 *
 * `$1` é o `tenantId`. A RLS continua valendo por cima: a policy limita as duas
 * tabelas à instituição do contexto, então nem um filtro esquecido aqui vaza dado.
 */
const PARTICIPANT_UNION_SQL = `
  SELECT p."userId" AS "userId"
    FROM user_tenant_profiles p
   WHERE p."tenantId" = $1::uuid
     AND p."deletedAt" IS NULL
     AND p.status <> 'REMOVED'
  UNION
  SELECT r."userId" AS "userId"
    FROM registrations r
   WHERE r."tenantId" = $1::uuid
     AND r."deletedAt" IS NULL
`;

export interface ParticipantListEntry {
  userId: string;
  name: string;
  /** Já mascarado para a lista — a ficha mostra o endereço completo. */
  emailMasked: string;
  email: string;
  image: string | null;
  origin: ParticipantOrigin;
  /** Eventos distintos com inscrição. */
  events: number;
  confirmed: number;
  attended: number;
  /** Eventos distintos com presença registrada. */
  attendedEvents: number;
  visits: number;
  minutes: number;
  certificates: number;
  cards: number;
  xp: number;
  rate: AttendanceRate;
  engagement: readonly EngagementTag[];
  lastActivityAt: Date | null;
}

export interface ParticipantListFilters {
  query?: string;
  eventId?: string;
  onlyWithCertificate?: boolean;
  onlyAttended?: boolean;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  O RECORTE DA PROJEÇÃO (FASE 77 · fatia 2)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Até esta fase, `eventId` filtrava QUEM APARECE (um `EXISTS` sobre inscrição) e
 *  as CTEs agregadas continuavam somando a instituição inteira. O CSV "do evento"
 *  entregava as pessoas do evento com a vida delas na instituição: o organizador
 *  lia "Visitas: 12" achando que eram do evento, e eram do histórico todo.
 *
 *  O defeito não era do filtro, era da PROJEÇÃO — e é por isso que ele é consertado
 *  no SQL, e não na tela. Com o evento informado, TODA agregação que mede um fato
 *  de evento (`registrations`, `attendances`, `certificates`, `user_cards`,
 *  `xp_transactions`) recebe o mesmo recorte.
 *
 *  O que continua sendo da PESSOA — e por isso NÃO sai das CTEs recortadas:
 *   • `events`/`attendedEvents`/`engagement`: "quantos eventos esta pessoa tem" é
 *     uma pergunta sobre a pessoa. Recortá-la pelo evento daria 1 para todo mundo
 *     e chamaria de "novo" quem participa há anos.
 *
 *  A carga desses três é feita em UMA consulta por página, e só quando há evento —
 *  o diretório sem filtro continua com o SQL de antes, com os mesmos números.
 */

interface RosterRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  tenantId: string | null;
  events: bigint | number;
  confirmed: bigint | number;
  attended: bigint | number;
  attendedEvents: bigint | number;
  visits: bigint | number;
  minutes: bigint | number;
  certificates: bigint | number;
  cards: bigint | number;
  xp: bigint | number;
  lastActivityAt: Date | null;
}

/** O que é da PESSOA, carregado fora do recorte do evento. */
interface PersonFactsRow {
  userId: string;
  events: bigint | number;
  attendedEvents: bigint | number;
  visits: bigint | number;
  minutes: bigint | number;
  certificates: bigint | number;
  cards: bigint | number;
  xp: bigint | number;
}

/** O driver devolve `bigint` em `count`/`sum`: converter aqui, uma vez só. */
function toNumber(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'bigint' ? Number(value) : value;
}

function buildFilters(input: { tenantId: string } & ParticipantListFilters): {
  where: string;
  params: unknown[];
  /** O `$n` do evento, quando há — as CTEs usam o MESMO parâmetro. */
  eventParam: string | null;
} {
  const params: unknown[] = [input.tenantId];
  const clauses: string[] = [];
  let eventParam: string | null = null;

  if (input.query?.trim()) {
    params.push(`%${input.query.trim()}%`);
    clauses.push(`(person.name ILIKE $${params.length} OR person.email ILIKE $${params.length})`);
  }

  if (input.eventId) {
    params.push(input.eventId);
    eventParam = `$${params.length}`;
    clauses.push(`EXISTS (
      SELECT 1 FROM registrations fr
       WHERE fr."tenantId" = $1::uuid AND fr."userId" = people."userId"
         AND fr."eventId" = ${eventParam}::uuid AND fr."deletedAt" IS NULL
    )`);
  }

  if (input.onlyWithCertificate) clauses.push(`COALESCE(cert.certificates, 0) > 0`);
  if (input.onlyAttended) clauses.push(`COALESCE(att.visits, 0) > 0`);

  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params, eventParam };
}

/**
 * O pedaço de `WHERE` que faz uma tabela respeitar o EVENTO.
 *
 * É a peça que faltava: sem ela as CTEs somavam a instituição inteira e o recorte
 * ficava só no `EXISTS` de quem aparece. Com ela, "Visitas", "Minutos",
 * "Certificados", "Cartas" e "XP" passam a ser do evento.
 */
function eventScope(eventParam: string | null, alias: string): string {
  return eventParam ? `AND ${alias}."eventId" = ${eventParam}::uuid` : '';
}

/**
 * O que é da PESSOA, para a página que está sendo exibida.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UMA CONSULTA SEPARADA (E SÓ QUANDO HÁ EVENTO)
 * ─────────────────────────────────────────────────────────────────────────────
 *  As CTEs da consulta principal passam a respeitar o evento, e isso é o conserto
 *  do recorte. Mas três campos NÃO são do evento: quantos eventos a pessoa tem,
 *  em quantos ela compareceu e os rótulos de engajamento. Recalculá-los do recorte
 *  diria a um veterano que ele é novo na casa — e a tela tem uma coluna chamada
 *  "Eventos", que passaria a valer 1 para todo mundo.
 *
 *  Então eles são lidos FORA do recorte, com os ids da página (no máximo 100) e em
 *  uma consulta só. O diretório sem filtro de evento não paga nada: sem evento, a
 *  consulta principal já é a da instituição e estes números vêm dela.
 */
async function loadPersonFacts(
  tx: TxClient,
  tenantId: string,
  userIds: readonly string[],
): Promise<Map<string, PersonFactsRow>> {
  if (userIds.length === 0) return new Map();

  /**
   * Os ids vão como PARÂMETROS posicionais, e não interpolados: eles vêm da própria
   * consulta anterior, mas a regra da casa é não montar SQL com valor de dado.
   */
  const values = userIds.map((_, index) => `($${index + 2}::uuid)`).join(', ');
  const inIds = `IN (SELECT "userId" FROM ids)`;

  const rows = await tx.$queryRawUnsafe<PersonFactsRow[]>(
    `
    WITH ids("userId") AS (VALUES ${values}),
    reg AS (
      SELECT r."userId" AS uid, count(DISTINCT r."eventId") AS events
        FROM registrations r
       WHERE r."tenantId" = $1::uuid AND r."deletedAt" IS NULL AND r."userId" ${inIds}
       GROUP BY r."userId"
    ),
    att AS (
      SELECT a."userId" AS uid,
             count(*) AS visits,
             count(DISTINCT a."eventId") AS "attendedEvents",
             COALESCE(sum(COALESCE(a."minutesAttended", 0)), 0) AS minutes
        FROM attendances a
       WHERE a."tenantId" = $1::uuid AND a."userId" ${inIds}
       GROUP BY a."userId"
    ),
    cert AS (
      SELECT "userId" AS uid, count(*) AS certificates
        FROM certificates
       WHERE "tenantId" = $1::uuid AND status = 'ISSUED' AND "userId" ${inIds}
       GROUP BY "userId"
    ),
    cards AS (
      SELECT "userId" AS uid, COALESCE(sum(quantity), 0) AS cards
        FROM user_cards
       WHERE "tenantId" = $1::uuid AND "userId" ${inIds}
       GROUP BY "userId"
    )
    SELECT ids."userId" AS "userId",
           COALESCE(reg.events, 0) AS events,
           COALESCE(att."attendedEvents", 0) AS "attendedEvents",
           COALESCE(att.visits, 0) AS visits,
           COALESCE(att.minutes, 0) AS minutes,
           COALESCE(cert.certificates, 0) AS certificates,
           COALESCE(cards.cards, 0) AS cards,
           COALESCE(xp."totalXp", 0) AS xp
      FROM ids
      LEFT JOIN reg ON reg.uid = ids."userId"
      LEFT JOIN att ON att.uid = ids."userId"
      LEFT JOIN cert ON cert.uid = ids."userId"
      LEFT JOIN cards ON cards.uid = ids."userId"
      LEFT JOIN user_xp_profiles xp
             ON xp."userId" = ids."userId" AND xp."tenantId" = $1::uuid
    `,
    tenantId,
    ...userIds,
  );

  return new Map(rows.map((row) => [row.userId, row]));
}

/**
 * Lista paginada do diretório da instituição.
 *
 * A ordenação é por NOME e depois por id: sem o desempate por id, duas pessoas
 * homônimas trocam de lugar entre páginas e uma delas aparece duas vezes (o mesmo
 * cuidado que a reordenação de blocos da FASE 17 toma ao reescrever a ordem).
 */
export async function listParticipants(
  input: {
    tenantId: string;
    page?: number;
    pageSize?: number;
  } & ParticipantListFilters,
): Promise<
  ParticipantResult<{
    entries: ParticipantListEntry[];
    page: ParticipantPage;
    truncated: boolean;
  }>
> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const filters = buildFilters(input);

      /** A partir daqui os parâmetros são posicionais e o número já está avançado. */
      const countRows = await tx.$queryRawUnsafe<{ total: bigint | number }[]>(
        `
        WITH people AS (${PARTICIPANT_UNION_SQL}),
        cert AS (
          SELECT "userId" AS uid, count(*) AS certificates
            FROM certificates
           WHERE "tenantId" = $1::uuid AND status = 'ISSUED'
             ${eventScope(filters.eventParam, 'certificates')}
           GROUP BY "userId"
        ),
        att AS (
          SELECT "userId" AS uid, count(*) AS visits
            FROM attendances
           WHERE "tenantId" = $1::uuid
             ${eventScope(filters.eventParam, 'attendances')}
           GROUP BY "userId"
        )
        SELECT count(*) AS total
          FROM people
          JOIN "user" person ON person.id = people."userId"
          LEFT JOIN cert ON cert.uid = people."userId"
          LEFT JOIN att ON att.uid = people."userId"
          ${filters.where}
        `,
        ...filters.params,
      );

      const total = toNumber(countRows[0]?.total ?? 0);
      const page = resolveParticipantPage({
        page: input.page,
        pageSize: input.pageSize,
        total: Math.min(total, PARTICIPANT_LIMIT),
      });

      /**
       * Com o evento, o XP do recorte vem do LIVRO-RAZÃO (`xp_transactions.eventId`),
       * porque `user_xp_profiles.totalXp` é um acumulado da instituição e não tem
       * como ser recortado. Sem evento, a leitura é a de sempre (o perfil), e o
       * número do diretório não muda.
       *
       * A lista de CTEs é montada por PARTES e juntada com vírgula: escrever o
       * `WITH` como texto corrido deixava uma vírgula sobrando quando o XP recortado
       * não existia — e o PostgreSQL recusa a consulta inteira (erro de sintaxe, não
       * de dado).
       */
      const ctes = [
        `people AS (${PARTICIPANT_UNION_SQL})`,
        `reg AS (
           SELECT r."userId" AS uid,
                  count(DISTINCT r."eventId") AS events,
                  count(*) FILTER (WHERE r.status IN ('CONFIRMED', 'ATTENDED')) AS confirmed,
                  count(*) FILTER (WHERE r.status = 'ATTENDED') AS attended
             FROM registrations r
            WHERE r."tenantId" = $1::uuid AND r."deletedAt" IS NULL
              ${eventScope(filters.eventParam, 'r')}
            GROUP BY r."userId"
         )`,
        `att AS (
           SELECT a."userId" AS uid,
                  count(*) AS visits,
                  count(DISTINCT a."eventId") AS "attendedEvents",
                  COALESCE(sum(COALESCE(a."minutesAttended", 0)), 0) AS minutes,
                  max(a."checkedInAt") AS "lastActivityAt"
             FROM attendances a
            WHERE a."tenantId" = $1::uuid
              ${eventScope(filters.eventParam, 'a')}
            GROUP BY a."userId"
         )`,
        `cert AS (
           SELECT "userId" AS uid, count(*) AS certificates
             FROM certificates
            WHERE "tenantId" = $1::uuid AND status = 'ISSUED'
              ${eventScope(filters.eventParam, 'certificates')}
            GROUP BY "userId"
         )`,
        `cards AS (
           SELECT "userId" AS uid, COALESCE(sum(quantity), 0) AS cards
             FROM user_cards
            WHERE "tenantId" = $1::uuid
              ${eventScope(filters.eventParam, 'user_cards')}
            GROUP BY "userId"
         )`,
        ...(filters.eventParam
          ? [
              `xp AS (
                 SELECT t."userId" AS uid, COALESCE(sum(t.amount), 0) AS "totalXp"
                   FROM xp_transactions t
                  WHERE t."tenantId" = $1::uuid AND t."eventId" = ${filters.eventParam}::uuid
                  GROUP BY t."userId"
               )`,
            ]
          : []),
      ];

      const xpJoin = filters.eventParam
        ? `LEFT JOIN xp ON xp.uid = people."userId"`
        : `LEFT JOIN user_xp_profiles xp
                 ON xp."userId" = people."userId" AND xp."tenantId" = $1::uuid`;

      const rows = await tx.$queryRawUnsafe<RosterRow[]>(
        `
        WITH ${ctes.join(',\n')}
        SELECT people."userId" AS "userId",
               person.name AS name,
               person.email AS email,
               person.image AS image,
               profile."tenantId" AS "tenantId",
               COALESCE(reg.events, 0) AS events,
               COALESCE(reg.confirmed, 0) AS confirmed,
               COALESCE(reg.attended, 0) AS attended,
               COALESCE(att."attendedEvents", 0) AS "attendedEvents",
               COALESCE(att.visits, 0) AS visits,
               COALESCE(att.minutes, 0) AS minutes,
               COALESCE(cert.certificates, 0) AS certificates,
               COALESCE(cards.cards, 0) AS cards,
               COALESCE(xp."totalXp", 0) AS xp,
               att."lastActivityAt" AS "lastActivityAt"
          FROM people
          JOIN "user" person ON person.id = people."userId"
          LEFT JOIN reg ON reg.uid = people."userId"
          LEFT JOIN att ON att.uid = people."userId"
          LEFT JOIN cert ON cert.uid = people."userId"
          LEFT JOIN cards ON cards.uid = people."userId"
          ${xpJoin}
          LEFT JOIN user_tenant_profiles profile
                 ON profile."userId" = people."userId" AND profile."tenantId" = $1::uuid
          ${filters.where}
         ORDER BY lower(person.name) ASC, people."userId" ASC
         LIMIT $${filters.params.length + 1} OFFSET $${filters.params.length + 2}
        `,
        ...filters.params,
        page.pageSize,
        page.skip,
      );

      /**
       * ───────────────────────────────────────────────────────────────────────────
       *  O QUE É DA PESSOA NÃO É RECORTADO PELO EVENTO
       * ───────────────────────────────────────────────────────────────────────────
       *  `events`, `attendedEvents` e os rótulos de engajamento respondem "quem é
       *  esta pessoa na instituição". Passá-los pelo recorte daria 1 evento para
       *  todo mundo e chamaria de "Primeira participação" quem está na casa desde a
       *  primeira edição.
       *
       *  A leitura é UMA consulta, e só acontece quando há evento: o diretório sem
       *  filtro continua com a mesma consulta (e os mesmos números) de antes.
       */
      const personFacts = filters.eventParam
        ? await loadPersonFacts(tx, input.tenantId, rows.map((row) => row.userId))
        : new Map<string, PersonFactsRow>();

      const entries: ParticipantListEntry[] = rows.map((row) => {
        const confirmed = toNumber(row.confirmed);
        const attended = toNumber(row.attended);
        const minutes = toNumber(row.minutes);
        const visits = toNumber(row.visits);
        const certificates = toNumber(row.certificates);
        const cards = toNumber(row.cards);

        /** Recortado pelo evento, quando há um; a vida na instituição, quando não há. */
        const facts = personFacts.get(row.userId);
        const events = facts ? toNumber(facts.events) : toNumber(row.events);
        const attendedEvents = facts ? toNumber(facts.attendedEvents) : toNumber(row.attendedEvents);
        const engagement = facts
          ? engagementOf({
              events,
              visits: toNumber(facts.visits),
              minutes: toNumber(facts.minutes),
              certificates: toNumber(facts.certificates),
              cards: toNumber(facts.cards),
              xp: toNumber(facts.xp),
            })
          : engagementOf({ events, visits, minutes, certificates, cards, xp: toNumber(row.xp) });

        return {
          userId: row.userId,
          name: row.name,
          email: row.email,
          emailMasked: maskEmail(row.email),
          image: row.image,
          origin: row.tenantId ? 'MEMBERSHIP' : 'REGISTRATION',
          events,
          confirmed,
          attended,
          attendedEvents,
          visits,
          minutes,
          certificates,
          cards,
          xp: toNumber(row.xp),
          rate: attendanceRate({ confirmed, attended }),
          engagement,
          lastActivityAt: row.lastActivityAt,
        };
      });

      return {
        ok: true as const,
        entries,
        page: { ...page, total },
        /**
         * O diretório PARA no teto (`PARTICIPANT_LIMIT`) em vez de tentar devolver
         * tudo: quem exporta usa o CSV, que tem o próprio limite e o próprio aviso.
         */
        truncated: total > PARTICIPANT_LIMIT,
      };
    });
  } catch (error) {
    logger.error(`[participants] falha ao listar participantes: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível carregar os participantes.' };
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Exportação (CSV)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * As colunas do arquivo do DIRETÓRIO (a instituição inteira).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A COLUNA E A CÉLULA SÃO A MESMA DECLARAÇÃO (FASE 77 · fatia 2)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Antes o cabeçalho era uma lista e a linha era OUTRA lista, na mesma ordem por
 *  convenção. Quando o arquivo passou a ter duas formas (instituição × evento), a
 *  convenção deixaria de ser suficiente: bastava acrescentar uma coluna de um lado
 *  para o CSV inteiro sair deslocado. Aqui cada coluna declara o rótulo E como o
 *  valor sai, e o cabeçalho é derivado — desalinhar deixa de ser possível.
 */
type ParticipantCsvKey =
  | 'name'
  | 'email'
  | 'origin'
  | 'events'
  | 'confirmed'
  | 'attended'
  | 'attendedEvents'
  | 'visits'
  | 'minutes'
  | 'rate'
  | 'certificates'
  | 'cards'
  | 'xp'
  | 'engagement'
  | 'lastActivity';

interface ParticipantCsvColumn {
  key: ParticipantCsvKey;
  label: string;
}

const PARTICIPANT_CSV_COLUMNS: readonly ParticipantCsvColumn[] = Object.freeze([
  { key: 'name', label: 'Nome' },
  { key: 'email', label: 'E-mail' },
  { key: 'origin', label: 'Origem' },
  { key: 'events', label: 'Eventos' },
  { key: 'confirmed', label: 'Inscrições confirmadas' },
  { key: 'attended', label: 'Presenças' },
  { key: 'attendedEvents', label: 'Eventos com presença' },
  { key: 'visits', label: 'Visitas' },
  { key: 'minutes', label: 'Minutos' },
  { key: 'rate', label: 'Comparecimento (%)' },
  { key: 'certificates', label: 'Certificados' },
  { key: 'cards', label: 'Cartas' },
  { key: 'xp', label: 'XP' },
  { key: 'engagement', label: 'Rótulos' },
  { key: 'lastActivity', label: 'Última presença' },
]);

/**
 * O que NÃO entra no arquivo do EVENTO — e por quê.
 *
 *  • `Eventos` e `Eventos com presença`: recortados pelo evento, valeriam 1 (ou 0)
 *    para todo mundo. Um número que não varia não é informação: é a coluna dizendo
 *    "esta pessoa está neste evento", o que a linha inteira já diz.
 *  • `Rótulos`: engajamento é classificação da PESSOA na instituição (veterano,
 *    assíduo, colecionador). Calculá-lo do recorte chamaria de "Primeira
 *    participação" quem está na casa há anos — e a decisão desta fatia é que o que
 *    não pode ser recortado SAI do arquivo recortado, em vez de mudar de sentido.
 *
 * As demais colunas FICAM, agora com o número do evento: inscrições confirmadas,
 * presenças, visitas, minutos, comparecimento, certificados (têm `eventId`), cartas
 * (têm `eventId`, nulo quando a carta é da instituição) e XP (livro-razão com
 * `eventId`).
 */
const EVENT_ONLY_EXCLUDED: readonly ParticipantCsvKey[] = Object.freeze([
  'events',
  'attendedEvents',
  'engagement',
]);

const PARTICIPANT_EVENT_CSV_COLUMNS: readonly ParticipantCsvColumn[] = Object.freeze(
  PARTICIPANT_CSV_COLUMNS.filter((column) => !EVENT_ONLY_EXCLUDED.includes(column.key)),
);

/** Cabeçalho do arquivo do diretório — a MESMA ordem das colunas montadas abaixo. */
export const PARTICIPANT_CSV_HEADER = Object.freeze(
  PARTICIPANT_CSV_COLUMNS.map((column) => column.label),
);

/** Cabeçalho do arquivo do EVENTO — sem as colunas que não têm recorte. */
export const PARTICIPANT_EVENT_CSV_HEADER = Object.freeze(
  PARTICIPANT_EVENT_CSV_COLUMNS.map((column) => column.label),
);

/** O valor de UMA célula. O `switch` é exaustivo: coluna nova não compila sem valor. */
function participantCsvValue(
  key: ParticipantCsvKey,
  entry: ParticipantListEntry,
  timezone: string,
): CsvValue {
  switch (key) {
    case 'name':
      return entry.name;
    case 'email':
      return entry.email;
    case 'origin':
      return PARTICIPANT_ORIGIN_LABELS[entry.origin];
    case 'events':
      return entry.events;
    case 'confirmed':
      return entry.confirmed;
    case 'attended':
      return entry.attended;
    case 'attendedEvents':
      return entry.attendedEvents;
    case 'visits':
      return entry.visits;
    case 'minutes':
      return entry.minutes;
    case 'rate':
      return entry.rate.percent;
    case 'certificates':
      return entry.certificates;
    case 'cards':
      return entry.cards;
    case 'xp':
      return entry.xp;
    case 'engagement':
      return entry.engagement.map((tag) => ENGAGEMENT_LABELS[tag]).join(' · ');
    case 'lastActivity':
      return entry.lastActivityAt
        ? instantToZonedWallTime(entry.lastActivityAt, timezone).replace('T', ' ')
        : null;
  }
}

/**
 * Monta as LINHAS do diretório para exportação (FASE 49).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO VIROU COLETA, E NÃO "EXPORTAÇÃO"
 * ─────────────────────────────────────────────────────────────────────────────
 *  Até a FASE 48 esta função gerava o arquivo inteiro e o devolvia para a rota
 *  baixar. A FASE 49 precisa de duas coisas que só existem com o PEDIDO no banco: a
 *  marca d'água (autor, instituição, filtros e prazo) e a conferência de validade
 *  no download. Então o serviço de exportação passou a ORQUESTRAR, e aqui ficou o
 *  que é deste módulo: quais linhas, em que ordem, com que recorte.
 *
 *  A ORDEM DAS COLUNAS É CONTRATO: quem importa a planilha o faz por posição. A
 *  coluna da marca d'água entra depois de todas (em `buildWatermarkedCsv`), nunca
 *  no meio. E a FORMA do arquivo depende do recorte: com evento, saem as colunas
 *  que não têm recorte por evento (ver `EVENT_ONLY_EXCLUDED`) — o arquivo do evento
 *  não pode ter a mesma cara do arquivo da instituição, senão o organizador lê um
 *  total global achando que é do evento.
 */
export async function collectParticipantExportRows(input: {
  tenantId: string;
  filters?: ParticipantListFilters;
}): Promise<
  ParticipantResult<{ header: readonly string[]; rows: CsvValue[][]; timezone: string }>
> {
  const listing = await listParticipants({
    tenantId: input.tenantId,
    page: 1,
    pageSize: MAX_PARTICIPANT_PAGE_SIZE,
    ...input.filters,
  });

  if (!listing.ok) return listing;

  try {
    return await withTenant(input.tenantId, async (tx) => {
      const tenant = await tx.tenant.findUniqueOrThrow({
        where: { id: input.tenantId },
        select: { timezone: true },
      });

      const collected: ParticipantListEntry[] = [...listing.entries];
      let page = 2;

      while (listing.page.total > collected.length) {
        if (collected.length >= CSV_MAX_ROWS) break;

        const next = await listParticipants({
          tenantId: input.tenantId,
          page,
          pageSize: MAX_PARTICIPANT_PAGE_SIZE,
          ...input.filters,
        });

        if (!next.ok || next.entries.length === 0) break;

        collected.push(...next.entries);
        page += 1;
      }

      if (collected.length > CSV_MAX_ROWS) {
        collected.length = CSV_MAX_ROWS;
      }

      /** O recorte decide a FORMA do arquivo, e não só o conteúdo das células. */
      const columns = input.filters?.eventId ? PARTICIPANT_EVENT_CSV_COLUMNS : PARTICIPANT_CSV_COLUMNS;

      const rows: CsvValue[][] = collected.map((entry) =>
        columns.map((column) => participantCsvValue(column.key, entry, tenant.timezone)),
      );

      return {
        ok: true as const,
        header: columns.map((column) => column.label),
        rows,
        timezone: tenant.timezone,
      };
    });
  } catch (error) {
    logger.error(`[participants] falha ao montar a exportação: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível exportar a lista.' };
  }
}

/**
 * Filtros do diretório em texto, para a linha de procedência do arquivo.
 *
 * O título do evento (e não o id) porque quem lê o arquivo daqui a um ano precisa
 * reconhecer o recorte — e o id não diz nada a ninguém.
 */
export async function participantFiltersLabel(
  tenantId: string,
  filters: Record<string, string | boolean | undefined>,
): Promise<string | null> {
  const entries: { label: string; value: string }[] = [];

  if (typeof filters.query === 'string' && filters.query.length > 0) {
    entries.push({ label: EXPORT_FILTER_LABELS.query ?? 'Busca', value: filters.query });
  }

  if (typeof filters.eventId === 'string' && filters.eventId.length > 0) {
    const title = await withTenant(tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: filters.eventId as string, tenantId },
        select: { title: true },
      });

      return event?.title ?? null;
    });

    entries.push({ label: EXPORT_FILTER_LABELS.eventId ?? 'Evento', value: title ?? String(filters.eventId) });
  }

  if (filters.onlyWithCertificate === true) {
    entries.push({ label: EXPORT_FILTER_LABELS.onlyWithCertificate ?? 'Só com certificado', value: 'sim' });
  }

  if (filters.onlyAttended === true) {
    entries.push({ label: EXPORT_FILTER_LABELS.onlyAttended ?? 'Só quem compareceu', value: 'sim' });
  }

  return exportFiltersLine(entries);
}
//  A ficha (visão 360)
// ───────────────────────────────────────────────────────────────────────────────
export interface ParticipantProfile {
  userId: string;
  name: string;
  email: string;
  emailMasked: string;
  image: string | null;
  origin: ParticipantOrigin;
  /** Vínculo na instituição, quando existe. */
  profile: {
    status: string;
    joinedAt: Date | null;
    jobTitle: string | null;
    department: string | null;
  } | null;
  /** Consentimento de perfil público (ele decide o que aparece no resultado). */
  isPublicProfile: boolean;
  registeredAt: Date | null;
  totals: {
    events: number;
    confirmed: number;
    attended: number;
    attendedEvents: number;
    visits: number;
    minutes: number;
    averageMinutes: number | null;
    certificates: number;
    cards: number;
    xp: number;
    level: number;
    /** Quantos lançamentos de XP a pessoa tem (a ficha lista só os recentes). */
    xpEntries: number;
    messages: number;
    unreadMessages: number;
    emails: number;
    rate: AttendanceRate;
    coverage: number | null;
    /** Eventos COM PRESENÇA em que a pessoa tem certificado emitido (≤ attendedEvents). */
    certifiedAttendedEvents: number;
  };
  engagement: readonly EngagementTag[];
  /** Eventos, com a presença e os minutos da pessoa em cada um. */
  events: readonly {
    eventId: string;
    title: string;
    slug: string;
    startsAt: Date;
    endsAt: Date;
    status: string;
    /** `null` = inscrição no evento; preenchido = inscrição numa atividade. */
    activityTitle: string | null;
    registrationStatus: string;
    registeredAt: Date;
    checkedInAt: Date | null;
    visits: number;
    minutes: number;
  }[];
  certificates: readonly {
    id: string;
    kind: string;
    status: string;
    title: string;
    validationCode: string;
    workloadMinutes: number | null;
    issuedAt: Date | null;
    eventTitle: string | null;
    activityTitle: string | null;
  }[];
  cards: readonly {
    id: string;
    templateId: string;
    name: string;
    rarity: string;
    quantity: number;
    isFoil: boolean;
    grantedAt: Date;
    eventTitle: string | null;
  }[];
  xpRecent: readonly { id: string; amount: number; source: string; reason: string | null; createdAt: Date }[];
  messages: readonly {
    id: string;
    subject: string;
    body: string;
    sentAt: Date;
    readAt: Date | null;
    eventTitle: string | null;
    sentByName: string | null;
    /**
     * A RESPOSTA DA PESSOA (FASE 56 · dívida E45): `replyCount = 0` é "a instituição
     * falou e não ouviu" — e é essa a informação que a ficha precisa dar.
     */
    replyCount: number;
    lastReplyAt: Date | null;
  }[];
  emails: readonly {
    id: string;
    to: string;
    template: string;
    subject: string;
    status: string;
    sentAt: Date | null;
    createdAt: Date;
    error: string | null;
  }[];
}

/**
 * Ficha completa de UMA pessoa na instituição.
 *
 * A pessoa precisa pertencer à instituição pela MESMA união do diretório: sem isso,
 * alguém com o `userId` na mão poderia abrir a ficha de uma pessoa de fora — e a RLS
 * não barraria, porque o `user` é global (a policy protege as tabelas com `tenantId`,
 * e a pessoa em si não tem uma).
 */
export async function getParticipantProfile(input: {
  tenantId: string;
  userId: string;
  actorId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<ParticipantResult<{ profile: ParticipantProfile }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const belongs = await tx.$queryRawUnsafe<{ userId: string }[]>(
        `SELECT "userId" FROM (${PARTICIPANT_UNION_SQL}) AS people WHERE "userId" = $2::uuid LIMIT 1`,
        input.tenantId,
        input.userId,
      );

      if (belongs.length === 0) {
        return {
          ok: false as const,
          code: 'NOT_FOUND' as const,
          message: 'Esta pessoa não participa desta instituição.',
        };
      }

      const [
        person,
        profile,
        registrations,
        attendanceTotals,
        attendanceByEvent,
        certificates,
        cards,
        xpProfile,
        xpRows,
        messages,
        emails,
        xpEntries,
      ] = await Promise.all([
        tx.user.findUniqueOrThrow({
          where: { id: input.userId },
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            isPublicProfile: true,
            createdAt: true,
          },
        }),
        tx.userTenantProfile.findFirst({
          where: { tenantId: input.tenantId, userId: input.userId },
          select: { status: true, joinedAt: true, jobTitle: true, department: true },
        }),
        tx.registration.findMany({
          where: { tenantId: input.tenantId, userId: input.userId, deletedAt: null },
          orderBy: [{ createdAt: 'desc' }],
          select: {
            id: true,
            status: true,
            checkedInAt: true,
            createdAt: true,
            eventId: true,
            activityId: true,
            event: { select: { id: true, title: true, slug: true, startsAt: true, endsAt: true, status: true } },
            activity: { select: { title: true } },
          },
        }),
        tx.attendance.aggregate({
          where: { tenantId: input.tenantId, userId: input.userId },
          _count: { _all: true },
          _sum: { minutesAttended: true },
        }),
        tx.attendance.groupBy({
          by: ['eventId'],
          where: { tenantId: input.tenantId, userId: input.userId },
          _count: { _all: true },
          _sum: { minutesAttended: true },
        }),
        tx.certificate.findMany({
          where: { tenantId: input.tenantId, userId: input.userId },
          orderBy: [{ issuedAt: 'desc' }],
          select: {
            id: true,
            kind: true,
            status: true,
            title: true,
            validationCode: true,
            workloadMinutes: true,
            issuedAt: true,
            eventId: true,
            event: { select: { title: true } },
            activity: { select: { title: true } },
          },
        }),
        tx.userCard.findMany({
          where: { tenantId: input.tenantId, userId: input.userId },
          orderBy: [{ grantedAt: 'desc' }],
          select: {
            id: true,
            quantity: true,
            isFoil: true,
            grantedAt: true,
            cardTemplateId: true,
            cardTemplate: { select: { name: true, rarity: true } },
            event: { select: { title: true } },
          },
        }),
        tx.userXpProfile.findFirst({
          where: { tenantId: input.tenantId, userId: input.userId },
          select: { totalXp: true, level: true },
        }),
        tx.xpTransaction.findMany({
          where: { tenantId: input.tenantId, userId: input.userId },
          orderBy: [{ createdAt: 'desc' }],
          take: 15,
          select: { id: true, amount: true, source: true, reason: true, createdAt: true },
        }),
        tx.participantMessage.findMany({
          /**
           * Só os RECADOS (as respostas vivem dentro da conversa) — e cada um traz a
           * contagem de respostas da pessoa, que é o indicador "respondeu" da ficha
           * (FASE 56 · dívida E45).
           */
          where: { tenantId: input.tenantId, userId: input.userId, parentId: null },
          orderBy: [{ sentAt: 'desc' }],
          take: 50,
          select: {
            id: true,
            subject: true,
            body: true,
            sentAt: true,
            readAt: true,
            event: { select: { title: true } },
            sentBy: { select: { name: true } },
            replies: {
              where: { direction: 'INBOUND' },
              orderBy: { sentAt: 'desc' },
              select: { sentAt: true },
            },
          },
        }),
        tx.emailMessage.findMany({
          where: { tenantId: input.tenantId, toUserId: input.userId },
          orderBy: [{ createdAt: 'desc' }],
          take: 50,
          select: {
            id: true,
            to: true,
            template: true,
            subject: true,
            status: true,
            sentAt: true,
            createdAt: true,
            error: true,
          },
        }),
        /** A ficha mostra os 8 mais recentes e ANUNCIA quantos existem (o que a tela esconde, ela diz). */
        tx.xpTransaction.count({ where: { tenantId: input.tenantId, userId: input.userId } }),
      ]);

      /**
       * A LEITURA ENTRA NA TRILHA — e entra aqui, depois de confirmar que a pessoa é
       * da instituição: registrar o acesso de quem tentou abrir ficha alheia também
       * é informação, mas não pode virar a resposta para um `userId` de fora.
       */
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'READ',
          entityType: 'participant',
          entityId: input.userId,
          changes: { ficha: { from: null, to: `${person.name} (${maskEmail(person.email)})` } },
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
        tx,
      );

      const visits = attendanceTotals._count._all;
      const minutes = attendanceTotals._sum.minutesAttended ?? 0;
      const confirmed = registrations.filter(
        (row) => row.status === 'CONFIRMED' || row.status === 'ATTENDED',
      ).length;
      const attended = registrations.filter((row) => row.status === 'ATTENDED').length;
      const issuedCertificates = certificates.filter((row) => row.status === 'ISSUED').length;
      const events = new Set(registrations.map((row) => row.eventId)).size;
      const cardCount = cards.reduce((total, row) => total + row.quantity, 0);
      const minutesByEvent = new Map(
        attendanceByEvent.map((row) => [
          row.eventId,
          {
            visits: row._count._all,
            minutes: row._sum.minutesAttended ?? 0,
          },
        ]),
      );

      return {
        ok: true as const,
        profile: {
          userId: person.id,
          name: person.name,
          email: person.email,
          emailMasked: maskEmail(person.email),
          image: person.image,
          origin: profile ? 'MEMBERSHIP' : 'REGISTRATION',
          profile: profile
            ? {
                status: profile.status,
                joinedAt: profile.joinedAt,
                jobTitle: profile.jobTitle,
                department: profile.department,
              }
            : null,
          isPublicProfile: person.isPublicProfile,
          registeredAt: registrations.at(-1)?.createdAt ?? person.createdAt,
          totals: {
            events,
            confirmed,
            attended,
            attendedEvents: attendanceByEvent.length,
            visits,
            minutes,
            averageMinutes: averageMinutesPerVisit({ minutes, visits }),
            certificates: issuedCertificates,
            cards: cardCount,
            xp: xpProfile?.totalXp ?? 0,
            level: xpProfile?.level ?? 1,
            xpEntries,
            messages: messages.length,
            unreadMessages: messages.filter((row) => row.readAt === null).length,
            emails: emails.length,
            rate: attendanceRate({ confirmed, attended }),
            coverage: certificateCoverage({ certificates: issuedCertificates, attendedEvents: attendanceByEvent.length }),
            certifiedAttendedEvents: new Set(
              certificates
                .filter(
                  (row) =>
                    row.status === 'ISSUED' &&
                    row.eventId !== null &&
                    attendanceByEvent.some((attended) => attended.eventId === row.eventId),
                )
                .map((row) => row.eventId),
            ).size,
          },
          engagement: engagementOf({
            events,
            visits,
            minutes,
            certificates: issuedCertificates,
            cards: cardCount,
            xp: xpProfile?.totalXp ?? 0,
          }),
          events: registrations.map((row) => {
            const perEvent = minutesByEvent.get(row.eventId);

            return {
              eventId: row.event.id,
              title: row.event.title,
              slug: row.event.slug,
              startsAt: row.event.startsAt,
              endsAt: row.event.endsAt,
              status: row.event.status,
              activityTitle: row.activity?.title ?? null,
              registrationStatus: row.status,
              registeredAt: row.createdAt,
              checkedInAt: row.checkedInAt,
              visits: row.activityId === null ? (perEvent?.visits ?? 0) : 0,
              /**
               * Os minutos são da PESSOA no EVENTO (todas as atividades), não da
               * linha da inscrição: é assim que o certificado e o sorteio contam
               * (ADR-150), e a ficha não pode contar diferente deles.
               */
              minutes: perEvent?.minutes ?? 0,
            };
          }),
          certificates: certificates.map((row) => ({
            id: row.id,
            kind: row.kind,
            status: row.status,
            title: row.title,
            validationCode: row.validationCode,
            workloadMinutes: row.workloadMinutes,
            issuedAt: row.issuedAt,
            eventTitle: row.event?.title ?? null,
            activityTitle: row.activity?.title ?? null,
          })),
          cards: cards.map((row) => ({
            id: row.id,
            templateId: row.cardTemplateId,
            name: row.cardTemplate.name,
            rarity: row.cardTemplate.rarity,
            quantity: row.quantity,
            isFoil: row.isFoil,
            grantedAt: row.grantedAt,
            eventTitle: row.event?.title ?? null,
          })),
          xpRecent: xpRows,
          messages: messages.map((row) => ({
            id: row.id,
            subject: row.subject,
            body: row.body,
            sentAt: row.sentAt,
            readAt: row.readAt,
            eventTitle: row.event?.title ?? null,
            sentByName: row.sentBy?.name ?? null,
            /** Já vêm em ordem decrescente: a primeira é a resposta mais recente. */
            replyCount: row.replies.length,
            lastReplyAt: row.replies[0]?.sentAt ?? null,
          })),
          emails: emails.map((row) => ({
            id: row.id,
            to: row.to,
            template: row.template,
            subject: row.subject,
            status: row.status,
            sentAt: row.sentAt,
            createdAt: row.createdAt,
            error: row.error,
          })),
        },
      };
    });
  } catch (error) {
    logger.error(`[participants] falha ao carregar a ficha: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível carregar a ficha do participante.' };
  }
}
