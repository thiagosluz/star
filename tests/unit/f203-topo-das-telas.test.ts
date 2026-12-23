/**
 * FASE 203 — o topo de todas as telas: nome, ícone, trilha e botões por uma regra só.
 * A varredura do código (nenhuma página escreve o próprio ícone) mora na `f78-topo-unico`.
 */
import { Award } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  EVENT_AREA_ICONS,
  TENANT_SCREENS,
  eventAreaCrumb,
  eventScreen,
  eventTrail,
  platformScreen,
  platformTrail,
  tenantScreen,
  tenantTrail,
} from '../../src/components/shell/screens';
import { MOBILE_NAV_ICONS } from '../../src/components/shell/mobile-bottom-nav';
import { buildPlatformNav, buildTenantNav } from '../../src/components/shell/tenant-nav';
import { PageHeader } from '../../src/components/ui/page-header';
import { EVENT_AREAS } from '../../src/domain/events/event-areas';
import type { Principal } from '../../src/domain/rbac/authorization';

const DONO: Principal = {
  userId: 'u',
  tenantId: 't',
  membershipStatus: 'ACTIVE',
  assignments: (['OWNER', 'PARTICIPANT', 'REVIEWER'] as const).map((role) => ({ role, scope: 'TENANT' })),
};
const EVENTO = { id: 'e1', title: 'Semana Acadêmica 2027' };

describe('a lista única de telas (ADR-737)', () => {
  it('o menu mostra o nome e o ícone que a tela abre', () => {
    const itens = buildTenantNav({ tenantSlug: 'x', principal: DONO }).flatMap((grupo) =>
      grupo.items.map((item) => ({ ...item, grupo: grupo.title })),
    );
    expect(itens.length).toBeGreaterThan(20);

    for (const item of itens) {
      const key = (Object.keys(TENANT_SCREENS) as (keyof typeof TENANT_SCREENS)[]).find(
        (chave) => `/t/x${TENANT_SCREENS[chave].path}` === item.href,
      );
      expect(key, item.href).toBeDefined();
      const topo = tenantScreen(key!);
      expect(topo.title === item.label || item.label.startsWith('Convite de'), item.label).toBe(true);
      expect(topo.eyebrow, item.label).toBe(item.grupo);
      expect((item.icon as { type: unknown }).type, item.label).toBe(topo.icon);
    }
  });

  it('o menu da plataforma segue a mesma regra', () => {
    const itens = buildPlatformNav().flatMap((grupo) => grupo.items);
    const metricas = itens.find((item) => item.href === '/superadmin/metricas');
    expect(metricas?.label).toBe(platformScreen('metricas').title);
    expect(platformScreen('metricas').eyebrow).toBe('Plataforma');
  });

  it('a barra do celular usa os ícones da lista', () => {
    const daLista = {
      home: 'painel',
      calendar: 'eventos',
      agenda: 'agenda',
      badge: 'cracha',
      ticket: 'inscricoes',
      scan: 'credenciamento',
      trophy: 'conquistas',
      committee: 'comite',
      people: 'participantes',
    } as const;
    for (const chave of Object.keys(MOBILE_NAV_ICONS) as (keyof typeof daLista)[]) {
      expect(MOBILE_NAV_ICONS[chave], chave).toBe(TENANT_SCREENS[daLista[chave]].icon);
    }
  });

  it('dois itens do mesmo grupo do menu não têm o mesmo ícone', () => {
    for (const grupo of buildTenantNav({ tenantSlug: 'x', principal: DONO, hasSponsorAccess: true })) {
      const icones = grupo.items.map((item) => (item.icon as { type: unknown }).type);
      expect(new Set(icones).size, grupo.title).toBe(icones.length);
    }
  });

  it('toda área do evento tem ícone, e o topo repete o nome do cartão com o evento em cima', () => {
    for (const area of EVENT_AREAS) {
      expect(EVENT_AREA_ICONS[area.id], area.id).toBeDefined();
      const topo = eventScreen(area.id, EVENTO.title);
      expect(topo.title).toBe(area.label);
      expect(topo.eyebrow).toBe(EVENTO.title);
    }
    expect(() => eventScreen('inexistente', 'x')).toThrow(/inexistente/);
    expect(() => eventAreaCrumb('x', 'e1', 'inexistente')).toThrow(/inexistente/);
  });
});

describe('a trilha sai da lista (ADR-739)', () => {
  it('dentro do evento passa sempre por Administração, Gestão de eventos e o nome do evento', () => {
    const trilha = eventTrail('x', EVENTO, eventAreaCrumb('x', 'e1', 'demandas'), { label: 'Colunas do quadro' });
    expect(trilha.map((item) => item.label)).toEqual([
      'Painel',
      'Administração',
      'Gestão de eventos',
      EVENTO.title,
      'Demandas da equipe',
      'Colunas do quadro',
    ]);
    expect(trilha.slice(0, -1).every((item) => item.href)).toBe(true);
    expect(trilha.at(-1)?.href).toBeUndefined();
  });

  it('na instituição e na plataforma, usa o nome da tela-mãe', () => {
    expect(tenantTrail('x', ['administracao', 'missoes'], { label: 'Engajamento' }).map((item) => item.label)).toEqual([
      'Painel',
      'Administração',
      'Missões',
      'Engajamento',
    ]);
    expect(platformTrail(['instituicoes'], { label: 'UFBA' })).toEqual([
      { label: 'Plataforma', href: '/superadmin/metricas' },
      { label: 'Instituições', href: '/superadmin/tenants' },
      { label: 'UFBA' },
    ]);
  });
});

describe('o cabeçalho decide tamanho, cor e lugar (ADR-738)', () => {
  it('o ícone sai com o mesmo tamanho e a cor da marca, sem a tela escolher', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { title: 'Certificados', icon: Award }));
    expect(html).toMatch(/<svg[^>]*class="[^"]*size-6 shrink-0 text-primary/);
    expect(html).toContain('aria-hidden="true"');
  });

  it('a foto do perfil público continua entrando pronta', () => {
    const html = renderToStaticMarkup(
      createElement(PageHeader, { title: 'Ana', icon: createElement('img', { src: '/a.png', alt: '' }) }),
    );
    expect(html).toContain('<img src="/a.png"');
  });

  it('as ações não dependem do comprimento da descrição para ficar à direita', () => {
    const html = renderToStaticMarkup(
      createElement(PageHeader, { title: 'X', description: 'y'.repeat(300), actions: createElement('a', null, 'Ação') }),
    );
    expect(html).toContain('flex flex-col gap-4 md:flex-row');
    expect(html).toContain('md:justify-end');
  });
});
