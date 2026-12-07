'use client';

import { useActionState, useRef } from 'react';

import type { CredentialActionState } from '@/app/actions/credential-actions';
import {
  MonitorContextCard,
  MonitorModeSelector,
  type MonitorActivity,
  type MonitorContextKind,
  type MonitorMode,
} from '@/components/credentials/monitor-context-selector';
import { ConfirmSubmitButton } from '@/components/ui/dialog';

/** O sentido da leitura em poucas palavras, para o título de "Configurar balcão". */
const MODE_SHORT_LABEL: Record<MonitorMode, string> = {
  IN: 'somente entrada',
  TOGGLE: 'entrada e saída alternadas',
  OUT: 'somente saída',
};

/** O que se ajusta uma vez por turno no balcão — recolhido abaixo da leitura (F184). */
export function MonitorSettingsPanel({
  tenantSlug,
  eventId,
  contextKind,
  activityId,
  activities,
  contextLabel,
  mode,
  onContextKindChange,
  onActivityChange,
  onModeChange,
  onOneShotCheckout,
  closeAction,
}: {
  tenantSlug: string;
  eventId: string;
  contextKind: MonitorContextKind;
  activityId: string;
  activities: readonly MonitorActivity[];
  contextLabel: string;
  mode: MonitorMode;
  onContextKindChange: (kind: MonitorContextKind) => void;
  onActivityChange: (activityId: string) => void;
  onModeChange: (mode: MonitorMode) => void;
  onOneShotCheckout: () => void;
  closeAction: (prev: CredentialActionState | null, formData: FormData) => Promise<CredentialActionState>;
}) {
  const [closeState, closeFormAction] = useActionState<CredentialActionState | null, FormData>(closeAction, null);
  const closeFormRef = useRef<HTMLFormElement | null>(null);

  return (
    <>
    {/**
      * ── A PORTARIA VÊ UMA COISA SÓ (F184 · E2 · ADR-659) ─────────────────────────
      *  O balcão mostrava contexto, três sentidos de leitura, saída pontual e
      *  fechamento de sessões ANTES do campo do código — para o voluntário do
      *  primeiro dia, a tela era um painel de controle. O que se usa a cada
      *  pessoa (código, câmera e o resultado grande) fica em cima; o que se
      *  ajusta uma vez por turno fica em "Configurar balcão", com o estado atual
      *  escrito no próprio título, para ninguém operar no contexto errado sem ver.
      */}
    <details className="rounded-lg border border-border bg-surface-low" data-testid="monitor-settings">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium" data-testid="monitor-settings-summary">
        Configurar balcão
        <span className="ml-2 text-xs font-normal text-muted-foreground">
          {contextLabel} · {MODE_SHORT_LABEL[mode]}
        </span>
      </summary>
      <div className="space-y-4 border-t border-border/60 p-3">
        <MonitorContextCard
          contextKind={contextKind}
          activityId={activityId}
          activities={activities}
          contextLabel={contextLabel}
          onContextKindChange={onContextKindChange}
          onActivityChange={onActivityChange}
        />

        <MonitorModeSelector mode={mode} onChange={onModeChange} />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOneShotCheckout}
            data-testid="monitor-checkout"
            title="Registra uma saída pontual para este código sem trocar o modo ativo"
            className="rounded-md border border-border bg-background px-3 py-2.5 text-xs font-medium transition hover:bg-muted"
          >
            Registrar saída imediata
          </button>
        </div>

        <form ref={closeFormRef} action={closeFormAction} className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          {contextKind === 'ACTIVITY' ? <input type="hidden" name="activityId" value={activityId} /> : null}
          <ConfirmSubmitButton
            formRef={closeFormRef}
            label="Fechar as presenças abertas deste contexto"
            title="Fechar todas as presenças abertas?"
            description={`Todos os participantes ainda com sessão aberta em "${contextLabel}" receberão o horário de encerramento do contexto.`}
            confirmLabel="Confirmar fechamento"
            tone="danger"
            variant="outline"
            size="sm"
            testId="monitor-close-sessions"
          />
          {/* F188 · S15: sem JavaScript o botão de confirmação não age; o envio direto só
              aparece nesse caso. Com `<noscript>`, o texto do botão ia duas vezes para quem
              lia a página como texto (leitor e extração), com o rótulo repetido. */}
          <button
            type="submit"
            className="hidden rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted [@media(scripting:none)]:inline-flex"
          >
            Fechar as presenças abertas deste contexto
          </button>
          <span className="text-xs text-muted-foreground">
            Quem esqueceu de sair recebe a saída no fim da atividade — o número é o mesmo sempre.
          </span>
        </form>

        {closeState ? (
          <p
            role={closeState.ok ? 'status' : 'alert'}
            data-testid="monitor-close-feedback"
            className={`text-xs ${closeState.ok ? 'text-success-strong' : 'text-destructive'}`}
          >
            {closeState.message}
          </p>
        ) : null}
      </div>
    </details>
    </>
  );
}
