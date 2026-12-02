'use client';

import { useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';

import type { PlatformActionState } from '@/app/actions/platform-actions';
import { ROLE_KEYS, type RoleKey } from '@/domain/rbac/permissions';
import { ActionFeedback } from '@/components/ui';

export type TenantMemberRole = Exclude<RoleKey, 'SUPERADMIN' | 'PARTICIPANT'>;

export const MEMBER_ROLE_OPTIONS: readonly TenantMemberRole[] = ROLE_KEYS.filter(
  (role): role is TenantMemberRole => role !== 'SUPERADMIN' && role !== 'PARTICIPANT',
);

export const INITIAL: PlatformActionState | null = null;

export function Feedback({ state, testId }: { state: PlatformActionState | null; testId: string }) {
  return <ActionFeedback state={state} testId={testId} exactTestId className="mt-4" />;
}

export function Submit({
  label,
  pendingLabel,
  testId,
  icon,
  variant = 'primary',
}: {
  label: string;
  pendingLabel: string;
  testId: string;
  icon: React.ReactNode;
  variant?: 'primary' | 'outline' | 'danger';
}) {
  const { pending } = useFormStatus();

  const styles = {
    primary: 'bg-primary text-primary-foreground hover:opacity-90',
    outline: 'border border-border hover:bg-muted',
    danger: 'bg-destructive text-destructive-foreground hover:opacity-90',
  }[variant];

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={testId}
      className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition disabled:opacity-60 ${styles}`}
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {pending ? pendingLabel : label}
    </button>
  );
}

export const inputClass =
  'w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40';
export const labelClass = 'block text-xs font-medium text-muted-foreground';
