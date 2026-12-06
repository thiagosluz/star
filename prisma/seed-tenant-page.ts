/**
 * A página pública da UFBA de demonstração (FASE 183) — separada do `seed.ts` para
 * o teste provar que ela passa pela MESMA validação do editor sem rodar o seed (que
 * recria as instituições de demonstração do zero).
 */
import type { TenantPageInput } from '../src/domain/tenancy/tenant-public-page';

export const UFBA_TENANT_PAGE: TenantPageInput = {
  title: 'Universidade Federal da Bahia',
  description:
    'Congressos, semanas acadêmicas e oficinas abertas à comunidade, com inscrição, certificado e programação num só lugar.',
  blocks: [
    {
      type: 'ABOUT',
      content: {
        title: 'Sobre a UFBA',
        body: 'Fundada em 1946, a Universidade Federal da Bahia reúne ensino, pesquisa e extensão em Salvador e no interior do estado. Aqui ficam os eventos abertos ao público: programação, inscrição e certificado.',
      },
    },
    { type: 'PAST_EVENTS', content: { title: 'Edições anteriores' } },
    {
      type: 'CONTACT',
      content: {
        title: 'Fale com a organização',
        address: 'Rua Augusto Viana, s/n — Canela, Salvador (BA)',
        email: 'eventos@ufba.example.test',
        phone: '(71) 3283-0000',
      },
    },
  ],
};
