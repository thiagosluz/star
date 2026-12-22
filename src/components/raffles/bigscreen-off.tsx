import { MonitorOff } from 'lucide-react';
import Link from 'next/link';

import { BIGSCREEN_OFF_MESSAGE, BIGSCREEN_OFF_TITLE } from '@/domain/raffles/stage-rules';
import { tenantPath } from '@/domain/tenancy/resolution';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  O TELÃO DESLIGADO NÃO É UM 404 (E37 · FASE 51)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O organizador testa o endereço ANTES do evento. Se o palco desligado respondesse
 *  "não encontrado", ele não teria como distinguir "eu desliguei" de "o endereço está
 *  errado" — duas situações opostas, com ações opostas: ligar o telão, ou conferir o
 *  link. Por isso a página RESPONDE, diz que está desligada e mostra o caminho de
 *  volta. O que ela não faz é contar nada do sorteio: nem o título do prêmio, nem
 *  quem concorre.
 */
export function BigscreenOff({ tenantSlug, eventId }: { tenantSlug: string; eventId: string }) {
  return (
    <main
      className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-4 p-8 text-center"
      data-testid="stage-off"
    >
      <MonitorOff className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="text-2xl font-semibold tracking-tight" data-testid="stage-off-title">
        {BIGSCREEN_OFF_TITLE}
      </h1>
      <p className="text-sm text-muted-foreground" data-testid="stage-off-message">
        {BIGSCREEN_OFF_MESSAGE}
      </p>
      {/*
        O caminho de volta é o que torna a página útil para quem ORGANIZA: ele chega
        aqui pelo endereço que vai projetar, vê que está fora do ar e tem como ligar.
        Quem não tem permissão chega na tela de sorteios e é barrado lá — a guarda é do
        servidor, não deste link.
      */}
      <Link
        href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/sorteios`)}
        className="inline-flex min-h-6 items-center text-sm underline underline-offset-4"
        data-testid="stage-off-organizer-link"
      >
        Organização: ligar o telão
      </Link>
    </main>
  );
}
