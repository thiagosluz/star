/**
 * FASE 194 — A tela "Minhas conquistas" responde "o que eu faço agora?".
 *
 * As regras de apresentação vivem em `achievements-view-rules.ts` e se provam aqui,
 * sem navegador: grupos pela situação, prazo dito como gente diz, uma frase por
 * missão, missão de revisor só para quem revisa, extrato sem eco, painel sem número
 * repetido, a sua posição fora do topo e a página do extrato completo.
 */
import { describe, expect, it } from 'vitest';

import {
  comparableText,
  isMissionForViewer,
  missionBoardSection,
  missionDeadlineLabel,
  missionTextView,
  rankingSelfRow,
  splitMissionBoard,
  xpEntryDetail,
  xpHistoryPage,
  xpPanelExtras,
  XP_HISTORY_PAGE_SIZE,
} from '@/domain/gamification/achievements-view-rules';
import { GAMIFICATION_FACTS, missionAudience } from '@/domain/gamification/gamification-facts';

const missao = (parcial: Partial<{ status: string; claimable: boolean; progress: number; locked: boolean; id: string }>) => ({
  id: 'x',
  status: 'NOT_STARTED',
  claimable: false,
  progress: 0,
  locked: false,
  ...parcial,
});

describe('F194 · missões em grupos pela situação (ADR-693)', () => {
  it('resgate disponível vence tudo; progresso real é "em andamento"; o resto é "para começar"', () => {
    expect(missionBoardSection(missao({ status: 'COMPLETED', claimable: true, progress: 3 }))).toBe('READY');
    expect(missionBoardSection(missao({ status: 'IN_PROGRESS', progress: 1 }))).toBe('IN_PROGRESS');
    expect(missionBoardSection(missao({ status: 'IN_PROGRESS', progress: 0 }))).toBe('AVAILABLE');
    expect(missionBoardSection(missao({ status: 'NOT_STARTED' }))).toBe('AVAILABLE');
  });

  it('travada nunca é "em andamento", mesmo com progresso; resgatada e expirada são passado', () => {
    expect(missionBoardSection(missao({ status: 'IN_PROGRESS', progress: 2, locked: true }))).toBe('AVAILABLE');
    expect(missionBoardSection(missao({ status: 'CLAIMED', progress: 1 }))).toBe('DONE');
    expect(missionBoardSection(missao({ status: 'EXPIRED' }))).toBe('DONE');
  });

  it('os grupos vêm na ordem da ação, sem grupo vazio, preservando a ordem de chegada', () => {
    const grupos = splitMissionBoard([
      missao({ id: 'a', status: 'CLAIMED', progress: 1 }),
      missao({ id: 'b' }),
      missao({ id: 'c', status: 'COMPLETED', claimable: true, progress: 1 }),
      missao({ id: 'd', locked: true }),
      missao({ id: 'e' }),
    ]);
    expect(grupos.map((g) => g.section)).toEqual(['READY', 'AVAILABLE', 'DONE']);
    expect(grupos[1]!.missions.map((m) => m.id)).toEqual(['b', 'd', 'e']);
    expect(grupos[0]!.label).toBe('Prontas para resgatar');
  });
});

describe('F194 · o prazo dito como gente diz', () => {
  const fuso = 'America/Bahia';
  const agora = new Date('2026-12-21T15:00:00Z'); // 12:00 em Salvador

  it('hoje e amanhã pelo dia do FUSO do evento; depois disso, a data', () => {
    expect(missionDeadlineLabel(new Date('2026-12-22T00:00:00Z'), agora, fuso)).toBe('Termina hoje às 21:00');
    expect(missionDeadlineLabel(new Date('2026-12-22T15:00:00Z'), agora, fuso)).toBe('Termina amanhã às 12:00');
    expect(missionDeadlineLabel(new Date('2026-12-25T15:00:00Z'), agora, fuso)).toBe('Até 25/12/2026, 12:00');
  });

  it('as 23h de Salvador ainda são "hoje", embora em UTC já seja o dia seguinte', () => {
    expect(missionDeadlineLabel(new Date('2026-12-22T02:00:00Z'), agora, fuso)).toBe('Termina hoje às 23:00');
  });
});

describe('F194 · uma frase por missão', () => {
  it('a descrição que já contém a instrução fica sozinha (número por extenso e pontuação não contam)', () => {
    expect(
      missionTextView({ description: 'Faça o credenciamento no evento.', instruction: 'Faça o credenciamento no evento' }),
    ).toEqual({ description: 'Faça o credenciamento no evento.', instruction: null });
    expect(missionTextView({ description: 'Conclua dois pareceres.', instruction: 'Conclua 2 pareceres' })).toEqual({
      description: 'Conclua dois pareceres.',
      instruction: null,
    });
    expect(
      missionTextView({
        description: 'Participe de três atividades com carga horária cumprida.',
        instruction: 'Participe de 3 atividades',
      }),
    ).toEqual({ description: 'Participe de três atividades com carga horária cumprida.', instruction: null });
  });

  it('a descrição que diz outra coisa mantém a instrução — é o que o contador mede', () => {
    expect(
      missionTextView({ description: 'Assista a uma atividade hoje.', instruction: 'Participe de uma atividade' }),
    ).toEqual({ description: 'Assista a uma atividade hoje.', instruction: 'Participe de uma atividade' });
  });

  it('sem descrição, a instrução é a frase', () => {
    expect(missionTextView({ description: '  ', instruction: 'Submeta um trabalho' })).toEqual({
      description: null,
      instruction: 'Submeta um trabalho',
    });
  });

  it('comparableText tira acento, pontuação e caixa', () => {
    expect(comparableText('Três Atividades!')).toBe('3 atividades');
  });
});

describe('F194 · missão de revisor só para quem revisa (ADR-694)', () => {
  it('o catálogo marca o parecer como público de revisores', () => {
    expect(missionAudience('REVIEW_COMPLETED')).toBe('REVIEWER');
    expect(missionAudience('CHECKIN')).toBeNull();
    const marcados = GAMIFICATION_FACTS.filter((fact) => fact.audience === 'REVIEWER').map((fact) => fact.id);
    expect(marcados).toEqual(['review-completed', 'reviewer-top']);
  });

  it('quem não revisa não vê — a menos que já tenha feito algo nela', () => {
    const base = { audience: 'REVIEWER' as const, canReview: false };
    expect(isMissionForViewer({ ...base, progress: 0, status: 'NOT_STARTED' })).toBe(false);
    expect(isMissionForViewer({ ...base, progress: 1, status: 'IN_PROGRESS' })).toBe(true);
    expect(isMissionForViewer({ ...base, progress: 0, status: 'CLAIMED' })).toBe(true);
    expect(isMissionForViewer({ audience: 'REVIEWER', canReview: true, progress: 0, status: 'NOT_STARTED' })).toBe(true);
    expect(isMissionForViewer({ audience: null, canReview: false, progress: 0, status: 'NOT_STARTED' })).toBe(true);
  });
});

describe('F194 · o extrato sem eco', () => {
  it('motivo igual ao rótulo não vira detalhe; o " · N XP" sai sempre', () => {
    expect(xpEntryDetail('Credenciamento no evento · 50 XP', 'Credenciamento no evento')).toBeNull();
    expect(xpEntryDetail('Certificado emitido · 50 XP', 'Certificado emitido')).toBeNull();
    expect(xpEntryDetail(null, 'Bônus')).toBeNull();
  });

  it('o que sobra depois do rótulo, com a primeira letra maiúscula', () => {
    expect(xpEntryDetail('Inscrição confirmada em atividade · 30 XP', 'Inscrição confirmada')).toBe('Em atividade');
    expect(xpEntryDetail('Trabalho aceito pelo comitê científico · 500 XP', 'Trabalho aceito')).toBe(
      'Pelo comitê científico',
    );
  });

  it('o que vem depois do travessão; texto livre fica inteiro', () => {
    expect(
      xpEntryDetail('Credenciamento — Minicurso: Escrita científica · 50 XP', 'Credenciamento no evento'),
    ).toBe('Minicurso: Escrita científica');
    expect(xpEntryDetail('Missão concluída: Voz científica · 200 XP', 'Missão resgatada')).toBe(
      'Missão concluída: Voz científica',
    );
    expect(xpEntryDetail('Sorteado na 1ª posição', 'Sorteio')).toBe('Sorteado na 1ª posição');
  });
});

describe('F194 · painel de nível sem número repetido', () => {
  it('temporada só quando difere do total; maior ofensiva só quando é maior que a atual', () => {
    expect(xpPanelExtras({ totalXp: 1510, seasonXp: 1510, currentStreak: 1, longestStreak: 1 })).toEqual({
      showSeason: false,
      showLongestStreak: false,
    });
    expect(xpPanelExtras({ totalXp: 1510, seasonXp: 300, currentStreak: 1, longestStreak: 4 })).toEqual({
      showSeason: true,
      showLongestStreak: true,
    });
  });
});

describe('F194 · a sua posição fora do topo', () => {
  it('aparece só quando a pessoa pontuou e não está na lista mostrada', () => {
    expect(rankingSelfRow({ shownUserIds: ['a', 'b'], userId: 'eu', position: 14, xp: 320 })).toEqual({
      position: 14,
      xp: 320,
    });
    expect(rankingSelfRow({ shownUserIds: ['a', 'eu'], userId: 'eu', position: 2, xp: 900 })).toBeNull();
    expect(rankingSelfRow({ shownUserIds: ['a'], userId: 'eu', position: null, xp: 0 })).toBeNull();
  });
});

describe('F194 · o extrato completo, por página (ADR-695)', () => {
  it('página presa entre 1 e a última; lixo vira 1', () => {
    expect(xpHistoryPage(undefined, 60)).toEqual({ page: 1, pages: 3, skip: 0 });
    expect(xpHistoryPage('2', 60)).toEqual({ page: 2, pages: 3, skip: XP_HISTORY_PAGE_SIZE });
    expect(xpHistoryPage('99', 60).page).toBe(3);
    expect(xpHistoryPage('-4', 60).page).toBe(1);
    expect(xpHistoryPage('abc', 0)).toEqual({ page: 1, pages: 1, skip: 0 });
  });
});
