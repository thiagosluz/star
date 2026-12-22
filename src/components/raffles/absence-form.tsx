'use client';

import { useFormStatus } from 'react-dom';

/** "Não está presente" e "Apareceu": um clique só, porque os dois se desfazem (FASE 196). */
export function AbsenceForm({
  label,
  testId,
  ariaLabel,
  tenantSlug,
  eventId,
  raffleId,
  positionId,
  formAction,
}: {
  label: string;
  testId: string;
  ariaLabel: string;
  tenantSlug: string;
  eventId: string;
  raffleId: string;
  positionId: string;
  formAction: (payload: FormData) => void;
}) {
  return (
    <form action={formAction}>
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="raffleId" value={raffleId} />
      <input type="hidden" name="positionId" value={positionId} />
      <SubmitButton label={label} testId={testId} ariaLabel={ariaLabel} />
    </form>
  );
}

function SubmitButton({ label, testId, ariaLabel }: { label: string; testId: string; ariaLabel: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={testId}
      aria-label={ariaLabel}
      className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-muted disabled:opacity-60"
    >
      {pending ? 'Salvando…' : label}
    </button>
  );
}
