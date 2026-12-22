/**
 * FASE 201 — navegação e telas longas: as regras puras (as catracas moram em `catracas-de-codigo`).
 */
import { describe, expect, it } from 'vitest';

import {
  coverObjectPosition,
  focusFromPoint,
  normalizeFocusAxis,
} from '../../src/domain/media/cover-focus-rules';
import { ACCOUNT_SECTIONS, accountLoginPath } from '../../src/domain/platform/account-nav-rules';
import {
  groupPermissionChanges,
  permissionChangeSentence,
  type PermissionChangeEntry,
} from '../../src/domain/platform/permission-change-rules';

describe('as quatro partes da conta (ADR-721)', () => {
  it('cada parte tem endereço próprio, com página', () => {
    expect(ACCOUNT_SECTIONS.map((parte) => parte.label)).toEqual([
      'Perfil',
      'Segurança',
      'Avisos',
      'Privacidade',
    ]);
    expect(new Set(ACCOUNT_SECTIONS.map((parte) => parte.href)).size).toBe(4);
  });

  it('o login devolve para a parte pedida', () => {
    expect(accountLoginPath('/conta/seguranca')).toBe('/login?redirectTo=%2Fconta%2Fseguranca');
  });
});

describe('ponto de foco da capa (ADR-726)', () => {
  it('normaliza para 0–100 e volta ao centro no que não é número', () => {
    expect([0, 100, 33.4, -5, 140, '20'].map(normalizeFocusAxis)).toEqual([0, 100, 33, 0, 100, 20]);
    expect([null, undefined, '', 'topo', Number.NaN].map(normalizeFocusAxis)).toEqual([50, 50, 50, 50, 50]);
  });

  it('a resposta em cache, sem as colunas, corta pelo centro', () => {
    expect(coverObjectPosition()).toBe('50% 50%');
    expect(coverObjectPosition(10, 90)).toBe('10% 90%');
  });

  it('converte o clique em porcentagem da imagem', () => {
    const caixa = { left: 100, top: 50, width: 400, height: 200 };
    expect(focusFromPoint({ x: 200, y: 200 }, caixa)).toEqual({ x: 25, y: 75 });
    expect(focusFromPoint({ x: 0, y: 0 }, { ...caixa, width: 0 })).toEqual({ x: 50, y: 50 });
  });
});

describe('mudanças de permissão em frases (ADR-727)', () => {
  const entrada = (extra: Partial<PermissionChangeEntry> = {}): PermissionChangeEntry => ({
    id: 'a',
    personName: 'Ana',
    tenantName: 'UFBA',
    actorName: 'Carla',
    changes: { role: { from: null, to: 'ADMIN' } },
    createdAt: new Date('2026-12-20T12:00:00Z'),
    ...extra,
  });

  it('diz o papel e a instituição', () => {
    expect(permissionChangeSentence({ role: { to: 'ADMIN' } }, 'UFBA')).toMatch(/^recebeu o papel .+ em UFBA$/);
    expect(permissionChangeSentence({ role: { to: 'SUPERADMIN' } }, null)).toBe(
      'recebeu o papel Administração da plataforma',
    );
    expect(permissionChangeSentence({ revoked: { to: true } }, null)).toBe(
      'deixou a administração da plataforma',
    );
    expect(permissionChangeSentence({}, 'UFBA')).toBe('teve o acesso alterado em UFBA');
  });

  it('junta os iguais em sequência, e só eles', () => {
    const linhas = groupPermissionChanges([
      entrada({ id: '1', createdAt: new Date('2026-12-22T12:00:00Z') }),
      entrada({ id: '2' }),
      entrada({ id: '3', personName: 'Bruno' }),
      entrada({ id: '4' }),
    ]);
    expect(linhas.map((linha) => [linha.id, linha.person, linha.count])).toEqual([
      ['1', 'Ana', 2],
      ['3', 'Bruno', 1],
      ['4', 'Ana', 1],
    ]);
    expect(linhas[0]!.firstAt.toISOString()).toBe('2026-12-20T12:00:00.000Z');
  });

  it('conta apagada e ato sem autor continuam legíveis', () => {
    const [linha] = groupPermissionChanges([entrada({ personName: null, actorName: null })]);
    expect([linha!.person, linha!.actor]).toEqual(['Conta removida', 'Sistema']);
  });
});
