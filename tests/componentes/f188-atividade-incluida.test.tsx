/**
 * FASE 188 — a atividade aberta reconhece quem já está inscrito no evento.
 *
 * "Minhas inscrições" dizia "Vem com a inscrição no evento", e o botão "Ver atividade" levava
 * a um quadro que convidava a "Inscrever-se no evento" — o mesmo convite de quem nunca se
 * inscreveu.
 */
import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';

import { ActivityRegistrationSidebar } from '@/components/events/activity-registration-sidebar';

type Props = ComponentProps<typeof ActivityRegistrationSidebar>;

const base: Props = {
  tenantSlug: 'ufba-demo',
  tenantName: 'UFBA',
  eventSlug: 'congresso-2026',
  activitySlug: 'abertura',
  requiresRegistration: false,
  remainingSeats: 299,
  waitlistEnabled: false,
  activityStatus: 'SCHEDULED',
  activityClosed: false,
  windowOpen: true,
  windowMessage: null,
  isFull: false,
  isAuthenticated: true,
  membershipStatus: 'ACTIVE',
  requiresMembership: false,
  canRegister: true,
  alreadyRegistered: null,
  myRegistrationId: null,
  loginHref: '/login',
};

describe('F188 — atividade aberta com inscrição no evento', () => {
  it('inscrito: diz que participa, leva às inscrições e à agenda, sem convite a se inscrever', () => {
    render(<ActivityRegistrationSidebar {...base} alreadyRegistered="CONFIRMED" myRegistrationId="01a229d7-aaaa" />);
    expect(screen.getByText('Você participa desta atividade')).toBeTruthy();
    expect(screen.queryByText('Inscrever-se no evento')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver minhas inscrições' }).getAttribute('href')).toBe(
      '/t/ufba-demo/minhas-inscricoes',
    );
    expect(screen.getByRole('link', { name: 'Ver minha agenda' })).toBeTruthy();
    // O rodapé não promete cancelar a atividade sozinha: ela sai com o evento.
    expect(screen.getByText(/sai junto se você cancelar o evento/)).toBeTruthy();
    expect(screen.queryByText(/pode ser cancelada/)).toBeNull();
  });

  it('vaga do evento retida: diz que aguarda confirmação', () => {
    render(<ActivityRegistrationSidebar {...base} alreadyRegistered="PENDING" myRegistrationId="01a229d7-aaaa" />);
    expect(screen.getByText('Sua inscrição no evento aguarda confirmação')).toBeTruthy();
    expect(screen.queryByText('Inscrever-se no evento')).toBeNull();
  });

  it('sem inscrição: continua o convite a se inscrever no evento', () => {
    render(<ActivityRegistrationSidebar {...base} />);
    expect(screen.getByText('Aberta a todos os inscritos no evento')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Inscrever-se no evento' })).toBeTruthy();
  });

  it('atividade que já aconteceu: fala no passado e não manda à agenda', () => {
    render(
      <ActivityRegistrationSidebar
        {...base}
        activityStatus="COMPLETED"
        activityClosed
        alreadyRegistered="CONFIRMED"
        myRegistrationId="01a229d7-aaaa"
      />,
    );
    expect(screen.getByText('Esta atividade já aconteceu')).toBeTruthy();
    expect(screen.getByText('Ela fazia parte da sua inscrição no evento.')).toBeTruthy();
    expect(screen.queryByText(/Está na sua agenda/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ver minha agenda' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver minhas inscrições' })).toBeTruthy();
    // Depois que aconteceu, não há o que cancelar: o rodapé fica só com o número.
    expect(screen.getByText('Inscrição #01a229d7')).toBeTruthy();
    expect(screen.queryByText(/cancelar/)).toBeNull();
  });

  it('acontecendo agora, com a vaga confirmada: pode ir direto', () => {
    render(
      <ActivityRegistrationSidebar {...base} activityStatus="IN_PROGRESS" activityClosed alreadyRegistered="CONFIRMED" />,
    );
    expect(screen.getByText('Acontecendo agora')).toBeTruthy();
  });

  it('acontecendo agora, com a vaga retida: não diz para ir direto', () => {
    render(
      <ActivityRegistrationSidebar {...base} activityStatus="IN_PROGRESS" activityClosed alreadyRegistered="PENDING" />,
    );
    expect(screen.getByText('Sua inscrição no evento aguarda confirmação')).toBeTruthy();
    expect(screen.queryByText(/pode ir direto/)).toBeNull();
  });

  it('sem inscrição e a atividade já passou: encerrada, sem convite a se inscrever', () => {
    render(<ActivityRegistrationSidebar {...base} activityStatus="COMPLETED" activityClosed />);
    expect(screen.getByText('Atividade encerrada')).toBeTruthy();
    expect(screen.queryByText('Inscrever-se no evento')).toBeNull();
  });
});
