import { guardAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { recordAudit } from '@/lib/admin/audit';
import { extractClientIp } from '@/lib/http/request-meta';
import {
  EVENT_PARTICIPANT_STATUS_LABELS,
  eventParticipantsPdfFileName,
  parseEventParticipantCertFilter,
  parseEventParticipantSort,
  parseEventParticipantStatus,
} from '@/domain/events/event-participants-rules';
import { listEventParticipants } from '@/lib/events/event-participants-service';
import { renderEventParticipantsPdf } from '@/lib/events/event-participants-pdf-renderer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const STATUS_BADGE_TEXT: Readonly<Record<string, string>> = {
  CONFIRMED: 'Confirmada',
  ATTENDED: 'Presente',
  PENDING: 'Retida',
  WAITLISTED: 'Lista espera',
  CANCELED: 'Cancelada',
};

const CERT_BADGE_TEXT: Readonly<Record<string, string>> = {
  ISSUED: 'Emitido',
  ELIGIBLE: 'Elegivel',
  NOT_ELIGIBLE: 'Nao',
};

/**
 * Lista geral de participantes de UM evento em PDF A4:
 * `GET /api/t/<slug>/participantes/evento-pdf?eventId=<uuid>&...`
 *
 * Fica sob `/api/t/[tenantSlug]/participantes` (fora de `/eventos/[eventSlug]`)
 * para evitar colisão de segmentos dinâmicos no Next.js App Router.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
): Promise<Response> {
  const { tenantSlug } = await context.params;
  const url = new URL(request.url);
  const eventId = url.searchParams.get('eventId') ?? '';
  const atividade = (url.searchParams.get('atividade') ?? '').trim();

  if (!isUuid(eventId)) {
    return tenantApiError(
      400,
      'INVALID_INPUT',
      'Informe um identificador válido de evento para gerar a lista em PDF.',
    );
  }

  if (atividade.length > 0) {
    if (!isUuid(atividade)) {
      return tenantApiError(
        400,
        'INVALID_INPUT',
        'Identificador de atividade inválido para gerar a lista em PDF.',
      );
    }
  }

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.PARTICIPANT_READ,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId,
  });

  if (!auth.ok) {
    return tenantApiError(
      403,
      auth.state.code ?? 'FORBIDDEN',
      auth.state.message ?? 'Permissão negada.',
    );
  }

  const query = url.searchParams.get('busca') ?? undefined;
  const status = parseEventParticipantStatus(url.searchParams.get('status') ?? undefined);
  const certificate = parseEventParticipantCertFilter(url.searchParams.get('certificado') ?? undefined);
  const sort = parseEventParticipantSort(url.searchParams.get('ordem') ?? undefined);
  const onlyDuplicates = url.searchParams.get('duplicados') === '1';
  const onlyNeedsAttention = url.searchParams.get('atencao') === '1';
  const onlyWithoutCredential = url.searchParams.get('semCracha') === '1';

  const formFilters: Record<string, string> = {};
  for (const [key, val] of url.searchParams.entries()) {
    if (key.startsWith('form_') && val.trim().length > 0) {
      formFilters[key.slice('form_'.length)] = val.trim();
    }
  }

  const result = await listEventParticipants({
    tenantId: auth.tenantId,
    eventId,
    query,
    status,
    activityId: atividade || undefined,
    certificate,
    onlyDuplicates,
    onlyNeedsAttention,
    onlyWithoutCredential,
    formFilters,
    sort,
    unpaginated: true,
  });

  if (!result.ok) {
    return tenantApiError(404, result.code, result.message);
  }

  const { data } = result;
  const filterParts: string[] = [];
  if (status !== 'ALL') filterParts.push(EVENT_PARTICIPANT_STATUS_LABELS[status]);
  if (onlyDuplicates) filterParts.push('Possiveis duplicados');
  if (onlyNeedsAttention) filterParts.push('Com pendencias/atencao');
  if (onlyWithoutCredential) filterParts.push('Sem cracha');
  if (query && query.trim().length > 0) filterParts.push(`Busca "${query.trim()}"`);

  await recordAudit({
    tenantId: auth.tenantId,
    userId: auth.userId,
    action: 'EXPORT',
    entityType: 'Event',
    entityId: data.eventId,
    ipAddress: extractClientIp(request.headers),
    userAgent: request.headers.get('user-agent') ?? null,
    changes: {
      eventParticipantsPdf: {
        from: null,
        to: {
          eventId: data.eventId,
          status,
          rowCount: data.rows.length,
        },
      },
    },
  });

  const pdf = renderEventParticipantsPdf({
    tenantName: data.tenantName,
    eventTitle: data.eventTitle,
    startsAt: data.eventStartsAt,
    endsAt: data.eventEndsAt,
    timeZone: data.eventTimezone,
    filterSummary: filterParts.length > 0 ? filterParts.join(' · ') : null,
    generatedAt: new Date(),
    rows: data.rows.map((row) => ({
      name: row.name,
      emailMasked: row.emailMasked,
      statusLabel: STATUS_BADGE_TEXT[row.status] ?? row.status,
      frequencyLabel: row.frequencyPercent !== null ? `${row.frequencyPercent}%` : '—',
      certificateLabel: CERT_BADGE_TEXT[row.certificateStatus] ?? 'Nao',
      badgeCode: row.badgeCode,
    })),
  });

  return new Response(new Uint8Array(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${eventParticipantsPdfFileName(data.eventSlug)}"`,
      'cache-control': 'no-store',
    },
  });
}
