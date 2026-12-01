import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Award, CheckCircle2, Lock, LogIn, MessageSquareHeart } from 'lucide-react';

import { getTenantContext } from '@/lib/events/event-repository';
import { getRequestContext } from '@/lib/auth/session';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getEventSurveyForParticipant } from '@/lib/surveys/survey-service';
import { submitEventSurveyResponseAction } from '@/app/actions/survey-actions';
import { SurveyResponseForm } from '@/components/surveys/survey-response-form';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventSlug: string }>;
}): Promise<Metadata> {
  const { tenantSlug, eventSlug } = await params;
  const tenant = await getTenantContext(tenantSlug);
  if (!tenant) return { title: 'Pesquisa de satisfação' };

  const data = await getEventSurveyForParticipant({
    tenantId: tenant.tenantId,
    eventSlug,
    userId: null,
  });

  return {
    title: data ? `${data.survey.title} — ${data.tenantName}` : 'Pesquisa de satisfação',
  };
}

export default async function ParticipantEventSurveyPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventSlug: string }>;
}) {
  const { tenantSlug, eventSlug } = await params;
  const tenant = await getTenantContext(tenantSlug);
  if (!tenant) notFound();

  const ctx = await getRequestContext();
  const data = await getEventSurveyForParticipant({
    tenantId: tenant.tenantId,
    eventSlug,
    userId: ctx?.user.id ?? null,
  });

  if (!data) notFound();

  const eventHref = tenantPath(tenantSlug, `/eventos/${eventSlug}`);
  const surveyPath = tenantPath(tenantSlug, `/eventos/${eventSlug}/pesquisa`);
  const loginHref = `/entrar?next=${encodeURIComponent(surveyPath)}`;
  const certificatesHref = tenantPath(tenantSlug, '/certificados');

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link
          href={eventHref}
          className="inline-flex items-center gap-1.5 font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Voltar para o evento
        </Link>
        <span className="text-muted-foreground">{data.tenantName}</span>
      </div>

      <header className="space-y-2 rounded-xl border border-border bg-card p-6">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand">
          <MessageSquareHeart className="size-4" aria-hidden />
          Pesquisa pós-evento
        </div>
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          {data.survey.title}
        </h1>
        {data.survey.description ? (
          <p className="text-sm text-muted-foreground">{data.survey.description}</p>
        ) : null}
      </header>

      {!ctx ? (
        <section
          className="space-y-4 rounded-xl border border-border bg-card p-6 text-center"
          data-testid="survey-login-required"
        >
          <LogIn className="mx-auto size-8 text-brand" aria-hidden />
          <h2 className="text-base font-semibold text-foreground">
            Entre na sua conta para responder
          </h2>
          <p className="text-sm text-muted-foreground">
            Confirmamos apenas sua inscrição no evento para evitar respostas duplicadas.
            {data.survey.anonymousResponses
              ? ' O conteúdo da sua resposta permanece anônimo para a organização.'
              : ''}
          </p>
          <div className="pt-1">
            <Link
              href={loginHref}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            >
              <LogIn className="size-4" aria-hidden />
              Entrar para responder
            </Link>
          </div>
        </section>
      ) : data.alreadyResponded ? (
        <section
          className="space-y-4 rounded-xl border border-success/40 bg-card p-6 text-center"
          role="status"
          data-testid="survey-already-responded"
        >
          <CheckCircle2 className="mx-auto size-9 text-success-strong" aria-hidden />
          <h2 className="text-base font-semibold text-foreground">
            Obrigado! Sua resposta foi registrada
          </h2>
          <p className="text-sm text-muted-foreground">
            Agradecemos por compartilhar sua avaliação sobre {data.event.title}.
            {data.survey.xpReward > 0 ? ` (+${data.survey.xpReward} XP creditados)` : ''}
          </p>
          <div className="pt-1">
            <Link
              href={certificatesHref}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            >
              <Award className="size-4" aria-hidden />
              Ir para meus certificados
            </Link>
          </div>
        </section>
      ) : data.survey.status === 'CLOSED' ? (
        <section
          className="space-y-2 rounded-xl border border-border bg-card p-6 text-center"
          data-testid="survey-closed"
        >
          <Lock className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <h2 className="text-base font-semibold text-foreground">Pesquisa encerrada</h2>
          <p className="text-sm text-muted-foreground">
            Esta pesquisa de satisfação não está mais recebendo novas respostas.
          </p>
        </section>
      ) : !data.isEligible ? (
        <section
          className="space-y-2 rounded-xl border border-border bg-card p-6 text-center"
          data-testid="survey-not-eligible"
        >
          <Lock className="mx-auto size-8 text-muted-foreground" aria-hidden />
          <h2 className="text-base font-semibold text-foreground">
            Restrita a participantes inscritos
          </h2>
          <p className="text-sm text-muted-foreground">
            Não encontramos uma inscrição ativa da sua conta em {data.event.title}.
          </p>
        </section>
      ) : (
        <SurveyResponseForm
          tenantSlug={tenantSlug}
          eventSlug={eventSlug}
          anonymousResponses={data.survey.anonymousResponses}
          xpReward={data.survey.xpReward}
          questions={data.survey.questions}
          action={submitEventSurveyResponseAction}
        />
      )}
    </main>
  );
}
