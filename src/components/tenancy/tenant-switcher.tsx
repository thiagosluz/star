"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Building2, Check } from "lucide-react";

import {
  switchTenantAction,
  type SwitchContextState,
} from "@/app/actions/context-actions";
import {
  resendOwnInvitationAction,
  type CommunicationActionState,
} from "@/app/actions/communication-actions";
import { PENDING_INVITE_HINT } from "@/domain/tenancy/entry-messages-rules";
import { cn } from "@/lib/utils/cn";
import { rolesLabel } from "@/domain/tenancy/membership-label-rules";

export interface TenantOption {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  tenantLogoUrl: string | null;
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "REMOVED";
  roles: readonly string[];
  isPrivileged: boolean;
  /** Papéis oferecidos por convite pendente nesta instituição (F188 · S20). */
  pendingInviteRoles?: readonly string[];
}

/**
 * Botão de troca de contexto.
 *
 * A troca é um POST para uma Server Action que revalida o vínculo no banco e
 * reescreve apenas o cookie de contexto. A sessão de autenticação permanece
 * intacta — nenhum novo login acontece.
 */
function SwitchButton({ disabled, isCurrent }: { disabled: boolean; isCurrent: boolean }) {
  const { pending } = useFormStatus();

  if (isCurrent) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground">
        <Check className="size-3.5" aria-hidden />
        Contexto atual
      </span>
    );
  }

  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className={cn(
        "rounded-md px-3 py-1.5 text-xs font-medium transition",
        disabled
          ? "cursor-not-allowed border border-border text-muted-foreground opacity-60"
          : "bg-primary text-primary-foreground hover:opacity-90",
      )}
    >
      {pending ? "Entrando…" : "Entrar"}
    </button>
  );
}

function ResendButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      data-testid="tenant-invite-resend"
      className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-60"
    >
      {pending ? "Enviando…" : "Reenviar o convite"}
    </button>
  );
}

/**
 * ─── O CONVITE PENDENTE TEM CAMINHO (FASE 184 · ADR-652) ──────────────────────
 *  A linha mostrava a instituição com "Entrar" desabilitado, sem dizer por quê. O
 *  aceite exige o código do e-mail, então o caminho é dizer onde ele está e deixar
 *  a pessoa pedir o e-mail de novo — para o PRÓPRIO endereço, uma vez a cada dez
 *  minutos (a regra é do serviço).
 */
function InviteResendForm({ tenantSlug }: { tenantSlug: string }) {
  const [state, formAction] = useActionState<CommunicationActionState | null, FormData>(
    resendOwnInvitationAction,
    null,
  );
  return (
    <form action={formAction} className="shrink-0 space-y-1 text-right">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <ResendButton />
      {state?.message ? (
        <p
          role={state.ok ? "status" : "alert"}
          data-testid="tenant-invite-resend-feedback"
          className={cn("max-w-56 text-xs", state.ok ? "text-muted-foreground" : "text-destructive")}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function TenantRow({
  option,
  isCurrent,
  redirectTo,
}: {
  option: TenantOption;
  isCurrent: boolean;
  redirectTo: string;
}) {
  const [state, formAction] = useActionState<SwitchContextState | null, FormData>(
    switchTenantAction,
    null,
  );

  const isInvite = option.status === "INVITED";

  return (
    <li className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
          {option.tenantLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={option.tenantLogoUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <Building2 className="size-4 text-muted-foreground" aria-hidden />
          )}
        </div>

        <div className="min-w-0">
          <p className="truncate font-medium">{option.tenantName}</p>
          <p className="truncate text-xs text-muted-foreground" data-testid="tenant-option-roles">
            {/* F188 · S20: o convite diz o papel que oferece; "Participante" escondia o
                "Revisor(a)" de quem foi convidado e só tinha a inscrição num evento. */}
            {isInvite && option.pendingInviteRoles?.length
              ? `Convite: ${rolesLabel(option.pendingInviteRoles)}`
              : rolesLabel(option.roles, "Sem papel atribuído")}
            {!isInvite && option.pendingInviteRoles?.length
              ? ` · convite pendente: ${rolesLabel(option.pendingInviteRoles)}`
              : null}
          </p>
          {isInvite ? (
            <p className="text-xs font-medium text-foreground" data-testid="tenant-invite-hint">
              {PENDING_INVITE_HINT}
            </p>
          ) : null}
          {state?.message ? (
            <p role="alert" className="text-xs text-destructive">
              {state.message}
            </p>
          ) : null}
        </div>
      </div>

      {isInvite ? (
        <InviteResendForm tenantSlug={option.tenantSlug} />
      ) : (
        <form action={formAction} className="shrink-0">
          <input type="hidden" name="tenantSlug" value={option.tenantSlug} />
          <input type="hidden" name="redirectTo" value={redirectTo} />
          <SwitchButton disabled={false} isCurrent={isCurrent} />
        </form>
      )}
    </li>
  );
}

export function TenantSwitcher({
  options,
  currentSlug,
  redirectTo,
}: {
  options: readonly TenantOption[];
  currentSlug: string | null;
  redirectTo: string;
}) {
  return (
    <ul className="space-y-3" data-testid="tenant-options">
      {options.map((option) => (
        <TenantRow
          key={option.tenantId}
          option={option}
          isCurrent={option.tenantSlug === currentSlug}
          redirectTo={redirectTo}
        />
      ))}
    </ul>
  );
}
