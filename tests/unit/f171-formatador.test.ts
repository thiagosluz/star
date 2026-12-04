/** FASE 171 — formatador de data reaproveitado. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { MAX_CACHED_FORMATTERS, dateTimeFormat } from '../../src/domain/shared/intl-format';

describe('dateTimeFormat', () => {
  const instant = new Date('2026-12-03T23:30:00Z');

  it.each(['America/Bahia', 'America/Manaus', 'UTC'])('formata igual ao nativo em %s', (timeZone) => {
    const options = { dateStyle: 'short', timeStyle: 'short', timeZone } as const;
    expect(dateTimeFormat('pt-BR', options).format(instant)).toBe(
      new Intl.DateTimeFormat('pt-BR', options).format(instant),
    );
  });

  it('reaproveita, sem misturar fusos', () => {
    const bahia = dateTimeFormat('pt-BR', { timeZone: 'America/Bahia' });
    expect(dateTimeFormat('pt-BR', { timeZone: 'America/Bahia' })).toBe(bahia);
    expect(dateTimeFormat('pt-BR', { timeZone: 'UTC' })).not.toBe(bahia);
  });

  it('fuso inválido continua sendo erro, sempre', () => {
    for (const _ of [1, 2]) expect(() => dateTimeFormat('pt-BR', { timeZone: 'Marte/Olimpo' })).toThrow(RangeError);
  });

  it('passar do teto não quebra', () => {
    for (let i = 0; i <= MAX_CACHED_FORMATTERS; i += 1) dateTimeFormat('pt-BR', { fractionalSecondDigits: 1, era: undefined, [`x${i}`]: 1 } as never);
    expect(dateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(instant)).toBe('03/12/2026');
  });

  it('ninguém volta a construir um por linha', () => {
    const offenders = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .map((file) => file.split(path.sep).join('/'))
      .filter((file) => /\.tsx?$/.test(file) && !file.startsWith('generated/') && !file.startsWith('domain/shared/'))
      .filter((file) => readFileSync(`src/${file}`, 'utf8').includes('new Intl.DateTimeFormat('));
    expect(offenders).toEqual([]);
  });
});
