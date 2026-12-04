'use client';

import { useActionState } from 'react';

import { openEventRegistrationAction } from '@/app/actions/event-lifecycle-actions';
import { ActionFeedback } from '@/components/ui/action-feedback';
import { SubmitButton } from '@/components/ui/submit-button';

/**
 * O último passo do guia de partida, como botão (FASE 176).
 *
 * É um `<form>` com a action do servidor: funciona sem JavaScript (o navegador
 * envia o formulário) e, com ele, mostra o estado de envio e a resposta no lugar.
 * A decisão de mostrar o botão é do servidor (`canOpenRegistrationFromGuide`); a
 * action relê os fatos, então um botão velho na tela não abre inscrição indevida.
 */
export function OpenRegistrationButton({ tenantSlug, eventId }: { tenantSlug: string; eventId: string }) {
  const [state, action] = useActionState(openEventRegistrationAction, null);

  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="eventId" value={eventId} />
      <SubmitButton
        label="Abrir inscrições agora"
        pendingLabel="Abrindo…"
        size="sm"
        data-testid="event-launch-open-registration"
      />
      <ActionFeedback state={state} testId="event-launch-open-registration" />
    </form>
  );
}
