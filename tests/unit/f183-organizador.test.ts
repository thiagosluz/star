/**
 * FASE 183 — P1 do organizador: as regras puras por trás das telas.
 *
 *  • carga horária em HORAS (`parseWorkloadHours` × `formatWorkloadHoursInput`, ADR-649);
 *  • "Lotada" e "Em andamento" DERIVADOS, nunca escolhidos (`activityLiveStatus`, ADR-649);
 *  • fuso por LISTA, sem trocar o valor gravado em silêncio (ADR-648);
 *  • o aviso da página da instituição em rascunho (ADR-651);
 *  • a página da UFBA do seed passa pela MESMA validação do editor.
 */
import { describe, expect, it } from 'vitest';

import { UFBA_TENANT_PAGE } from '../../prisma/seed-tenant-page';
import {
  ACTIVITY_STATUS_CHOICES,
  activityLiveStatus,
  activityStatusForForm,
} from '@/domain/events/activity-rules';
import { formatWorkloadHoursInput, parseWorkloadHours } from '@/domain/events/schedule-ux-rules';
import { BRAZIL_TIME_ZONES, timeZoneLabel, timeZoneOptionsFor } from '@/domain/shared/time-zone-options';
import { tenantPageAdminNotice } from '@/domain/tenancy/tenant-page-editor';
import { validateTenantPage } from '@/domain/tenancy/tenant-public-page';

describe('carga horária em horas (ADR-649)', () => {
  it.each([
    ['4', 240],
    ['4h', 240],
    ['4 h', 240],
    ['1,5', 90],
    ['1.5', 90],
    ['1h30', 90],
    ['1:30', 90],
    ['1h 30min', 90],
    ['0,5', 30],
    ['90 min', 90],
    ['45min', 45],
  ])('"%s" vira %i minutos', (texto, minutos) => {
    expect(parseWorkloadHours(texto)).toBe(minutos);
  });

  it.each([[''], ['   '], ['0'], ['0h'], ['-2'], ['quatro'], ['1h75'], ['200 horas'], ['10001 min'], [null]])(
    '"%s" é recusado (null), sem virar zero',
    (texto) => {
      expect(parseWorkloadHours(texto as string | null)).toBeNull();
    },
  );

  it('o campo mostra o que a pessoa escreveria', () => {
    expect(formatWorkloadHoursInput(240)).toBe('4');
    expect(formatWorkloadHoursInput(90)).toBe('1,5');
    expect(formatWorkloadHoursInput(80)).toBe('1h20');
    expect(formatWorkloadHoursInput(5)).toBe('0h05');
    expect(formatWorkloadHoursInput(0)).toBe('');
  });

  it('ida e volta preserva os minutos', () => {
    for (const minutos of [30, 45, 60, 80, 90, 125, 240, 600]) {
      expect(parseWorkloadHours(formatWorkloadHoursInput(minutos))).toBe(minutos);
    }
  });
});

describe('situação da atividade: intenção escolhida, estado derivado (ADR-649)', () => {
  const inicio = new Date('2027-05-10T12:00:00Z');
  const fim = new Date('2027-05-10T14:00:00Z');
  const antes = new Date('2027-05-09T12:00:00Z');
  const base = { status: 'SCHEDULED', startsAt: inicio, endsAt: fim, capacity: 10, confirmedCount: 3, now: antes };

  it('o formulário só oferece Rascunho, Programada e Cancelada', () => {
    expect(ACTIVITY_STATUS_CHOICES.map((opcao) => opcao.value)).toEqual(['DRAFT', 'SCHEDULED', 'CANCELED']);
  });

  it('estado legado (FULL, IN_PROGRESS, COMPLETED) aparece no formulário como Programada', () => {
    expect(activityStatusForForm('FULL')).toBe('SCHEDULED');
    expect(activityStatusForForm('IN_PROGRESS')).toBe('SCHEDULED');
    expect(activityStatusForForm('COMPLETED')).toBe('SCHEDULED');
    expect(activityStatusForForm('DRAFT')).toBe('DRAFT');
    expect(activityStatusForForm('CANCELED')).toBe('CANCELED');
  });

  it('com vaga sobrando e antes do início: Programada', () => {
    expect(activityLiveStatus(base)).toBe('SCHEDULED');
  });

  it('lotada pelas inscrições, não pela escolha', () => {
    expect(activityLiveStatus({ ...base, confirmedCount: 10 })).toBe('FULL');
    expect(activityLiveStatus({ ...base, capacity: null, confirmedCount: 500 })).toBe('SCHEDULED');
    expect(activityLiveStatus({ ...base, capacity: 0, confirmedCount: 5 })).toBe('SCHEDULED');
  });

  it('o relógio vence a lotação: em andamento e encerrada', () => {
    expect(activityLiveStatus({ ...base, confirmedCount: 10, now: inicio })).toBe('IN_PROGRESS');
    expect(activityLiveStatus({ ...base, now: fim })).toBe('COMPLETED');
  });

  it('rascunho e cancelada passam como estão, mesmo no horário', () => {
    expect(activityLiveStatus({ ...base, status: 'DRAFT', now: inicio })).toBe('DRAFT');
    expect(activityLiveStatus({ ...base, status: 'CANCELED', now: fim })).toBe('CANCELED');
  });
});

describe('fuso por lista (ADR-648)', () => {
  it('os 16 fusos do Brasil, sem repetição, cada um com o deslocamento escrito', () => {
    expect(BRAZIL_TIME_ZONES).toHaveLength(16);
    expect(new Set(BRAZIL_TIME_ZONES.map((fuso) => fuso.value)).size).toBe(16);
    for (const fuso of BRAZIL_TIME_ZONES) {
      expect(fuso.label).toMatch(/\(UTC−\d\)$/);
      expect(() => new Intl.DateTimeFormat('pt-BR', { timeZone: fuso.value })).not.toThrow();
    }
  });

  it('fuso conhecido ou vazio: a lista como está', () => {
    expect(timeZoneOptionsFor('America/Bahia')).toEqual([...BRAZIL_TIME_ZONES]);
    expect(timeZoneOptionsFor(null)).toEqual([...BRAZIL_TIME_ZONES]);
  });

  it('fuso gravado fora da lista entra como primeira opção — a tela nunca troca o valor', () => {
    const opcoes = timeZoneOptionsFor('Europe/Lisbon');
    expect(opcoes[0]).toEqual({ value: 'Europe/Lisbon', label: 'Europe/Lisbon (fuso gravado)' });
    expect(opcoes).toHaveLength(17);
  });

  it('o rótulo pelo nome da cidade, ou o identificador cru', () => {
    expect(timeZoneLabel('America/Bahia')).toBe('Salvador, Bahia (UTC−3)');
    expect(timeZoneLabel('Europe/Lisbon')).toBe('Europe/Lisbon');
  });
});

describe('o aviso da página da instituição (ADR-651)', () => {
  it('sem página ou nunca publicada: avisa', () => {
    expect(tenantPageAdminNotice(null)?.title).toBe('A página da sua instituição ainda não está no ar');
    expect(
      tenantPageAdminNotice({ state: 'NEVER_PUBLISHED', publishedAt: null, isUpToDate: false }),
    ).not.toBeNull();
  });

  it('publicada (mesmo com mudança pendente): não avisa — o editor já diz isso', () => {
    const quando = new Date('2026-11-01T12:00:00Z');
    expect(tenantPageAdminNotice({ state: 'PUBLISHED', publishedAt: quando, isUpToDate: true })).toBeNull();
    expect(tenantPageAdminNotice({ state: 'CHANGES_PENDING', publishedAt: quando, isUpToDate: false })).toBeNull();
  });
});

describe('a página da UFBA do seed', () => {
  it('passa pela MESMA validação do editor', () => {
    const resultado = validateTenantPage(UFBA_TENANT_PAGE);
    expect(resultado.ok).toBe(true);
  });

  it('tem apresentação, edições anteriores e contato', () => {
    expect(UFBA_TENANT_PAGE.blocks!.map((bloco) => bloco.type)).toEqual(['ABOUT', 'PAST_EVENTS', 'CONTACT']);
  });
});
