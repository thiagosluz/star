import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Queue } from 'bullmq';

import { redisConnection } from '@/lib/certificates/queue';
import { parseRedisUrl } from '@/lib/redis/config';
import { readyQueue } from '@/lib/redis/ready-queue';

afterEach(() => vi.unstubAllEnvs());

describe('FASE 170 — a fila usa a URL inteira do Redis', () => {
  it('leva a senha, que em produção é obrigatória', () => {
    vi.stubEnv('REDIS_URL', 'redis://:s%40nha@redis:6380');
    expect(redisConnection()).toMatchObject({ host: 'redis', port: 6380, password: 's@nha' });
  });

  it('leva usuário, banco e TLS', () => {
    expect(parseRedisUrl('rediss://app:x@r.exemplo:6379/2')).toEqual({
      host: 'r.exemplo',
      port: 6379,
      username: 'app',
      password: 'x',
      db: 2,
      tls: {},
    });
  });

  it('sem senha não inventa credencial, e endereço ilegível cai no local', () => {
    expect(parseRedisUrl('redis://redis')).toEqual({ host: 'redis', port: 6379 });
    expect(parseRedisUrl('não é url')).toEqual({ host: 'localhost', port: 6379 });
  });
});

describe('FASE 170 — fila fora do ar não prende quem pediu', () => {
  it('desiste da conexão que não vem, e não tenta gravar', async () => {
    vi.useFakeTimers();
    const queue = { waitUntilReady: () => new Promise(() => undefined) } as unknown as Queue;
    const outcome = expect(readyQueue(queue)).rejects.toThrow('não respondeu');
    await vi.advanceTimersByTimeAsync(2_000);
    await outcome;
    vi.useRealTimers();
  });

  it('devolve a fila conectada', async () => {
    const queue = { waitUntilReady: async () => undefined } as unknown as Queue;
    await expect(readyQueue(queue)).resolves.toBe(queue);
  });
});
