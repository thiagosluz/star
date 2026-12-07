/**
 * FASE 185 — o formulário de decisão do comitê e o botão do certificado de palestrante.
 *
 *  • proposta de chamada: o aceite tem porta própria (Protocolo de aceite), e este
 *    formulário deixa de oferecer "Aceitar" — eram dois formulários que aceitavam a
 *    mesma proposta (ADR-664);
 *  • a confirmação lê a decisão em português, não o enum;
 *  • o botão do palestrante não traz mais a frase "Emissão indisponível por enquanto":
 *    quando ainda não dá, quem fala é a razão do domínio, e o botão não aparece (ADR-662).
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CertificateRequestButton } from '@/components/certificates/request-button';
import { DecisionForm } from '@/components/review/decision-form';
import type { ReviewConsensus } from '@/domain/review/review-rules';
import { decisionRecordedMessage } from '@/domain/review/review-ux-rules';

const CONSENSO: ReviewConsensus = {
  reviewCount: 1,
  distribution: { ACCEPT: 1, MINOR_REVISION: 0, MAJOR_REVISION: 0, REJECT: 0 },
  majorityRecommendation: 'ACCEPT',
  averageScore: 80,
  scoreStdDev: null,
  requiresDiscussion: false,
  discussionReasons: [],
};

function formulario(acceptViaProtocol: boolean, action = vi.fn(async () => ({ ok: true, message: decisionRecordedMessage('REJECTED') }))) {
  render(
    <DecisionForm
      tenantSlug="ufba"
      submissionId="s-1"
      consensus={CONSENSO}
      quorumSatisfied
      quorumMessage="1 parecer recebido — quórum atingido."
      suggested="ACCEPT"
      acceptViaProtocol={acceptViaProtocol}
      action={action}
    />,
  );
  return action;
}

describe('decisão do comitê', () => {
  it('artigo comum: as três decisões estão no formulário', () => {
    formulario(false);
    const opcoes = within(screen.getByRole('combobox', { name: /decisão/i })).getAllByRole('option');
    expect(opcoes.map((opcao) => opcao.textContent)).toEqual(['Selecione…', 'Aceitar', 'Solicitar revisão', 'Rejeitar']);
  });

  it('proposta de chamada: "Aceitar" sai daqui — o aceite é pelo Protocolo de aceite', () => {
    formulario(true);
    const opcoes = within(screen.getByRole('combobox', { name: /decisão/i })).getAllByRole('option');
    expect(opcoes.map((opcao) => opcao.textContent)).toEqual(['Selecione…', 'Solicitar revisão', 'Rejeitar']);
  });

  it('a confirmação depois de decidir diz a decisão em português', async () => {
    const action = formulario(true);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /decisão/i }), 'REJECTED');
    await userEvent.click(screen.getByRole('button', { name: /registrar decisão/i }));

    expect(action).toHaveBeenCalledOnce();
    expect(await screen.findByTestId('decision-recorded')).toHaveTextContent('Decisão registrada: trabalho rejeitado.');
    expect(screen.getByTestId('decision-recorded')).not.toHaveTextContent('REJECTED');
  });
});

describe('certificado de palestrante', () => {
  it('o botão não carrega uma segunda frase de "indisponível"', () => {
    render(
      <CertificateRequestButton
        tenantSlug="ufba"
        eventId="e-1"
        kind="SPEAKER"
        label="Emitir meu certificado de palestrante"
        action={vi.fn(async () => ({ ok: true, message: 'Certificado emitido.' }))}
      />,
    );
    expect(screen.getByRole('button', { name: 'Emitir meu certificado de palestrante' })).toBeEnabled();
    expect(screen.queryByText(/indisponível/i)).toBeNull();
  });
});
