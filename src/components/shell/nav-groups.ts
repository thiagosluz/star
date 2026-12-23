import { PLATFORM_HOME_PATH } from '@/domain/platform/platform-nav-rules';

/**
 * Os rótulos dos grupos de navegação. Moram fora de `tenant-nav.tsx` desde a FASE 203
 * porque a lista única de telas (`screens.ts`) precisa deles E é lida pelo menu — juntos,
 * os dois arquivos importariam um ao outro.
 */
export const TENANT_NAV_GROUPS = {
  geral: 'Geral',
  participacao: 'Minha participação',
  comite: 'Comitê científico',
  operacao: 'Operação',
} as const;

/** O rótulo de um grupo — o tipo que o `eyebrow` de uma tela pode receber. */
export type TenantNavGroup = (typeof TENANT_NAV_GROUPS)[keyof typeof TENANT_NAV_GROUPS];

/** O grupo das telas de `/superadmin`, que não pertencem a nenhuma instituição. */
export const PLATFORM_NAV_GROUP = 'Plataforma' as const;

/**
 * O primeiro item da trilha das telas internas da plataforma — com destino. Ele aponta para
 * as métricas, e não para `/superadmin`, que é só um `redirect` para lá.
 */
export const PLATFORM_CRUMB = {
  label: PLATFORM_NAV_GROUP,
  href: PLATFORM_HOME_PATH,
} as const satisfies { label: string; href: string };
