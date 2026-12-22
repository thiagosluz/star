'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  Ban,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  IdCard,
  Loader2,
  MoreVertical,
  Printer,
  QrCode,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';

import { AppLink } from '@/components/ui/app-link';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { pluralPt } from '@/domain/shared/text-rules';
import {
  cancelEventRegistrationAdminAction,
  confirmEventRegistrationsBulkAction,
  issueEventParticipantCertificateAction,
} from '@/app/actions/event-participants-actions';
import { issueCredentialsAction } from '@/app/actions/credential-actions';
import { formatOverviewMinutes } from '@/domain/events/event-overview-rules';
import { formatShortDatePtBr, formatTimePtBr } from '@/domain/shared/date-format';
import { tenantPath } from '@/domain/tenancy/resolution';
import type { EventParticipantRow } from '@/lib/events/event-participants-service';

export interface EventParticipantsTablePermissions {
  canManageRegistrations: boolean;
  canManageCredentials: boolean;
  canIssueCertificate: boolean;
  canMessageParticipant: boolean;
  /** A ficha 360 é da instituição: quem é só deste evento não a abre (F199). */
  canOpenProfile: boolean;
}

export interface EventParticipantsTableProps {
  tenantSlug: string;
  eventId: string;
  eventTitle: string;
  eventTimezone: string;
  rows: readonly EventParticipantRow[];
  permissions: EventParticipantsTablePermissions;
}

const STATUS_BADGE: Readonly<Record<string, { label: string; tone: BadgeTone }>> = {
  CONFIRMED: { label: 'Confirmada', tone: 'success' },
  ATTENDED: { label: 'Presente', tone: 'primary' },
  PENDING: { label: 'Retida', tone: 'warning' },
  WAITLISTED: { label: 'Lista de espera', tone: 'info' },
  CANCELED: { label: 'Cancelada', tone: 'neutral' },
};

const FREQ_TONE: Readonly<Record<EventParticipantRow['frequencyTone'], BadgeTone>> = {
  success: 'success',
  warning: 'warning',
  neutral: 'neutral',
};

function CertificateCell({ row }: { row: EventParticipantRow }) {
  if (row.certificateStatus === 'ISSUED') {
    return (
      <div className="space-y-0.5">
        <Badge tone="success" size="sm" withDot>
          Emitido
        </Badge>
        {row.certificateValidationCode ? (
          <p className="font-mono text-xs text-muted-foreground">
            {row.certificateValidationCode}
          </p>
        ) : null}
      </div>
    );
  }
  if (row.certificateStatus === 'ELIGIBLE') {
    return (
      <Badge tone="primary" size="sm" withDot>
        Elegível
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" size="sm">
      Não
    </Badge>
  );
}

export function EventParticipantsTable({
  tenantSlug,
  eventId,
  eventTitle,
  eventTimezone,
  rows,
  permissions,
}: EventParticipantsTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [openMenuRegId, setOpenMenuRegId] = useState<string | null>(null);
  const [drawerRow, setDrawerRow] = useState<EventParticipantRow | null>(null);
  const [qrModalState, setQrModalState] = useState<{
    row: EventParticipantRow;
    code: string | null;
    dataUrl: string | null;
  } | null>(null);
  const [certOverrideRow, setCertOverrideRow] = useState<EventParticipantRow | null>(null);
  const [certOverrideReason, setCertOverrideReason] = useState('');
  const [cancelRow, setCancelRow] = useState<EventParticipantRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpenMenuRegId(null);
      setDrawerRow(null);
      setQrModalState(null);
      setCertOverrideRow(null);
      setCancelRow(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleUserIds = rows.map((r) => r.userId);
  const selectedSet = new Set(selectedUserIds);
  const allVisibleSelected =
    visibleUserIds.length > 0 && visibleUserIds.every((id) => selectedSet.has(id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(visibleUserIds);
    }
  };

  const toggleSelectUser = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const selectedRows = rows.filter((r) => selectedSet.has(r.userId));
  const selectedPendingActivityIds = selectedRows.flatMap(
    (r) => r.pendingActivityRegistrationIds,
  );
  const selectedWithoutBadgeIds = selectedRows
    .filter((r) => !r.badgeCode && r.status !== 'CANCELED')
    .map((r) => r.userId);
  const selectedWithBadgeIds = selectedRows
    .filter((r) => Boolean(r.badgeCode))
    .map((r) => r.userId);

  const openQrModal = async (row: EventParticipantRow) => {
    setOpenMenuRegId(null);
    let dataUrl: string | null = null;
    if (row.badgeCode) {
      try {
        const QRCode = await import('qrcode');
        dataUrl = await QRCode.toDataURL(row.badgeCode, { width: 192, margin: 1 });
      } catch {
        dataUrl = null;
      }
    }
    setQrModalState({ row, code: row.badgeCode, dataUrl });
  };

  const handleIssueCredentialForRow = (row: EventParticipantRow) => {
    setFeedback(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set('tenantSlug', tenantSlug);
      fd.set('eventId', eventId);
      fd.append('userIds', row.userId);
      const res = await issueCredentialsAction(null, fd);
      setFeedback({ ok: res.ok, message: res.message ?? 'Operação concluída.' });
      if (res.ok) {
        setQrModalState(null);
        router.refresh();
      }
    });
  };

  const handleBulkIssueCredentials = () => {
    if (selectedWithoutBadgeIds.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set('tenantSlug', tenantSlug);
      fd.set('eventId', eventId);
      for (const uid of selectedWithoutBadgeIds) {
        fd.append('userIds', uid);
      }
      const res = await issueCredentialsAction(null, fd);
      setFeedback({ ok: res.ok, message: res.message ?? 'Crachás processados.' });
      if (res.ok) {
        setSelectedUserIds([]);
        router.refresh();
      }
    });
  };

  const handleBulkConfirm = (registrationIds: readonly string[]) => {
    if (registrationIds.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await confirmEventRegistrationsBulkAction({
        tenantSlug,
        eventId,
        registrationIds: [...registrationIds],
      });
      setFeedback({ ok: res.ok, message: res.message ?? 'Confirmação concluída.' });
      if (res.ok) {
        setSelectedUserIds([]);
        router.refresh();
      }
    });
  };

  const handleIssueEligibleCert = (row: EventParticipantRow) => {
    setOpenMenuRegId(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await issueEventParticipantCertificateAction({
        tenantSlug,
        eventId,
        targetUserId: row.userId,
        manualOverride: false,
      });
      setFeedback({ ok: res.ok, message: res.message ?? 'Certificado processado.' });
      if (res.ok) router.refresh();
    });
  };

  const handleSubmitManualCertOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!certOverrideRow) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await issueEventParticipantCertificateAction({
        tenantSlug,
        eventId,
        targetUserId: certOverrideRow.userId,
        manualOverride: true,
        reason: certOverrideReason,
      });
      setFeedback({ ok: res.ok, message: res.message ?? 'Operação concluída.' });
      if (res.ok) {
        setCertOverrideRow(null);
        setCertOverrideReason('');
        router.refresh();
      }
    });
  };

  const handleSubmitCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelRow) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelEventRegistrationAdminAction({
        tenantSlug,
        eventId,
        registrationId: cancelRow.registrationId,
        targetUserId: cancelRow.userId,
        reason: cancelReason,
      });
      setFeedback({ ok: res.ok, message: res.message ?? 'Operação concluída.' });
      if (res.ok) {
        setCancelRow(null);
        setCancelReason('');
        router.refresh();
      }
    });
  };

  const renderRowMenu = (row: EventParticipantRow) => {
    const isOpen = openMenuRegId === row.registrationId;
    const fichaHref = tenantPath(tenantSlug, `/participantes/${row.userId}`);

    return (
      <div className="relative inline-block text-left">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-haspopup="menu"
          aria-label={`Ações para ${row.name}`}
          data-testid={`participant-actions-btn-${row.registrationId}`}
          onClick={() => setOpenMenuRegId(isOpen ? null : row.registrationId)}
          className="inline-flex size-9 items-center justify-center rounded-md border border-border bg-background text-foreground transition hover:bg-muted"
        >
          <MoreVertical className="size-4" aria-hidden />
        </button>

        {isOpen ? (
          <div
            role="menu"
            data-testid={`participant-actions-menu-${row.registrationId}`}
            className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-border bg-card p-1.5 shadow-lg"
          >
            {permissions.canManageCredentials ? (
              <button
                type="button"
                role="menuitem"
                data-testid={`participant-action-qr-${row.registrationId}`}
                onClick={() => {
                  void openQrModal(row);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
              >
                <QrCode className="size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  {row.badgeCode
                    ? `Cartão QR Code (${row.badgeCode})`
                    : 'Gerar Cartão QR Code'}
                </span>
              </button>
            ) : null}

            {permissions.canIssueCertificate ? (
              row.certificateStatus === 'ISSUED' && row.certificateValidationCode ? (
                <AppLink
                  href={`/validar/${row.certificateValidationCode}`}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  data-testid={`participant-action-view-cert-${row.registrationId}`}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
                >
                  <Award className="size-4 shrink-0 text-success-strong" aria-hidden />
                  <span>Ver certificado ({row.certificateValidationCode})</span>
                  <ExternalLink className="ml-auto size-3 text-muted-foreground" aria-hidden />
                </AppLink>
              ) : row.certificateStatus === 'ELIGIBLE' ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isPending}
                  data-testid={`participant-action-issue-cert-${row.registrationId}`}
                  onClick={() => handleIssueEligibleCert(row)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
                >
                  <Award className="size-4 shrink-0 text-primary" aria-hidden />
                  <span>Emitir certificado de participação</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isPending}
                  data-testid={`participant-action-override-cert-${row.registrationId}`}
                  onClick={() => {
                    setOpenMenuRegId(null);
                    setCertOverrideReason('');
                    setCertOverrideRow(row);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
                >
                  <ShieldAlert className="size-4 shrink-0 text-warning-strong" aria-hidden />
                  <span>Liberar certificado (exceção auditada)</span>
                </button>
              )
            ) : null}

            {permissions.canManageRegistrations && row.pendingActivityRegistrationIds.length > 0 ? (
              <button
                type="button"
                role="menuitem"
                disabled={isPending}
                data-testid={`participant-action-confirm-${row.registrationId}`}
                onClick={() => {
                  setOpenMenuRegId(null);
                  handleBulkConfirm(row.pendingActivityRegistrationIds);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <BadgeCheck className="size-4 shrink-0 text-success-strong" aria-hidden />
                <span>
                  {`Confirmar ${pluralPt(row.pendingActivityRegistrationsCount, 'vaga', 'vagas')} em atividade`}
                </span>
              </button>
            ) : null}

            {permissions.canManageRegistrations ? (
              row.canCancel ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isPending}
                  data-testid={`participant-action-cancel-${row.registrationId}`}
                  onClick={() => {
                    setOpenMenuRegId(null);
                    setCancelReason('');
                    setCancelRow(row);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-destructive transition hover:bg-destructive-soft"
                >
                  <Ban className="size-4 shrink-0" aria-hidden />
                  <span>Cancelar inscrição no evento</span>
                </button>
              ) : (
                <div
                  role="menuitem"
                  aria-disabled="true"
                  data-testid={`participant-action-cancel-disabled-${row.registrationId}`}
                  className="flex w-full cursor-not-allowed items-start gap-2 rounded-lg px-3 py-2 text-left text-xs text-muted-foreground opacity-75"
                >
                  <Ban className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <strong className="block font-medium">Cancelar inscrição</strong>
                    <span className="text-xs">
                      {row.cancelBlockReason ?? 'Ação indisponível.'}
                    </span>
                  </span>
                </div>
              )
            ) : null}

            <div className="my-1 border-t border-border" />

            <AppLink
              href={fichaHref}
              role="menuitem"
              data-testid={`participant-action-ficha-${row.registrationId}`}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
            >
              <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>Abrir ficha 360 na instituição</span>
            </AppLink>
          </div>
        ) : null}
      </div>
    );
  };

  if (rows.length === 0) {
    return (
      <div
        className="rounded-xl border border-border bg-card p-8 text-center"
        data-testid="event-participants-empty"
      >
        <p className="text-sm font-medium text-foreground">
          Nenhum participante encontrado para os filtros aplicados.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Ajuste a busca ou limpe os filtros para visualizar todos os inscritos neste evento.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {feedback ? (
        <div
          role="status"
          data-testid="event-participants-action-feedback"
          className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? 'border-success/40 bg-success-soft text-success-strong'
              : 'border-destructive/40 bg-destructive-soft text-destructive'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="rounded p-1 hover:bg-background/40"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ) : null}

      {/* Barra de ações em lote */}
      {selectedRows.length > 0 ? (
        <div
          data-testid="event-participants-bulk-bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary-soft/60 px-4 py-2.5 text-xs"
        >
          <span className="font-semibold text-foreground">
            {pluralPt(selectedRows.length, 'participante selecionado', 'participantes selecionados')}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {permissions.canManageCredentials && selectedWithoutBadgeIds.length > 0 ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleBulkIssueCredentials}
                data-testid="bulk-issue-credentials"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-primary px-3 py-1 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <IdCard className="size-3.5" aria-hidden />}
                Emitir crachás ({selectedWithoutBadgeIds.length})
              </button>
            ) : null}

            {permissions.canManageCredentials && selectedWithBadgeIds.length > 0 ? (
              <a
                href={`/api/t/${tenantSlug}/credenciamento/crachas/folha?eventId=${eventId}&userIds=${selectedWithBadgeIds.join(',')}`}
                target="_blank"
                rel="noreferrer"
                data-testid="bulk-print-badges"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1 font-medium text-foreground transition hover:bg-muted"
              >
                <Printer className="size-3.5" aria-hidden />
                Imprimir etiquetas ({selectedWithBadgeIds.length})
              </a>
            ) : null}

            {permissions.canManageRegistrations && selectedPendingActivityIds.length > 0 ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleBulkConfirm(selectedPendingActivityIds)}
                data-testid="bulk-confirm-pending"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-success/50 bg-success-soft px-3 py-1 font-medium text-success-strong transition hover:opacity-90 disabled:opacity-50"
              >
                <BadgeCheck className="size-3.5" aria-hidden />
                Confirmar vagas pendentes ({selectedPendingActivityIds.length})
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setSelectedUserIds([])}
              className="inline-flex min-h-8 items-center rounded-md px-2 py-1 text-muted-foreground hover:text-foreground"
            >
              Limpar seleção
            </button>
          </div>
        </div>
      ) : null}

      {/* Tabela desktop */}
      <div className="hidden overflow-visible rounded-xl border border-border bg-card shadow-xs md:block">
        <table className="w-full border-separate border-spacing-0 text-left text-sm" data-testid="event-participants-table">
          <thead>
            <tr className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <th className="w-10 rounded-tl-[11px] border-b border-border bg-surface-low px-3 py-3">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  aria-label="Selecionar todos desta página"
                  className="size-4 rounded border-border"
                />
              </th>
              <th className="border-b border-border bg-surface-low px-3 py-3">Participante</th>
              <th className="border-b border-border bg-surface-low px-3 py-3">Situação</th>
              <th className="border-b border-border bg-surface-low px-3 py-3">% Freq.</th>
              <th className="border-b border-border bg-surface-low px-3 py-3">Atividades</th>
              <th className="border-b border-border bg-surface-low px-3 py-3">Inscrição / Crachá</th>
              <th className="border-b border-border bg-surface-low px-3 py-3">Certificado</th>
              <th className="rounded-tr-[11px] border-b border-border bg-surface-low px-3 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="[&>tr:not(:first-child)>td]:border-t [&>tr:not(:first-child)>td]:border-border [&>tr:last-child>td:first-child]:rounded-bl-[11px] [&>tr:last-child>td:last-child]:rounded-br-[11px]">
            {rows.map((row) => {
              const st = STATUS_BADGE[row.status] ?? { label: row.status, tone: 'neutral' as BadgeTone };
              const registeredLabel = `${formatShortDatePtBr(row.registeredAt, eventTimezone)} ${formatTimePtBr(row.registeredAt, eventTimezone)}`;
              const hasAttention =
                row.pendingConfirmationItemsCount > 0 ||
                row.pendingActivityRegistrationsCount > 0 ||
                Boolean(row.accessibilityNotes) ||
                Boolean(row.dietaryNotes);

              return (
                <tr
                  key={row.registrationId}
                  data-testid={`participant-row-${row.registrationId}`}
                  className="align-top [&>td]:transition-colors hover:[&>td]:bg-surface-low/60"
                >
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selectedSet.has(row.userId)}
                      onChange={() => toggleSelectUser(row.userId)}
                      aria-label={`Selecionar ${row.name}`}
                      className="mt-1 size-4 rounded border-border"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => setDrawerRow(row)}
                      className="text-left font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                      data-testid={`participant-open-drawer-${row.registrationId}`}
                    >
                      {row.name}
                    </button>
                    <p className="text-xs text-muted-foreground">{row.emailMasked}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {row.enrollmentScope === 'ACTIVITY_ONLY' ? (
                        <Badge
                          tone="neutral"
                          size="sm"
                          title="Inscrito em atividade sem inscrição geral no evento"
                        >
                          Só atividade
                        </Badge>
                      ) : null}
                      {row.isPotentialDuplicate ? (
                        <Badge tone="warning" size="sm" title={row.duplicateReason ?? undefined}>
                          Possível duplicado
                        </Badge>
                      ) : null}
                      {hasAttention ? (
                        <Badge tone="info" size="sm">
                          {row.pendingConfirmationItemsCount + row.pendingActivityRegistrationsCount > 0
                            ? 'Pendência'
                            : 'Acessibilidade / Dieta'}
                        </Badge>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={st.tone} size="sm" withDot>
                      {st.label}
                    </Badge>
                  </td>
                  <td className="px-3 py-3">
                    <div className="space-y-0.5">
                      <Badge tone={FREQ_TONE[row.frequencyTone]} size="sm">
                        {row.frequencyPercent !== null ? `${row.frequencyPercent}%` : '—'}
                      </Badge>
                      <p className="text-xs text-muted-foreground">
                        {row.expectedMinutes > 0
                          ? `${formatOverviewMinutes(row.attendedMinutes)} / ${formatOverviewMinutes(row.expectedMinutes)}`
                          : formatOverviewMinutes(row.attendedMinutes)}
                      </p>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => setDrawerRow(row)}
                      data-testid={`participant-activities-btn-${row.registrationId}`}
                      title={`Ver atividades e respostas de ${row.name}`}
                      className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-border bg-background px-2 text-xs font-semibold text-primary transition hover:border-primary hover:bg-primary-soft"
                    >
                      <span>
                        {row.optionalActivitiesCount > 0
                          ? row.optionalActivitiesCount
                          : row.activities.length > 0
                            ? `${row.activities.length}`
                            : '—'}
                      </span>
                      <span className="sr-only"> — ver atividades e respostas de {row.name}</span>
                    </button>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">
                    <p className="text-foreground">{registeredLabel}</p>
                    {row.badgeCode ? (
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {row.badgeCode}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-muted-foreground">Sem crachá</p>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <CertificateCell row={row} />
                  </td>
                  <td className="px-3 py-3 text-right">{renderRowMenu(row)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Cartões mobile */}
      <ul className="space-y-3 md:hidden" data-testid="event-participants-mobile-list">
        {rows.map((row) => {
          const st = STATUS_BADGE[row.status] ?? { label: row.status, tone: 'neutral' as BadgeTone };
          return (
            <li
              key={row.registrationId}
              className="rounded-xl border border-border bg-card p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setDrawerRow(row)}
                    className="text-left text-sm font-semibold text-foreground hover:text-primary"
                  >
                    {row.name}
                  </button>
                  <p className="text-xs text-muted-foreground">{row.emailMasked}</p>
                </div>
                {renderRowMenu(row)}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Badge tone={st.tone} size="sm" withDot>
                  {st.label}
                </Badge>
                {row.enrollmentScope === 'ACTIVITY_ONLY' ? (
                  <Badge
                    tone="neutral"
                    size="sm"
                    title="Inscrito em atividade sem inscrição geral no evento"
                  >
                    Só atividade
                  </Badge>
                ) : null}
                <Badge tone={FREQ_TONE[row.frequencyTone]} size="sm">
                  Freq: {row.frequencyPercent !== null ? `${row.frequencyPercent}%` : '—'}
                </Badge>
                <CertificateCell row={row} />
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                <span>{row.badgeCode ?? 'Sem crachá'}</span>
                <button
                  type="button"
                  onClick={() => setDrawerRow(row)}
                  className="font-medium text-primary underline underline-offset-2"
                >
                  Atividades e detalhes →
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Drawer lateral: Atividades, Presenças e Formulário de Inscrição */}
      {drawerRow ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-foreground/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="participant-drawer-title"
          data-testid="participant-detail-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerRow(null);
          }}
        >
          <div className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-card p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Atividades e detalhes
                </p>
                <h2 id="participant-drawer-title" className="text-base font-semibold text-foreground">
                  {drawerRow.name}
                </h2>
                <p className="text-xs text-muted-foreground">{drawerRow.emailMasked}</p>
                {drawerRow.enrollmentScope === 'ACTIVITY_ONLY' ? (
                  <div className="mt-1.5">
                    <Badge
                      tone="neutral"
                      size="sm"
                      title="Inscrito em atividade sem inscrição geral no evento"
                    >
                      Só atividade
                    </Badge>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Fechar painel"
                data-testid="participant-drawer-close"
                onClick={() => setDrawerRow(null)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="mt-5 space-y-6 text-sm">
              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <ClipboardList className="size-3.5" aria-hidden />
                  Atividades e check-in ({drawerRow.activities.length})
                </h3>

                {drawerRow.activities.length === 0 ? (
                  <p className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                    Sem inscrição ou presença registrada em atividades específicas da programação.
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {drawerRow.activities.map((act) => (
                      <li
                        key={`${act.activityId}-${act.registrationId ?? 'open'}`}
                        className="flex items-start justify-between gap-3 p-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium text-foreground">{act.title}</p>
                          <p className="text-muted-foreground">
                            {act.requiresRegistration ? 'Atividade com inscrição' : 'Aberta ao evento'}
                            {act.minutesAttended > 0
                              ? ` · ${formatOverviewMinutes(act.minutesAttended)} registrados`
                              : ''}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 font-medium ${
                            act.checkedIn ? 'text-success-strong' : 'text-muted-foreground'
                          }`}
                        >
                          {act.checkedIn ? (
                            <>
                              <CheckCircle2 className="size-3.5" aria-hidden />
                              Realizado
                            </>
                          ) : (
                            <>
                              <XCircle className="size-3.5" aria-hidden />
                              Não realizado
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {drawerRow.accessibilityNotes || drawerRow.dietaryNotes ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Acessibilidade e restrições alimentares
                  </h3>
                  <div className="space-y-1.5 rounded-lg border border-border bg-background p-3 text-xs">
                    {drawerRow.accessibilityNotes ? (
                      <p>
                        <strong className="text-foreground">Acessibilidade:</strong>{' '}
                        <span className="text-muted-foreground">{drawerRow.accessibilityNotes}</span>
                      </p>
                    ) : null}
                    {drawerRow.dietaryNotes ? (
                      <p>
                        <strong className="text-foreground">Dieta:</strong>{' '}
                        <span className="text-muted-foreground">{drawerRow.dietaryNotes}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Respostas do formulário de inscrição
                </h3>
                {drawerRow.formAnswers.length === 0 ? (
                  <p className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                    Nenhuma resposta adicional registrada.
                  </p>
                ) : (
                  <dl className="divide-y divide-border rounded-lg border border-border text-xs">
                    {drawerRow.formAnswers.map((ans) => (
                      <div key={ans.key} className="p-2.5">
                        <dt className="font-medium text-muted-foreground">{ans.label}</dt>
                        <dd className="mt-0.5 text-foreground">{ans.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>

              {drawerRow.certificateIneligibleReason && drawerRow.certificateStatus === 'NOT_ELIGIBLE' ? (
                <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                  <strong className="text-foreground">Elegibilidade de certificado:</strong>{' '}
                  {drawerRow.certificateIneligibleReason}
                </div>
              ) : null}

              {permissions.canOpenProfile ? (
                <div className="pt-2">
                  <AppLink
                    href={tenantPath(tenantSlug, `/participantes/${drawerRow.userId}`)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-xs font-medium text-foreground transition hover:bg-muted"
                  >
                    Abrir ficha 360 completa
                    <ExternalLink className="size-3.5" aria-hidden />
                  </AppLink>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Cartão QR Code do crachá */}
      {qrModalState ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          data-testid="participant-qr-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQrModalState(null);
          }}
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="qr-modal-title" className="text-base font-semibold text-foreground">
                  Cartão QR Code
                </h2>
                <p className="text-xs text-muted-foreground">
                  {qrModalState.row.name} · {eventTitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setQrModalState(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            {qrModalState.code ? (
              <div className="mt-5 flex flex-col items-center space-y-3 text-center">
                {qrModalState.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrModalState.dataUrl}
                    alt={`QR Code do crachá ${qrModalState.code}`}
                    className="size-48 rounded-lg border border-border bg-surface-lowest p-2"
                  />
                ) : null}
                <p className="font-mono text-base font-semibold tracking-wider text-foreground">
                  {qrModalState.code}
                </p>
                <a
                  href={`/api/t/${tenantSlug}/credenciamento/crachas/folha?eventId=${eventId}&userIds=${qrModalState.row.userId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition hover:opacity-90"
                >
                  <Printer className="size-3.5" aria-hidden />
                  Imprimir etiqueta em PDF
                </a>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Este participante ainda não possui crachá ativo neste evento. Emitir agora gera o código único e libera o QR Code para credenciamento.
                </p>
                <button
                  type="button"
                  disabled={isPending}
                  data-testid="qr-modal-issue-btn"
                  onClick={() => handleIssueCredentialForRow(qrModalState.row)}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <IdCard className="size-3.5" aria-hidden />}
                  Emitir crachá agora
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Modal: Liberação excepcional manual de certificado */}
      {certOverrideRow ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-override-title"
          data-testid="participant-cert-override-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCertOverrideRow(null);
          }}
        >
          <form
            onSubmit={handleSubmitManualCertOverride}
            className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="cert-override-title" className="text-base font-semibold text-foreground">
                  Liberação excepcional de certificado
                </h2>
                <p className="text-xs text-muted-foreground">{certOverrideRow.name}</p>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setCertOverrideRow(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning-strong">
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Este participante não atingiu os critérios automáticos ({certOverrideRow.certificateIneligibleReason ?? 'presença abaixo do mínimo'}). A liberação excepcional é registrada na trilha de auditoria.
                </span>
              </p>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">
                Justificativa obrigatória (mínimo 5 caracteres)
              </span>
              <textarea
                required
                minLength={5}
                maxLength={300}
                rows={3}
                value={certOverrideReason}
                onChange={(e) => setCertOverrideReason(e.target.value)}
                placeholder="Ex.: Presença confirmada por lista impressa da mesa diretora."
                data-testid="cert-override-reason-input"
                className="w-full rounded-md border border-border bg-background p-2.5 text-sm text-foreground outline-none focus:border-primary"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCertOverrideRow(null)}
                className="min-h-9 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isPending || certOverrideReason.trim().length < 5}
                data-testid="cert-override-submit"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                Liberar e auditar certificado
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Modal: Confirmação de cancelamento de inscrição */}
      {cancelRow ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-reg-title"
          data-testid="participant-cancel-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCancelRow(null);
          }}
        >
          <form
            onSubmit={handleSubmitCancel}
            className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="cancel-reg-title" className="text-base font-semibold text-foreground">
                  Cancelar inscrição no evento
                </h2>
                <p className="text-xs text-muted-foreground">{cancelRow.name}</p>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setCancelRow(null)}
                className="rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              Cancelar libera a vaga e promove o próximo da lista de espera, se houver. A ação é registrada na trilha de auditoria.
            </p>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Motivo do cancelamento (opcional)</span>
              <input
                type="text"
                maxLength={300}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex.: Solicitação do participante por indisponibilidade."
                data-testid="cancel-reg-reason-input"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelRow(null)}
                className="min-h-9 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={isPending}
                data-testid="cancel-reg-submit"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-destructive px-4 py-1.5 text-xs font-medium text-destructive-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                Confirmar cancelamento
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
