import Link from 'next/link';
import { AlertCircle, CheckCircle2, LogIn, Users } from 'lucide-react';

import { RegistrationForm } from '@/components/events/registration-form';
import { publicRegistrationNotice, restrictedEventNotice } from '@/domain/events/public-registration-rules';
import { tenantPath } from '@/domain/tenancy/resolution';

/** Painel lateral de inscrição na página pública da atividade (estados aberto/fechado/bloqueado/espera). */
export function ActivityRegistrationSidebar({
  tenantSlug,
  tenantName,
  eventSlug,
  activitySlug,
  requiresRegistration,
  remainingSeats,
  waitlistEnabled,
  activityStatus,
  activityClosed,
  windowOpen,
  windowMessage,
  isFull,
  isAuthenticated,
  membershipStatus,
  requiresMembership,
  canRegister,
  alreadyRegistered,
  myRegistrationId,
  loginHref,
  priorConsent = null,
}: {
  tenantSlug: string;
  tenantName: string;
  eventSlug: string;
  activitySlug: string;
  requiresRegistration: boolean;
  remainingSeats: number | null;
  waitlistEnabled: boolean;
  activityStatus: string;
  activityClosed: boolean;
  windowOpen: boolean;
  windowMessage: string | null;
  isFull: boolean;
  isAuthenticated: boolean;
  membershipStatus: string | null;
  requiresMembership: boolean;
  canRegister: boolean;
  alreadyRegistered: 'PENDING' | 'CONFIRMED' | 'WAITLISTED' | null;
  myRegistrationId: string | null;
  loginHref: string;
  priorConsent?: { consentImage: boolean } | null;
}) {
  // Lista de espera não se aplica a atividade aberta; o que conta é a vaga retida ou confirmada.
  const includedByEvent = alreadyRegistered === 'CONFIRMED' || alreadyRegistered === 'PENDING';
  // O tempo verbal segue o relógio (`activityStatus` chega já calculado pela página): a
  // cerimônia de novembro não "está na sua agenda" em dezembro.
  const includedTitle =
    activityStatus === 'COMPLETED'
      ? 'Esta atividade já aconteceu'
      : alreadyRegistered === 'PENDING'
        ? 'Sua inscrição no evento aguarda confirmação'
        : activityStatus === 'IN_PROGRESS'
          ? 'Acontecendo agora'
          : 'Você participa desta atividade';
  const includedText =
    activityStatus === 'COMPLETED'
      ? 'Ela fazia parte da sua inscrição no evento.'
      : alreadyRegistered === 'PENDING'
        ? 'Ela vem com a inscrição no evento: assim que a organização confirmar a sua vaga, esta atividade estará na sua agenda.'
        : activityStatus === 'IN_PROGRESS'
          ? 'Ela faz parte da sua inscrição no evento — pode ir direto.'
          : 'Ela vem com a sua inscrição no evento — não precisa fazer mais nada. Está na sua agenda.';

  return (
    <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
      {!requiresRegistration && activityStatus !== 'CANCELED' && includedByEvent ? (
        // F188: quem já está inscrito no evento lia "Inscrever-se no evento" aqui — o mesmo
        // convite de quem nunca se inscreveu. A página de inscrição do evento já dizia "Sua
        // inscrição no evento está ativa"; esta passa a dizer o mesmo, com o caminho adiante.
        <div className="ef-card space-y-3 p-5" data-testid="activity-included-notice">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="size-4" aria-hidden />
            {includedTitle}
          </p>
          <p className="text-sm opacity-70">{includedText}</p>
          <Link
            href={tenantPath(tenantSlug, '/minhas-inscricoes')}
            className="ef-button w-full"
            data-testid="activity-included-registrations-link"
          >
            Ver minhas inscrições
          </Link>
          {activityStatus !== 'COMPLETED' ? (
            <Link href={tenantPath(tenantSlug, '/minha-agenda')} className="ef-button-outline w-full">
              Ver minha agenda
            </Link>
          ) : null}
        </div>
      ) : !requiresRegistration && !activityClosed ? (
        <div className="ef-card space-y-3 p-5" data-testid="activity-open-notice">
          <p className="flex items-center gap-2 font-medium">
            <Users className="size-4" aria-hidden />
            Aberta a todos os inscritos no evento
          </p>
          <p className="text-sm opacity-70">
            Esta atividade não tem inscrição individual: quem se inscreveu no evento participa dela automaticamente.
            {remainingSeats !== null ? ' O número de vagas é informativo.' : ''}
          </p>
          <Link
            href={tenantPath(tenantSlug, `/eventos/${eventSlug}/inscricao`)}
            className="ef-button w-full"
            data-testid="activity-event-registration-link"
          >
            Inscrever-se no evento
          </Link>
        </div>
      ) : activityClosed ? (
        <div className="ef-card space-y-2 p-5">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            {activityStatus === 'CANCELED'
              ? 'Atividade cancelada'
              : activityStatus === 'IN_PROGRESS'
                ? 'Atividade em andamento'
                : 'Atividade encerrada'}
          </p>
          <p className="text-sm opacity-70">
            {activityStatus === 'CANCELED'
              ? 'Esta atividade foi cancelada pela organização.'
              : activityStatus === 'IN_PROGRESS'
                ? 'Ela já começou: as inscrições se encerraram no início.'
                : 'Ela já aconteceu: as inscrições estão encerradas.'}
          </p>
        </div>
      ) : !windowOpen && !alreadyRegistered ? (
        <div className="ef-card space-y-2 p-5">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            Inscrições indisponíveis
          </p>
          <p className="text-sm opacity-70">{windowMessage}</p>
        </div>
      ) : !isAuthenticated ? (
        <div className="ef-card space-y-3 p-5">
          <p className="font-medium">Entre para se inscrever</p>
          <p className="text-sm opacity-70">
            Você precisa de uma conta na plataforma para reservar sua vaga. É rápido e vale para todas as
            instituições.
          </p>
          <Link href={loginHref} className="ef-button w-full">
            <LogIn className="size-4" aria-hidden />
            Entrar e continuar
          </Link>
          <Link
            href={`/signup?redirectTo=${encodeURIComponent(
              tenantPath(tenantSlug, `/eventos/${eventSlug}/atividades/${activitySlug}`),
            )}`}
            className="ef-button-outline w-full"
          >
            Criar conta
          </Link>
        </div>
      ) : membershipStatus === 'SUSPENDED' || membershipStatus === 'REMOVED' ? (
        <div className="ef-card space-y-2 p-5">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            Acesso bloqueado
          </p>
          <p className="text-sm opacity-70">
            Seu acesso a {tenantName} está bloqueado. Fale com a organização do evento.
          </p>
        </div>
      ) : requiresMembership && membershipStatus !== 'ACTIVE' ? (
        <div className="ef-card space-y-2 p-5" data-testid="activity-restricted">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            Restrito à comunidade
          </p>
          <p className="text-sm opacity-70">{restrictedEventNotice(tenantName)}</p>
        </div>
      ) : !canRegister ? (
        <div className="ef-card space-y-2 p-5">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            Inscrição não permitida
          </p>
          <p className="text-sm opacity-70">
            Seu perfil não tem permissão para se inscrever em atividades nesta instituição.
          </p>
        </div>
      ) : isFull && !waitlistEnabled && !alreadyRegistered ? (
        <div className="ef-card space-y-2 p-5" data-testid="activity-full">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden />
            Atividade lotada
          </p>
          <p className="text-sm opacity-70">
            Todas as vagas foram preenchidas e esta atividade não possui lista de espera. Entre em contato com
            a organização para verificar a possibilidade de abrir novas vagas.
          </p>
        </div>
      ) : (
        <>
          {membershipStatus !== 'ACTIVE' ? (
            <div className="ef-card space-y-1 p-4 text-xs opacity-80" data-testid="public-registration-notice">
              <p>{publicRegistrationNotice(tenantName)}</p>
            </div>
          ) : null}

          <RegistrationForm
            tenantSlug={tenantSlug}
            eventSlug={eventSlug}
            activitySlug={activitySlug}
            isWaitlist={isFull && waitlistEnabled}
            alreadyRegistered={alreadyRegistered}
            priorConsent={priorConsent}
          />
        </>
      )}

      {myRegistrationId && alreadyRegistered ? (
        <p className="ef-muted text-center text-xs">
          Inscrição #{myRegistrationId.slice(0, 8)}
          {/* A atividade aberta não se cancela sozinha: ela sai com o evento (a mesma frase de "Minhas inscrições").
              Depois que acontece, não há o que cancelar — fica só o número. */}
          {activityStatus === 'COMPLETED'
            ? null
            : requiresRegistration
              ? ' · pode ser cancelada em “Minhas inscrições”.'
              : ' · vem com a inscrição no evento — sai junto se você cancelar o evento.'}
        </p>
      ) : null}
    </aside>
  );
}
