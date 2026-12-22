/**
 * FASE 186 — testes de comportamento dos componentes alterados no Bloco A.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/administracao',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { AdminForm } from '@/components/admin/admin-form';
import { ActivityCreateFields } from '@/components/admin/activity-create-fields';
import { TrackIdentityFields } from '@/components/admin/track-identity-fields';
import { RoleCertificatesBatchPanel } from '@/components/certificates/role-certificates-batch-panel';
import { DecisionForm } from '@/components/review/decision-form';

describe('F186 · componentes dos fluxos que escrevem', () => {
  it('AdminForm mostra uma única mensagem após salvar e envia o valor do botão clicado', async () => {
    const received: string[] = [];
    const action = vi.fn(async (_prev: unknown, formData: FormData) => {
      received.push(String(formData.get('afterSave') ?? ''));
      return { ok: true as const, message: 'Salvo com sucesso.' };
    });

    render(
      <AdminForm
        action={action}
        submitLabel="Criar atividade"
        submitName="afterSave"
        submitValue="redirect"
        secondarySubmit={{
          label: 'Salvar e adicionar outra',
          name: 'afterSave',
          value: 'stay',
          testId: 'admin-submit-stay',
        }}
        testId="create-activity"
      >
        <ActivityCreateFields
          activityTypes={[{ value: 'LECTURE', label: 'Palestra' }]}
          roomOptions={[{ value: '', label: 'Sem sala' }]}
          hasRooms={false}
          roomsHref="/t/ufba/salas"
          defaultStartLocal="2026-11-10T09:00"
          defaultEndLocal="2026-11-10T11:00"
        />
      </AdminForm>,
    );

    const tituloInput = screen.getByLabelText('Título') as HTMLInputElement;
    const slugInput = screen.getByLabelText('Identificador') as HTMLInputElement;
    fireEvent.change(tituloInput, { target: { value: 'Oficina de Testes' } });
    expect(slugInput.value).toBe('oficina-de-testes');

    await act(async () => {
      fireEvent.click(screen.getByTestId('admin-submit-stay'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('create-activity-feedback')).toHaveTextContent('Salvo com sucesso.');
    });
    expect(screen.queryByTestId('create-activity-toast')).not.toBeInTheDocument();
    expect(received[0]).toBe('stay');
    expect(tituloInput.value).toBe('');
    expect(slugInput.value).toBe('');

    fireEvent.change(tituloInput, { target: { value: 'Segunda Atividade' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('admin-submit'));
    });

    await waitFor(() => {
      expect(received).toHaveLength(2);
    });
    expect(received[1]).toBe('redirect');
  });

  it('TrackIdentityFields exibe Nome antes de Identificador e deriva o identificador sem sobrescrever edição manual', () => {
    render(
      <form>
        <TrackIdentityFields />
      </form>,
    );

    const nome = screen.getByLabelText('Nome') as HTMLInputElement;
    const slug = screen.getByLabelText('Identificador') as HTMLInputElement;

    expect(nome.compareDocumentPosition(slug) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(nome, { target: { value: 'Engenharia de Software' } });
    expect(slug.value).toBe('engenharia-de-software');

    fireEvent.change(slug, { target: { value: 'es-custom' } });
    fireEvent.change(nome, { target: { value: 'Sistemas Distribuídos' } });
    expect(slug.value).toBe('es-custom');
  });

  it('RoleCertificatesBatchPanel substitui Revalidar por Verificar novos e explica o botão', () => {
    render(
      <RoleCertificatesBatchPanel
        tenantSlug="ufba"
        eventId="11111111-1111-4111-8111-111111111111"
        action={async () => ({ ok: true, message: 'ok' })}
        groups={[
          {
            kind: 'AUTHOR',
            totalPeople: 2,
            alreadyIssued: 2,
            pendingToIssue: 0,
            sampleNames: ['Ana', 'Bruno'],
          },
        ]}
      />,
    );

    expect(screen.getByTestId('role-cert-submit-author')).toHaveTextContent('Verificar novos Autores (2)');
    expect(screen.queryByText(/Revalidar/)).not.toBeInTheDocument();
    expect(screen.getByTestId('role-cert-recheck-hint-author')).toHaveTextContent(
      /sem duplicar certificados já emitidos/i,
    );
  });

  it('DecisionForm formata média e desvio com vírgula decimal em pt-BR', () => {
    render(
      <DecisionForm
        tenantSlug="ufba"
        submissionId="22222222-2222-4222-8222-222222222222"
        quorumSatisfied
        quorumMessage="Quórum completo"
        suggested="ACCEPT"
        action={async () => ({ ok: true, message: 'ok' })}
        consensus={{
          reviewCount: 2,
          averageScore: 80,
          scoreStdDev: 5.5,
          majorityRecommendation: 'ACCEPT',
          distribution: { ACCEPT: 2, MINOR_REVISION: 0, MAJOR_REVISION: 0, REJECT: 0 },
          requiresDiscussion: false,
          discussionReasons: [],
        }}
      />,
    );

    expect(screen.getByText(/média 80,0/i)).toBeInTheDocument();
    expect(screen.getByText(/desvio 5,5/i)).toBeInTheDocument();
    expect(screen.queryByText(/80\.0|5\.5/)).not.toBeInTheDocument();
  });
});
