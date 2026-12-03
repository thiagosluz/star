import type { Queue } from 'bullmq';

const READY_TIMEOUT_MS = 2_000;

/**
 * A fila só depois de CONECTADA, ou erro em dois segundos (FASE 170).
 *
 * O BullMQ espera a primeira conexão sem prazo: com o Redis fora quando o web subia, o `add`
 * nunca respondia, o "entrega na hora" nunca era alcançado e o cadastro ficava preso. Espera-se
 * a conexão, e não o `add`: um `add` abandonado pode entrar depois e duplicar o trabalho.
 */
export async function readyQueue<T extends Queue>(queue: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Redis não respondeu a tempo')), READY_TIMEOUT_MS);
  });

  try {
    await Promise.race([queue.waitUntilReady(), deadline]);
    return queue;
  } finally {
    clearTimeout(timer);
  }
}
