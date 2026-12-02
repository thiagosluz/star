import type { MediaKitContent, MediaKitLayout } from './media-kit-rules';

/**
 * Estado comparável do editor de Mídia Kit (salvo no banco × rascunho local).
 *
 * Separar o estado persistido (`saved`) do estado em edição (`draft`) elimina a
 * mentira visual de exibir "Publicado" antes de o servidor confirmar o salvamento
 * e permite guiar o usuário com rótulos claros (FASE 156 · ADR-562).
 */
export interface MediaKitEditorSnapshot {
  layout: MediaKitLayout;
  primaryColor: string;
  secondaryColor: string;
  coverImageUrl: string;
  avatarImageUrl: string;
  isPublished: boolean;
  content: MediaKitContent;
}

export type MediaKitPublishPending = 'PUBLISH' | 'UNPUBLISH' | null;

export interface MediaKitSaveState {
  /** Alguma propriedade (conteúdo, visual ou publicação) difere do salvo. */
  isDirty: boolean;
  /** Conteúdo ou identidade visual diferem do salvo (independente de publicação). */
  contentDirty: boolean;
  /** Mudança pendente apenas de visibilidade pública. */
  publishPending: MediaKitPublishPending;
  /** Rótulo do selo principal — reflete SEMPRE o estado salvo no servidor. */
  savedStatusLabel: 'Publicado' | 'Rascunho';
  savedStatusTone: 'success' | 'neutral';
  /** Selo secundário de atenção quando há edições não salvas. */
  pendingBadgeLabel: string | null;
  /** Rótulo contextual do botão principal de salvamento. */
  saveButtonLabel: string;
  /** Mensagem curta de orientação no rodapé fixo do editor. */
  statusHint: string;
}

function serializeContentVisual(snapshot: MediaKitEditorSnapshot): string {
  return JSON.stringify({
    layout: snapshot.layout,
    primaryColor: snapshot.primaryColor.trim().toLowerCase(),
    secondaryColor: snapshot.secondaryColor.trim().toLowerCase(),
    coverImageUrl: snapshot.coverImageUrl.trim(),
    avatarImageUrl: snapshot.avatarImageUrl.trim(),
    content: snapshot.content,
  });
}

export function evaluateMediaKitSaveState(params: {
  saved: MediaKitEditorSnapshot;
  draft: MediaKitEditorSnapshot;
}): MediaKitSaveState {
  const { saved, draft } = params;

  const contentDirty =
    serializeContentVisual(saved) !== serializeContentVisual(draft);

  const publishPending: MediaKitPublishPending =
    saved.isPublished === draft.isPublished
      ? null
      : draft.isPublished
        ? 'PUBLISH'
        : 'UNPUBLISH';

  const isDirty = contentDirty || publishPending !== null;

  const savedStatusLabel: 'Publicado' | 'Rascunho' = saved.isPublished
    ? 'Publicado'
    : 'Rascunho';
  const savedStatusTone: 'success' | 'neutral' = saved.isPublished
    ? 'success'
    : 'neutral';

  let pendingBadgeLabel: string | null = null;
  if (publishPending === 'PUBLISH') {
    pendingBadgeLabel = 'Publicação pendente';
  } else if (publishPending === 'UNPUBLISH') {
    pendingBadgeLabel = 'Despublicação pendente';
  } else if (contentDirty) {
    pendingBadgeLabel = 'Alterações não salvas';
  }

  let saveButtonLabel = 'Salvar Mídia Kit';
  if (publishPending === 'PUBLISH') {
    saveButtonLabel = 'Salvar e publicar';
  } else if (publishPending === 'UNPUBLISH') {
    saveButtonLabel = 'Salvar e despublicar';
  } else if (contentDirty) {
    saveButtonLabel = 'Salvar alterações';
  }

  let statusHint = 'Tudo salvo · Ctrl+S para salvar rápido.';
  if (publishPending === 'PUBLISH') {
    statusHint = 'Clique em "Salvar e publicar" para colocar o link público no ar.';
  } else if (publishPending === 'UNPUBLISH') {
    statusHint = 'Clique em "Salvar e despublicar" para voltar o link para rascunho.';
  } else if (contentDirty) {
    statusHint = 'Você tem alterações não salvas neste Mídia Kit.';
  }

  return {
    isDirty,
    contentDirty,
    publishPending,
    savedStatusLabel,
    savedStatusTone,
    pendingBadgeLabel,
    saveButtonLabel,
    statusHint,
  };
}
