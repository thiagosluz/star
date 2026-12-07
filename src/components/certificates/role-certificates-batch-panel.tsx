'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Mic,
  Users,
} from 'lucide-react';

import type { CertificateActionState } from '@/app/actions/certificate-actions';
import {
  ROLE_CERTIFICATE_CATALOG,
  ROLE_WORKLOAD_LIMITS,
  type RoleCertificateGroupSummary,
  type RoleCertificateKind,
} from '@/domain/certificates/role-certificate-rules';
import { Button, Field, Input, fieldAria } from '@/components/ui';
import { concordarPt } from '@/domain/shared/text-rules';

/**
 * Painel dedicado de emissão em lote para Equipe e Papéis Acadêmicos
 * (FASE 150 · ADR-549).
 *
 * Separa claramente a certificação por PAPEL (Organização/Monitores,
 * Palestrantes, Avaliadores e Autores — sem exigência de check-in e com carga
 * horária configurável por papel) da certificação de PARTICIPANTES (baseada na
 * política de frequência).
 */
export function RoleCertificatesBatchPanel({
  tenantSlug,
  eventId,
  groups,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  groups: readonly RoleCertificateGroupSummary[];
  action: (
    prev: CertificateActionState | null,
    formData: FormData,
  ) => Promise<CertificateActionState>;
}) {
  return (
    <section
      id="emissao-equipe-papeis"
      className="space-y-4 rounded-xl border border-border bg-card p-5"
      aria-labelledby="role-batch-title"
      data-testid="role-certificates-panel"
    >
      <header className="space-y-1">
        <h2 id="role-batch-title" className="flex items-center gap-2 text-base font-semibold">
          <Users className="size-4 text-primary" aria-hidden />
          Emissão em lote — Equipe e papéis acadêmicos (sem check-in)
        </h2>
        <p className="text-xs text-muted-foreground">
          Organizadores, monitores, palestrantes, avaliadores e autores têm direito ao certificado
          pelo papel exercido, mesmo sem passar pela fila de check-in. Informe a carga horária de
          cada papel e dispare quando desejar.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((group) => (
          <RoleBatchCard
            key={group.kind}
            tenantSlug={tenantSlug}
            eventId={eventId}
            group={group}
            action={action}
          />
        ))}
      </div>
    </section>
  );
}

function RoleIcon({ kind }: { kind: RoleCertificateKind }) {
  switch (kind) {
    case 'ORGANIZER':
      return <Users className="size-4 text-brand" aria-hidden />;
    case 'SPEAKER':
      return <Mic className="size-4 text-brand" aria-hidden />;
    case 'REVIEWER':
      return <ClipboardCheck className="size-4 text-brand" aria-hidden />;
    case 'AUTHOR':
      return <BookOpen className="size-4 text-brand" aria-hidden />;
  }
}

function RoleBatchCard({
  tenantSlug,
  eventId,
  group,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  group: RoleCertificateGroupSummary;
  action: (
    prev: CertificateActionState | null,
    formData: FormData,
  ) => Promise<CertificateActionState>;
}) {
  const [state, formAction] = useActionState<CertificateActionState | null, FormData>(action, null);
  const meta = ROLE_CERTIFICATE_CATALOG[group.kind];
  const fieldName = `workloadHours-${group.kind.toLowerCase()}`;

  return (
    <article
      className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-background/40 p-4"
      data-testid={`role-cert-card-${group.kind.toLowerCase()}`}
      data-total={String(group.totalPeople)}
      data-issued={String(group.alreadyIssued)}
      data-pending={String(group.pendingToIssue)}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <RoleIcon kind={group.kind} />
            {meta.title}
          </h3>

          <span
            className="inline-flex items-center rounded-full border border-border bg-card px-2 py-0.5 text-xs font-medium text-foreground tabular-nums"
            data-testid={`role-cert-count-${group.kind.toLowerCase()}`}
          >
            {concordarPt(`${group.totalPeople} elegível(is)`)}
          </span>
        </div>

        <p className="text-xs text-muted-foreground">{meta.description}</p>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Já emitidos: <strong className="text-foreground">{group.alreadyIssued}</strong>
          </span>
          <span aria-hidden>·</span>
          <span>
            Pendentes: <strong className="text-foreground">{group.pendingToIssue}</strong>
          </span>
        </div>

        {group.sampleNames.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Pessoas:</span>{' '}
            {group.sampleNames.join(', ')}
            {group.totalPeople > group.sampleNames.length
              ? ` e mais ${group.totalPeople - group.sampleNames.length}`
              : ''}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Nenhuma pessoa vinculada a este papel no evento ainda.
          </p>
        )}
      </div>

      <form
        action={formAction}
        className="space-y-3 border-t border-border pt-3"
        data-testid={`role-cert-form-${group.kind.toLowerCase()}`}
      >
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="kind" value={group.kind} />

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Field name={fieldName} label="Carga horária (h)" required>
              <Input
                {...fieldAria(fieldName)}
                name="workloadHours"
                type="number"
                inputMode="decimal"
                min={ROLE_WORKLOAD_LIMITS.minHours}
                max={ROLE_WORKLOAD_LIMITS.maxHours}
                step={0.5}
                defaultValue={meta.defaultHours}
                required
                data-testid={`role-cert-hours-${group.kind.toLowerCase()}`}
              />
            </Field>
          </div>

          <div className="space-y-1">
            <RoleSubmitButton
              kind={group.kind}
              shortLabel={meta.shortLabel}
              totalPeople={group.totalPeople}
              pendingToIssue={group.pendingToIssue}
            />
            {group.pendingToIssue === 0 && group.totalPeople > 0 ? (
              <p className="text-xs text-muted-foreground" data-testid={`role-cert-recheck-hint-${group.kind.toLowerCase()}`}>
                Confere se entrou alguém novo neste papel sem duplicar certificados já emitidos.
              </p>
            ) : null}
          </div>
        </div>

        {state && !state.ok ? (
          <p
            role="alert"
            data-testid={`role-cert-feedback-${group.kind.toLowerCase()}`}
            className="flex items-start gap-1.5 text-xs text-destructive"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {state.message}
          </p>
        ) : null}

        {state?.ok ? (
          <p
            role="status"
            data-testid={`role-cert-feedback-${group.kind.toLowerCase()}`}
            className="flex items-start gap-1.5 text-xs text-success-strong"
          >
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {state.message}
          </p>
        ) : null}
      </form>
    </article>
  );
}

function RoleSubmitButton({
  kind,
  shortLabel,
  totalPeople,
  pendingToIssue,
}: {
  kind: RoleCertificateKind;
  shortLabel: string;
  totalPeople: number;
  pendingToIssue: number;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      size="sm"
      disabled={pending || totalPeople === 0}
      data-testid={`role-cert-submit-${kind.toLowerCase()}`}
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
      {pending
        ? 'Emitindo…'
        : pendingToIssue > 0
          ? `Emitir ${shortLabel} (${pendingToIssue})`
          : `Verificar novos ${shortLabel} (${totalPeople})`}
    </Button>
  );
}
