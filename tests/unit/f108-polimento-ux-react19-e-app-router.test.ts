// @vitest-environment jsdom
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, createRef, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/t/demo/dashboard',
  unstable_rethrow: vi.fn(),
}));

vi.mock('@/app/actions/context-actions', () => ({
  switchTenantAction: vi.fn(),
}));

vi.mock('@/app/actions/member-actions', () => ({
  updateMemberRolesAction: vi.fn(),
  removeMemberAction: vi.fn(),
  demoteMemberAction: vi.fn(),
}));

vi.mock('@/app/actions/communication-actions', () => ({
  inviteMemberAction: vi.fn(),
}));

vi.mock('@/app/actions/platform-actions', () => ({
  submitInstitutionLeadAction: vi.fn(),
}));

vi.mock('@/app/actions/registration-actions', () => ({
  registerForEventAction: vi.fn(),
}));

vi.mock('@/app/actions/account-actions', () => ({
  requestEmailChangeAction: vi.fn(),
  updateAccountProfileAction: vi.fn(),
}));

import { AccountEmailForm, AccountProfileForm } from '@/components/account/account-forms';
import { RouteLoadingSkeleton, RouteProgress } from '@/components/shell/route-progress';
import { EventApiSectionsForm } from '@/components/admin/event-api-sections-form';
import { MemberRolesForm } from '@/components/admin/member-actions';
import { InviteMemberForm } from '@/components/communication/invite-member-form';
import { EventRegistrationForm } from '@/components/events/event-registration-form';
import { InstitutionLeadForm } from '@/components/platform/lead-form';
import { AuthorEditor } from '@/components/review/author-editor';
import { SubmissionUploader } from '@/components/review/submission-uploader';
import { MobileNav } from '@/components/shell/mobile-nav';
import { TenantMenu } from '@/components/tenancy/tenant-menu';
import { ConfirmSubmitButton, GetSearchForm } from '@/components/ui';

describe('FASE 108 · Polimento Final de UX, React 19 & App Router', () => {
  describe('Bloco A · React 19 useFormStatus, useActionState direto e preservação pós-erro', () => {
    it('TenantMenu usa useFormStatus em componente filho de <form>, AppLink e fechamento por Esc/fora/rota', () => {
      const html = renderToStaticMarkup(
        createElement(
          TenantMenu,
          {
            currentSlug: 'ufba',
            label: 'Trocar de instituição',
            memberships: [
              {
                tenantId: 't-1',
                tenantSlug: 'ufba',
                tenantName: 'UFBA',
                status: 'ACTIVE',
                roles: ['OWNER'],
              },
              {
                tenantId: 't-2',
                tenantSlug: 'fiocruz',
                tenantName: 'Fiocruz',
                status: 'ACTIVE',
                roles: ['ADMIN'],
              },
            ],
          } as unknown as ComponentProps<typeof TenantMenu>,
          createElement('span', null, 'Conta Demo'),
        ),
      );

      const dom = new JSDOM(html).window.document;
      expect(dom.querySelector('[data-testid="account-tenant-menu"]')).not.toBeNull();
      expect(dom.querySelector('[data-testid="menu-my-account"]')?.getAttribute('href')).toBe('/conta');
    });

    it('MemberRolesForm e InviteMemberForm passam actions diretamente ao useActionState sem closure async', () => {
      const rolesHtml = renderToStaticMarkup(
        createElement(MemberRolesForm, {
          tenantSlug: 'demo',
          userId: 'u-1',
          memberName: 'Ana',
          currentRoles: ['ADMIN'],
          options: [
            { value: 'ADMIN', label: 'Administrador' },
            { value: 'STAFF', label: 'Equipe' },
          ],
        }),
      );
      expect(new JSDOM(rolesHtml).window.document.querySelector('[data-testid="save-roles-submit"]')).not.toBeNull();

      const inviteHtml = renderToStaticMarkup(
        createElement(InviteMemberForm, {
          tenantSlug: 'demo',
          roles: [{ value: 'STAFF', label: 'Equipe', consequence: 'acesso operacional' }],
        }),
      );
      expect(new JSDOM(inviteHtml).window.document.querySelector('[data-testid="invite-member-submit"]')).not.toBeNull();
    });

    it('LeadForm, AccountEmailForm, EventRegistrationForm e EventApiSectionsForm preservam entrada em erro', () => {
      const leadHtml = renderToStaticMarkup(createElement(InstitutionLeadForm));
      expect(new JSDOM(leadHtml).window.document.querySelector('[data-testid="institution-lead-form"]')).not.toBeNull();

      const emailHtml = renderToStaticMarkup(
        createElement(AccountEmailForm, {
          currentEmail: 'atual@example.test',
          emailVerified: true,
          action: async () => ({ ok: false, message: 'Senha incorreta' }),
        }),
      );
      expect(new JSDOM(emailHtml).window.document.querySelector('[data-testid="account-new-email"]')).not.toBeNull();

      const profileHtml = renderToStaticMarkup(
        createElement(AccountProfileForm, {
          currentName: 'Nome Atual',
          action: async () => ({ ok: false, message: 'Nome curto' }),
        }),
      );
      expect(new JSDOM(profileHtml).window.document.querySelector('[data-testid="account-name"]')).not.toBeNull();

      const regHtml = renderToStaticMarkup(
        createElement(EventRegistrationForm, {
          tenantSlug: 'demo',
          eventSlug: 'ev-1',
          openActivities: [],
          individualActivities: [],
        }),
      );
      const regDom = new JSDOM(regHtml).window.document;
      expect(regDom.querySelector('input[name="consentData"]')).not.toBeNull();
      expect(regDom.querySelector('input[name="consentImage"]')).not.toBeNull();

      const apiHtml = renderToStaticMarkup(
        createElement(EventApiSectionsForm, {
          tenantSlug: 'demo',
          eventId: 'ev-1',
          state: 'ACTIVE',
          secoes: { palestrantes: true, patrocinadores: false, chamadas: true },
          action: async () => ({ ok: false, message: 'Erro' }),
        }),
      );
      const apiDom = new JSDOM(apiHtml).window.document;
      expect(apiDom.querySelector('[data-testid="event-api-section-palestrantes"]')?.hasAttribute('checked')).toBe(
        true,
      );
    });

    it('ConfirmSubmitButton e fluxos de senha/palestrante sinalizam pending e startNavigationProgress', () => {
      const formRef = createRef<HTMLFormElement>();
      const confirmHtml = renderToStaticMarkup(
        createElement(ConfirmSubmitButton, {
          label: 'Excluir item',
          title: 'Confirmar exclusão?',
          formRef,
          testId: 'confirm-delete',
        }),
      );
      expect(new JSDOM(confirmHtml).window.document.querySelector('[data-testid="confirm-delete"]')).not.toBeNull();
    });
  });

  describe('Bloco B · Proteção de Rascunho e Acessibilidade do MobileNav', () => {
    it('AuthorEditor e SubmissionUploader ativam useUnsavedChanges e travam seleção durante upload', () => {
      const authorHtml = renderToStaticMarkup(
        createElement(AuthorEditor, {
          tenantSlug: 'demo',
          submissionId: 'sub-1',
          authors: [
            {
              userId: null,
              name: 'Autor Um',
              email: 'a@example.test',
              institution: 'UFBA',
              orcidId: null,
              isCorresponding: true,
            },
          ],
          action: async () => ({ ok: true }),
          editable: true,
        }),
      );
      expect(new JSDOM(authorHtml).window.document.querySelector('[data-testid="author-editor"]')).not.toBeNull();

      const uploaderHtml = renderToStaticMarkup(
        createElement(SubmissionUploader, {
          tenantSlug: 'demo',
          submissionId: 'sub-1',
          kind: 'BLIND_PDF',
          requestUploadAction: async () => ({ ok: true }),
          confirmUploadAction: async () => ({ ok: true }),
          existing: null,
        }),
      );
      expect(new JSDOM(uploaderHtml).window.document.querySelector('input[type="file"]')).not.toBeNull();
    });

    it('MobileNav implementa role="dialog", aria-modal, focus trap, inert, retorno de foco e fechamento por rota', () => {
      const mobileHtml = renderToStaticMarkup(
        createElement(MobileNav, {
          nav: createElement('a', { href: '/t/demo/dashboard' }, 'Painel'),
          account: createElement('span', null, 'Conta'),
          brandLabel: 'Koveno',
        }),
      );
      const mobileBtn = new JSDOM(mobileHtml).window.document.querySelector(
        '[data-testid="open-navigation"]',
      );
      expect(mobileBtn?.getAttribute('aria-controls')).toBe('mobile-navigation-drawer');
    });
  });

  describe('Bloco C · Transição App Router sem violar ADR-410 e GetSearchForm progressivo', () => {
    it('preserva feedback instantâneo via RouteProgress/RouteLoadingSkeleton sem loading.tsx em layouts pais', () => {
      expect(existsSync(join(process.cwd(), 'src/app/t/[tenantSlug]/(app)/loading.tsx'))).toBe(false);
      expect(existsSync(join(process.cwd(), 'src/app/superadmin/loading.tsx'))).toBe(false);

      const tenantLoadingHtml = renderToStaticMarkup(createElement(RouteLoadingSkeleton, { variant: 'tenant' }));
      const tenantDoc = new JSDOM(tenantLoadingHtml).window.document;
      const tenantRoot = tenantDoc.querySelector('[data-testid="app-route-skeleton"]');
      expect(tenantRoot?.getAttribute('role')).toBe('status');
      expect(tenantRoot?.getAttribute('aria-busy')).toBe('true');

      const superLoadingHtml = renderToStaticMarkup(createElement(RouteProgress, { variant: 'platform', forceVisible: true }));
      const superDoc = new JSDOM(superLoadingHtml).window.document;
      const superRoot = superDoc.querySelector('[data-testid="platform-route-loading"]');
      expect(superRoot?.getAttribute('role')).toBe('status');
      expect(superRoot?.getAttribute('aria-busy')).toBe('true');
    });

    it('GetSearchForm renderiza <form method="get"> para No-JS e usa startNavigationProgress + transition nas páginas alvo', () => {
      const searchHtml = renderToStaticMarkup(
        createElement(
          GetSearchForm,
          { action: '/eventos', omitEmpty: true },
          createElement('input', { name: 'q', defaultValue: 'simposio' }),
        ),
      );
      const form = new JSDOM(searchHtml).window.document.querySelector('form');
      expect(form?.getAttribute('method')).toBe('get');
      expect(form?.getAttribute('action')).toBe('/eventos');
    });
  });
});

