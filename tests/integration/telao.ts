import { getRaffleStageView, type RaffleStageContent } from '@/lib/raffles/raffle-public-view-service';

/**
 * O telão LIGADO, ou `null` se o sorteio não existe.
 *
 * `getRaffleStageView` responde duas formas, e a desligada só traz o identificador: ler
 * `winners` direto dela seria comparar `undefined`. Aqui o caso falha dizendo o motivo.
 */
export async function lerTelaoLigado(
  input: Parameters<typeof getRaffleStageView>[0],
): Promise<RaffleStageContent | null> {
  const stage = await getRaffleStageView(input);
  if (stage && !stage.bigscreenVisible) throw new Error('O telão deste sorteio está desligado.');
  return stage;
}
