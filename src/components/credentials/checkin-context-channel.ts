// ─── O canal entre o monitor e a fila manual do balcão ─────────────────────────────
// O monitor anuncia o contexto (portaria × atividade) por evento de janela, e o evento
// só alcança quem já está ouvindo. Sob carga a fila manual hidratava DEPOIS do monitor
// e perdia a troca de Portaria para Atividade: o cartão mostrava um lugar e o clique
// gravava em outro. Por isso o último contexto fica GUARDADO, além de anunciado, e quem
// assina tarde o lê (FASE 182).
export const CHECKIN_CONTEXT_EVENT = 'ef:checkin-context';

export type ContextoDoBalcao = { kind: 'EVENT' | 'ACTIVITY'; activityId: string | null };

let ultimoContexto: ContextoDoBalcao | null = null;

export function anunciarContextoDoBalcao(contexto: ContextoDoBalcao): void {
  ultimoContexto = contexto;
  window.dispatchEvent(new CustomEvent(CHECKIN_CONTEXT_EVENT, { detail: contexto }));
}

/** Sair do balcão esquece o contexto: o próximo evento não herda a atividade deste. */
export function esquecerContextoDoBalcao(): void {
  ultimoContexto = null;
}

export function ultimoContextoDoBalcao(): ContextoDoBalcao | null {
  return ultimoContexto;
}
