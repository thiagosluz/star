import { describe, expect, it } from 'vitest';

import {
  evaluateMediaKitSaveState,
  type MediaKitEditorSnapshot,
} from '@/domain/sponsors/media-kit-editor-rules';
import type { MediaKitContent } from '@/domain/sponsors/media-kit-rules';

const BASE_CONTENT: MediaKitContent = {
  profile: {
    brandName: 'Congresso de Teste 2026',
    niche: 'Tecnologia e Educação',
    location: 'Salvador, BA',
    eventPeriodLabel: '10 a 12 de novembro de 2026',
    bio: 'Encontro anual de pesquisadores e lideranças.',
  },
  metrics: {
    expectedAudience: 500,
    averageReach: 15_000,
    engagementRate: 6.5,
    contentHours: 20,
    pastEditions: 3,
    customHighlight: '',
  },
  socials: [],
  demographics: {
    ageGroups: [],
    audienceSegments: [],
    topLocations: [],
  },
  portfolio: {
    cases: [],
    partnerLogos: [],
  },
  commercial: {
    showPrices: true,
    currencyNote: '',
    packages: [],
  },
  contact: {
    contactName: 'Comissão Organizadora',
    email: 'patrocinio@evento.test',
    whatsapp: '',
    enableInquiryForm: true,
  },
};

function makeSnapshot(
  overrides: Partial<MediaKitEditorSnapshot> = {},
): MediaKitEditorSnapshot {
  return {
    layout: 'CORPORATE',
    primaryColor: '#3525cd',
    secondaryColor: '#00668a',
    coverImageUrl: '',
    avatarImageUrl: '',
    isPublished: false,
    content: BASE_CONTENT,
    ...overrides,
  };
}

describe('FASE 156 — Regras de estado real, pendências e rótulo do editor de Mídia Kit', () => {
  it('quando rascunho e salvo são idênticos, não sinaliza pendência e mantém selo fiel ao banco', () => {
    const base = makeSnapshot({ isPublished: false });
    const state = evaluateMediaKitSaveState({ saved: base, draft: base });

    expect(state.isDirty).toBe(false);
    expect(state.contentDirty).toBe(false);
    expect(state.publishPending).toBeNull();
    expect(state.savedStatusLabel).toBe('Rascunho');
    expect(state.savedStatusTone).toBe('neutral');
    expect(state.pendingBadgeLabel).toBeNull();
    expect(state.saveButtonLabel).toBe('Salvar Mídia Kit');
  });

  it('marcar "Publicar link público" sem salvar mantém o selo salvo como Rascunho e indica Publicação pendente', () => {
    const saved = makeSnapshot({ isPublished: false });
    const draft = makeSnapshot({ isPublished: true });
    const state = evaluateMediaKitSaveState({ saved, draft });

    expect(state.isDirty).toBe(true);
    expect(state.contentDirty).toBe(false);
    expect(state.publishPending).toBe('PUBLISH');
    expect(state.savedStatusLabel).toBe('Rascunho');
    expect(state.savedStatusTone).toBe('neutral');
    expect(state.pendingBadgeLabel).toBe('Publicação pendente');
    expect(state.saveButtonLabel).toBe('Salvar e publicar');
  });

  it('desmarcar "Publicar link público" em um kit já publicado mantém selo Publicado e muda botão para Salvar e despublicar', () => {
    const saved = makeSnapshot({ isPublished: true });
    const draft = makeSnapshot({ isPublished: false });
    const state = evaluateMediaKitSaveState({ saved, draft });

    expect(state.isDirty).toBe(true);
    expect(state.publishPending).toBe('UNPUBLISH');
    expect(state.savedStatusLabel).toBe('Publicado');
    expect(state.savedStatusTone).toBe('success');
    expect(state.pendingBadgeLabel).toBe('Despublicação pendente');
    expect(state.saveButtonLabel).toBe('Salvar e despublicar');
  });

  it('editar apenas conteúdo ou cor sinaliza Alterações não salvas e muda botão para Salvar alterações', () => {
    const saved = makeSnapshot({ isPublished: true });
    const draft = makeSnapshot({
      isPublished: true,
      content: {
        ...saved.content,
        profile: { ...saved.content.profile, bio: 'Nova bio editada pelo organizador.' },
      },
    });
    const state = evaluateMediaKitSaveState({ saved, draft });

    expect(state.isDirty).toBe(true);
    expect(state.contentDirty).toBe(true);
    expect(state.publishPending).toBeNull();
    expect(state.savedStatusLabel).toBe('Publicado');
    expect(state.pendingBadgeLabel).toBe('Alterações não salvas');
    expect(state.saveButtonLabel).toBe('Salvar alterações');
  });

  it('ignora diferenças triviais de caixa/espaço em cores hex ao detectar alterações', () => {
    const saved = makeSnapshot({ primaryColor: '#3525cd', coverImageUrl: '' });
    const draft = makeSnapshot({ primaryColor: ' #3525CD ', coverImageUrl: '   ' });
    const state = evaluateMediaKitSaveState({ saved, draft });

    expect(state.isDirty).toBe(false);
    expect(state.pendingBadgeLabel).toBeNull();
  });
});
