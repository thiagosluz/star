import { describe, expect, it } from 'vitest';

import {
  HOME_INSTITUTION_HIGHLIGHTS,
  HOME_JOURNEY_HEADING,
  HOME_JOURNEY_PILLARS,
  INSTITUTION_DIFFERENTIALS,
  INSTITUTION_LIFECYCLE_STAGES,
  INSTITUTION_PLANS,
} from '@/domain/platform/public-showcase-content';

describe('FASE 155 — Catálogo das vitrines públicas (/ e /para-instituicoes)', () => {
  it('mantém o título da jornada compatível com /toda a jornada do evento/i e cobre 4 pilares completos', () => {
    expect(HOME_JOURNEY_HEADING).toMatch(/toda a jornada do evento/i);
    expect(HOME_JOURNEY_PILLARS).toHaveLength(4);

    const ids = new Set(HOME_JOURNEY_PILLARS.map((p) => p.id));
    expect(ids.size).toBe(4);

    const joined = HOME_JOURNEY_PILLARS.map((p) => `${p.title} ${p.description}`).join(' ');
    expect(joined).toMatch(/agenda/i);
    expect(joined).toMatch(/offline|sem internet/i);
    expect(joined).toMatch(/anais/i);
    expect(joined).toMatch(/nps|pesquisa de satisfação/i);
  });

  it('destaca 6 benefícios institucionais na vitrine principal sem jargão de infraestrutura (Row-Level Security)', () => {
    expect(HOME_INSTITUTION_HIGHLIGHTS).toHaveLength(6);

    const joined = HOME_INSTITUTION_HIGHLIGHTS.join(' ');
    expect(joined).not.toMatch(/row-level security/i);
    expect(joined).toMatch(/LGPD/i);
    expect(joined).toMatch(/Mídia Kit/i);
    expect(joined).toMatch(/fomento/i);
    expect(joined).toMatch(/Anais/i);
    expect(joined).toMatch(/NPS/i);
  });

  it('organiza os diferenciais institucionais em grade simétrica 3x3 (9 cards) cobrindo os módulos entregues', () => {
    expect(INSTITUTION_DIFFERENTIALS).toHaveLength(9);

    const ids = new Set(INSTITUTION_DIFFERENTIALS.map((d) => d.id));
    expect(ids.size).toBe(9);

    const allText = INSTITUTION_DIFFERENTIALS.map(
      (d) => `${d.badge} ${d.title} ${d.description}`,
    ).join(' ');

    expect(allText).not.toMatch(/row-level security/i);
    expect(allText).toMatch(/Mídia Kit/i);
    expect(allText).toMatch(/CNPq|CAPES|fomento/i);
    expect(allText).toMatch(/OAI-PMH|BibTeX|Anais/i);
    expect(allText).toMatch(/offline-first/i);
    expect(allText).toMatch(/Estúdio de Certificados/i);
    expect(allText).toMatch(/NPS/i);
    expect(allText).toMatch(/Kanban/i);
  });

  it('estrutura a jornada institucional nas 3 etapas (Antes, Durante e Depois) com itens distintos', () => {
    expect(INSTITUTION_LIFECYCLE_STAGES.map((s) => s.id)).toEqual([
      'antes',
      'durante',
      'depois',
    ]);

    for (const stage of INSTITUTION_LIFECYCLE_STAGES) {
      expect(stage.items.length).toBeGreaterThanOrEqual(4);
    }

    expect(INSTITUTION_LIFECYCLE_STAGES[0]!.items.join(' ')).toMatch(/Mídia Kit/i);
    expect(INSTITUTION_LIFECYCLE_STAGES[1]!.items.join(' ')).toMatch(/offline/i);
    expect(INSTITUTION_LIFECYCLE_STAGES[2]!.items.join(' ')).toMatch(/NPS/i);
  });

  it('mantém 4 planos com exatamente um destacado e recursos atualizados', () => {
    expect(INSTITUTION_PLANS).toHaveLength(4);
    expect(INSTITUTION_PLANS.filter((p) => p.highlight)).toHaveLength(1);

    const joined = INSTITUTION_PLANS.flatMap((p) => p.features).join(' ');
    expect(joined).toMatch(/Mídia Kit/i);
    expect(joined).toMatch(/fomento/i);
    expect(joined).toMatch(/Anais/i);
    expect(joined).toMatch(/NPS|satisfação/i);
  });
});
