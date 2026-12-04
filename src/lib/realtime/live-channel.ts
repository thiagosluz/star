/**
 * Uma amostra por assunto, para todas as telas (FASE 171 · ADR-602)
 *
 * Cada conexão SSE consultava o banco no próprio ritmo: duzentas telas, duzentas consultas a cada
 * três segundos, todas com a mesma resposta. Aqui a primeira tela abre o canal, as seguintes só
 * escutam e a última a sair o encerra. O canal é por processo: o custo não cresce com o público.
 *
 * Quem pode escutar se decide ANTES de entrar. A chave identifica o conteúdo, por isso precisa
 * conter a instituição e tudo o que muda a resposta.
 */
import { logger } from '@/lib/observability/logger';
import { errorMessage } from '@/lib/db/prisma-errors';

const HEARTBEAT_INTERVAL_MS = 20_000;
const RETRY_AFTER_FAILURE_MS = 3_000;

export interface LiveSample {
  /** Só vai para a tela quando a assinatura muda. `null` é "nada a dizer nesta amostra". */
  live: { signature: string; payload: unknown } | null;
  /** Aviso de falha: repetível, nunca entregue a quem chega depois. */
  error?: unknown;
  /** `null` para de amostrar e mantém a tela aberta com o último estado. */
  nextInMs: number | null;
  /** Encerra o canal e fecha todas as telas. */
  end?: boolean;
}

export interface LiveListener {
  send(frame: string): void;
  end(): void;
}

interface Channel {
  listeners: Set<LiveListener>;
  lastSignature: string | null;
  lastFrame: string | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const channels = new Map<string, Channel>();

export function openLiveChannels(): number {
  return channels.size;
}

const frameOf = (event: 'live' | 'error', data: unknown): string =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

export function subscribeLive(
  key: string,
  takeSample: () => Promise<LiveSample>,
  listener: LiveListener,
): () => void {
  const existing = channels.get(key);
  const channel: Channel =
    existing ?? { listeners: new Set(), lastSignature: null, lastFrame: null, timer: null };

  channel.listeners.add(listener);
  if (!existing) {
    channels.set(key, channel);
    void tick(key, channel, takeSample);
  } else if (channel.lastFrame) {
    // Quem chega depois vê o estado atual na hora, sem esperar a próxima mudança.
    listener.send(channel.lastFrame);
  }

  return () => {
    if (!channel.listeners.delete(listener) || channel.listeners.size > 0) return;
    close(key, channel);
  };
}

function close(key: string, channel: Channel): void {
  if (channel.timer) clearTimeout(channel.timer);
  channel.timer = null;
  // Comparar o objeto: uma saída atrasada não pode apagar o canal que já foi reaberto.
  if (channels.get(key) === channel) channels.delete(key);
}

async function tick(
  key: string,
  channel: Channel,
  takeSample: () => Promise<LiveSample>,
): Promise<void> {
  let sample: LiveSample;
  try {
    sample = await takeSample();
  } catch (error) {
    logger.error(`[ao-vivo] falha na amostra: ${errorMessage(error)}`);
    sample = { live: null, error: { code: 'INTERNAL' }, nextInMs: RETRY_AFTER_FAILURE_MS };
  }

  if (channels.get(key) !== channel) return;

  const listeners = [...channel.listeners];
  if (sample.live && sample.live.signature !== channel.lastSignature) {
    channel.lastSignature = sample.live.signature;
    channel.lastFrame = frameOf('live', sample.live.payload);
    for (const listener of listeners) listener.send(channel.lastFrame);
  }
  if (sample.error) {
    const frame = frameOf('error', sample.error);
    for (const listener of listeners) listener.send(frame);
  }

  if (sample.end) {
    close(key, channel);
    for (const listener of listeners) listener.end();
    return;
  }

  // Enviar pode ter esvaziado o canal (tela que caiu no meio do envio).
  if (sample.nextInMs !== null && channels.get(key) === channel) {
    channel.timer = setTimeout(() => void tick(key, channel, takeSample), sample.nextInMs);
  }
}

/** A resposta SSE de uma tela. A saída é ouvida ANTES da primeira amostra. */
export function liveStreamResponse(
  request: Request,
  key: string,
  takeSample: () => Promise<LiveSample>,
): Response {
  const encoder = new TextEncoder();
  let leave = (): void => undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe = (): void => undefined;
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      leave = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Já fechado pelo runtime.
        }
      };

      const send = (frame: string): void => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(frame));
        } catch {
          leave();
        }
      };

      if (request.signal.aborted) {
        leave();
        return;
      }
      request.signal.addEventListener('abort', leave, { once: true });
      heartbeat = setInterval(() => send(': keep-alive\n\n'), HEARTBEAT_INTERVAL_MS);
      unsubscribe = subscribeLive(key, takeSample, { send, end: leave });
    },
    cancel() {
      leave();
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      // `no-transform` impede proxy de "melhorar" o fluxo bufferizando (e matando a
      // sensação de tempo real); `x-accel-buffering` faz o mesmo no nginx.
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
