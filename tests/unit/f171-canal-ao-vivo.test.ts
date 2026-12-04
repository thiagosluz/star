/** FASE 171 — uma amostra por assunto, para todas as telas. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  liveStreamResponse,
  openLiveChannels,
  subscribeLive,
  type LiveSample,
} from '../../src/lib/realtime/live-channel';

const sampler = (samples: LiveSample[]) => {
  let index = 0;
  return vi.fn(async () => samples[Math.min(index++, samples.length - 1)]!);
};
const live = (signature: string, nextInMs: number | null = 3_000): LiveSample => ({
  live: { signature, payload: { signature } },
  nextInMs,
});
const screen = () => {
  const frames: string[] = [];
  return { frames, ended: false, send(frame: string) { frames.push(frame); }, end() { this.ended = true; } };
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('canal ao vivo', () => {
  it('200 telas custam as mesmas amostras que uma', async () => {
    const take = sampler([live('a')]);
    const screens = Array.from({ length: 200 }, screen);
    const leaves = screens.map((s) => subscribeLive('k1', take, s));

    await vi.advanceTimersByTimeAsync(30_000);

    expect(take).toHaveBeenCalledTimes(11); // a imediata e uma a cada 3 s
    expect(screens.every((s) => s.frames.length === 1)).toBe(true);
    leaves.forEach((leave) => leave());
  });

  it('sem telas, o canal fecha e para de consultar', async () => {
    const take = sampler([live('a')]);
    const leaveA = subscribeLive('k2', take, screen());
    const leaveB = subscribeLive('k2', take, screen());
    await vi.advanceTimersByTimeAsync(3_000);
    leaveA();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(take).toHaveBeenCalledTimes(3);
    leaveB();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(take).toHaveBeenCalledTimes(3);
    expect(openLiveChannels()).toBe(0);
  });

  it('a tela que sai DURANTE a primeira amostra não deixa relógio para trás', async () => {
    let finish = (): void => undefined;
    const take = vi.fn(() => new Promise<LiveSample>((resolve) => { finish = () => resolve(live('a')); }));
    const s = screen();
    subscribeLive('k3', take, s)();
    finish();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(take).toHaveBeenCalledTimes(1);
    expect(s.frames).toEqual([]);
  });

  it('sair e voltar durante a amostra abre outro canal, e a saída velha não o derruba', async () => {
    const take = sampler([live('a')]);
    const leaveOld = subscribeLive('k4', take, screen());
    leaveOld();
    const s = screen();
    const leave = subscribeLive('k4', take, s);
    leaveOld();
    await vi.advanceTimersByTimeAsync(0);
    expect(openLiveChannels()).toBe(1);
    expect(s.frames).toHaveLength(1);
    leave();
  });

  it('quem chega depois recebe o estado atual na hora', async () => {
    const take = sampler([live('a')]);
    const leaveA = subscribeLive('k5', take, screen());
    await vi.advanceTimersByTimeAsync(1_000);
    const late = screen();
    const leaveB = subscribeLive('k5', take, late);
    expect(late.frames).toHaveLength(1);
    leaveA();
    leaveB();
  });

  it('chaves diferentes não se misturam', async () => {
    const a = screen();
    const b = screen();
    const leaves = [subscribeLive('t1', sampler([live('a')]), a), subscribeLive('t2', sampler([live('b')]), b)];
    await vi.advanceTimersByTimeAsync(0);
    expect(a.frames[0]).toContain('"a"');
    expect(b.frames[0]).toContain('"b"');
    leaves.forEach((leave) => leave());
  });

  it('falha avisa, não vira o estado de quem chega depois e tenta de novo', async () => {
    const take = vi.fn<() => Promise<LiveSample>>()
      .mockRejectedValueOnce(new Error('banco fora'))
      .mockResolvedValue(live('a'));
    const s = screen();
    const leave = subscribeLive('k6', take, s);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.frames).toEqual(['event: error\ndata: {"code":"INTERNAL"}\n\n']);
    const late = screen();
    const leaveLate = subscribeLive('k6', take, late);
    expect(late.frames).toEqual([]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(late.frames[0]).toContain('event: live');
    leave();
    leaveLate();
  });

  it('`nextInMs: null` para de amostrar com a tela aberta; `end` fecha todas', async () => {
    const still = sampler([live('a', null)]);
    const a = screen();
    const leave = subscribeLive('k7', still, a);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(still).toHaveBeenCalledTimes(1);
    expect(a.ended).toBe(false);
    leave();

    const b = screen();
    const c = screen();
    const ending = sampler([{ live: null, error: { code: 'X' }, nextInMs: null, end: true }]);
    subscribeLive('k8', ending, b);
    subscribeLive('k8', ending, c);
    await vi.advanceTimersByTimeAsync(0);
    expect([b.ended, c.ended]).toEqual([true, true]);
    expect(openLiveChannels()).toBe(0);
  });

  it('a resposta SSE larga o canal quando o pedido é abortado, mesmo antes da primeira amostra', async () => {
    const abort = new AbortController();
    const take = sampler([live('a')]);
    liveStreamResponse(new Request('http://x/', { signal: abort.signal }), 'k9', take);
    expect(openLiveChannels()).toBe(1);
    abort.abort();
    expect(openLiveChannels()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(take).toHaveBeenCalledTimes(1);
  });
});
