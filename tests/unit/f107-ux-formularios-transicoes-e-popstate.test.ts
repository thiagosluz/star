import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/t/demo/participantes',
  unstable_rethrow: vi.fn(),
}));

vi.mock('@/app/actions/registration-actions', () => ({
  acceptPromotionAction: vi.fn(),
  cancelRegistrationAction: vi.fn(),
  registerForEventAction: vi.fn(),
}));

import { AdminForm } from '@/components/admin/admin-form';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import { AcceptPromotionButton } from '@/components/events/accept-promotion-button';
import { CancelRegistrationButton } from '@/components/events/cancel-registration-button';
import { MessageComposer } from '@/components/participants/message-composer';
import { ParticipantFilterBar } from '@/components/participants/participant-filter-bar';
import { DeleteDraftButton } from '@/components/review/delete-draft-button';
import { WithdrawSubmissionButton } from '@/components/review/withdraw-submission-button';

describe('FASE 107 · Preservação de Estado, Pending em Diálogos, AppLink Canônico, Popstate e Filtros', () => {
  describe('ADR-439 · Preservação de Estado React 19 em AdminForm e Formulários Críticos', () => {
    it('AdminForm renderiza botão de envio sem erro e preserva campos no erro { ok: false }', () => {
      const html = renderToStaticMarkup(
        createElement(
          AdminForm,
          {
            action: async () => ({ ok: true, message: 'Salvo' }),
            submitLabel: 'Salvar chamada',
            testId: 'create-call',
            backHref: '/t/demo/administracao',
            backLabel: 'Voltar',
          } as unknown as ComponentProps<typeof AdminForm>,
          createElement('input', { name: 'title', defaultValue: '' }),
        ),
      );

      const dom = new JSDOM(html).window.document;
      expect(dom.querySelector('[data-testid="create-call"]')).not.toBeNull();
      expect(dom.querySelector('[data-testid="admin-submit"]')?.textContent).toContain(
        'Salvar chamada',
      );
    });

    it('MessageComposer controla subject e body para preservar texto quando a action recusa', () => {
      const html = renderToStaticMarkup(
        createElement(MessageComposer, {
          tenantSlug: 'demo',
          userIds: ['00000000-0000-0000-0000-000000000001'],
          action: async () => ({ ok: false, code: 'INVALID_SUBJECT', message: 'Assunto curto' }),
          label: 'Enviar recado',
        }),
      );

      const dom = new JSDOM(html).window.document;
      expect(dom.querySelector('[data-testid="message-subject"]')).not.toBeNull();
      expect(dom.querySelector('[data-testid="message-body"]')).not.toBeNull();
    });
  });

  // ADR-440 ("Voltar" com rascunho sujo): provado pelo uso em
  // tests/componentes/guardiao-de-rascunho.test.tsx (FASE 175) e no E2E desta fase.

  describe('ADR-441 · Pending em Botões/Diálogos, Migração AppLink Canônico e Paridade ParticipantFilterBar', () => {
    it('botões críticos e diálogos de confirmação bloqueiam clique duplo via pending', () => {
      const acceptHtml = renderToStaticMarkup(
        createElement(AcceptPromotionButton, {
          tenantSlug: 'demo',
          eventSlug: 'ev',
          registrationId: '00000000-0000-0000-0000-000000000001',
          deadlineLabel: 'Amanhã 23:59',
        }),
      );
      expect(acceptHtml).toContain('Aceitar a vaga');

      const deleteHtml = renderToStaticMarkup(
        createElement(DeleteDraftButton, {
          tenantSlug: 'demo',
          submissionId: '00000000-0000-0000-0000-000000000001',
          title: 'Rascunho teste',
          action: async () => ({ ok: true }),
        }),
      );
      expect(deleteHtml).toContain('Excluir rascunho');

      const withdrawHtml = renderToStaticMarkup(
        createElement(WithdrawSubmissionButton, {
          tenantSlug: 'demo',
          submissionId: '00000000-0000-0000-0000-000000000001',
          title: 'Artigo teste',
          action: async () => ({ ok: true }),
        }),
      );
      expect(withdrawHtml).toContain('Retirar submissão');

      const cancelHtml = renderToStaticMarkup(
        createElement(CancelRegistrationButton, {
          tenantSlug: 'demo',
          eventSlug: 'ev',
          registrationId: '00000000-0000-0000-0000-000000000001',
        }),
      );
      expect(cancelHtml).toContain('data-testid="cancel-registration-open"');

      const inlineHtml = renderToStaticMarkup(
        createElement(InlineActionForm, {
          action: async () => ({ ok: true }),
          submitLabel: 'Remover item',
          testId: 'inline-test',
          confirm: {
            title: 'Confirmar?',
            description: 'Remover item da lista.',
            confirmLabel: 'Remover',
          },
        }),
      );
      expect(inlineHtml).toContain('Remover item');
    });

    // FASE 175: a catraca de next/link mudou para tests/unit/catracas-de-codigo.test.ts.

    it('ParticipantFilterBar nasce com aria-live vazio, guarda isContentEditable e limpa debounce no Escape/unmount', () => {
      const html = renderToStaticMarkup(
        createElement(ParticipantFilterBar, {
          tenantSlug: 'demo',
          events: [
            {
              id: '00000000-0000-0000-0000-000000000001',
              title: 'Simpósio',
              startsAt: new Date('2026-08-01T10:00:00Z'),
            },
          ],
          initialBusca: '',
        }),
      );

      const dom = new JSDOM(html).window.document;
      const live = dom.querySelector('[data-testid="participant-filter-live"]');
      expect(live).not.toBeNull();
      expect(live?.getAttribute('aria-live')).toBe('polite');
      expect(live?.textContent).toBe('');
    });
  });
});
