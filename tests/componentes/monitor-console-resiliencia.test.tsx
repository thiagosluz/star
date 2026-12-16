/**
 * F191 (Fatia 3) — Resiliência do balcão de credenciamento (USB HID + IndexedDB + Wi-Fi instável).
 *
 * Verifica:
 * 1. Leitura online com sucesso limpa `monitor-code`; leitura online recusada seleciona o
 *    código inteiro para que o próximo bip de leitor USB substitua em vez de concatenar.
 * 2. Falha no envio em lote (`onSyncBatch` rejeita) reverte scans `SYNCING` de volta a
 *    `PENDING` e mantém a contagem pendente visível para o próximo ciclo de auto-sync.
 * 3. Itens em `FAILED` exibem `monitor-failed-count` e o botão `retry-failed-queue`, que
 *    devolve as falhas para `PENDING` ao ser clicado.
 * 4. Exceção de rede/5xx na Server Action online cai no fallback local (`recordLocally`) sem
 *    perder a leitura nem travar as leituras seguintes.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSyncOfflinePresencesAction = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/inst-resiliencia/credenciamento',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock('@/app/actions/credential-actions', () => ({
  syncOfflinePresencesAction: (...args: unknown[]) => mockSyncOfflinePresencesAction(...args),
}));

import { MonitorConsole } from '@/components/credentials/monitor-console';
import {
  enqueueOfflineScan,
  getOfflineQueueSummary,
  listPendingScans,
  markScanStatus,
  type OfflineScanRecord,
} from '@/lib/offline/credential-offline-queue';
import type { CredentialActionState } from '@/app/actions/credential-actions';

function installFakeIndexedDb(store: Map<string, OfflineScanRecord>) {
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    transaction: () => ({
      objectStore: () => ({
        put: (record: OfflineScanRecord) => {
          store.set(record.id, { ...record });
          const req = { onsuccess: null as (() => void) | null, onerror: null };
          queueMicrotask(() => req.onsuccess?.());
          return req;
        },
        get: (id: string) => {
          const hit = store.get(id);
          const req = {
            result: hit ? { ...hit } : undefined,
            onsuccess: null as (() => void) | null,
            onerror: null,
          };
          queueMicrotask(() => req.onsuccess?.());
          return req;
        },
        delete: (id: string) => {
          store.delete(id);
          const req = { onsuccess: null as (() => void) | null, onerror: null };
          queueMicrotask(() => req.onsuccess?.());
          return req;
        },
        openCursor: () => {
          const entries = Array.from(store.entries());
          let index = 0;
          const req: {
            result: { value: OfflineScanRecord; delete: () => void; continue: () => void } | null;
            onsuccess: ((ev: { target: typeof req }) => void) | null;
            onerror: null;
          } = {
            result: null,
            onsuccess: null,
            onerror: null,
          };
          const advance = () => {
            if (index < entries.length) {
              const [key, val] = entries[index]!;
              req.result = {
                value: val,
                delete: () => store.delete(key),
                continue: () => {
                  index++;
                  advance();
                  req.onsuccess?.({ target: req });
                },
              };
            } else {
              req.result = null;
            }
          };
          advance();
          queueMicrotask(() => req.onsuccess?.({ target: req }));
          return req;
        },
        index: () => ({
          getAll: () => {
            const records = Array.from(store.values());
            const req = {
              result: records.map((r) => ({ ...r })),
              onsuccess: null as (() => void) | null,
              onerror: null,
            };
            queueMicrotask(() => req.onsuccess?.());
            return req;
          },
        }),
      }),
    }),
  };

  (globalThis as unknown as Record<string, unknown>).IDBKeyRange = {
    only: (val: unknown) => val,
  };
  (globalThis as unknown as Record<string, unknown>).indexedDB = {
    open: () => {
      const req = {
        result: fakeDb,
        onsuccess: null as (() => void) | null,
        onerror: null,
        onupgradeneeded: null,
      };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };
}

describe('F191 · Resiliência do MonitorConsole (USB HID + fila offline + fallback Wi-Fi)', () => {
  const store = new Map<string, OfflineScanRecord>();
  const originalIndexedDb = globalThis.indexedDB;
  const originalKeyRange = globalThis.IDBKeyRange;

  beforeEach(() => {
    store.clear();
    installFakeIndexedDb(store);
    mockSyncOfflinePresencesAction.mockReset();
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    (globalThis as unknown as Record<string, unknown>).indexedDB = originalIndexedDb;
    (globalThis as unknown as Record<string, unknown>).IDBKeyRange = originalKeyRange;
  });

  const noopClose = vi.fn(async () => ({ ok: true, message: 'OK' }) as CredentialActionState);

  it('limpa o campo após leitura online bem-sucedida e seleciona o texto após erro (leitor USB)', async () => {
    const action = vi
      .fn<
        (prev: CredentialActionState | null, formData: FormData) => Promise<CredentialActionState>
      >()
      .mockResolvedValueOnce({
        ok: true,
        message: 'Entrada registrada.',
        data: { action: 'CHECKED_IN', userName: 'Ana', code: 'CR-ANA-01' },
      })
      .mockResolvedValueOnce({
        ok: false,
        code: 'NOT_FOUND',
        message: 'Crachá não encontrado.',
      });

    render(
      <MonitorConsole
        tenantSlug="inst-res"
        eventId="evt-res-1"
        eventTitle="Congresso Teste"
        activities={[]}
        action={action}
        closeAction={noopClose}
      />,
    );

    const input = screen.getByTestId('monitor-code') as HTMLInputElement;
    const selectSpy = vi.spyOn(input, 'select');

    fireEvent.change(input, { target: { value: 'CR-ANA-01' } });
    fireEvent.submit(screen.getByTestId('monitor-form'));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(input.value).toBe(''));
    expect(selectSpy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'CR-ERRADO' } });
    fireEvent.submit(screen.getByTestId('monitor-form'));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(selectSpy).toHaveBeenCalled());
    expect(input.value).toBe('CR-ERRADO');
  });

  it('não apaga o código digitado enquanto a resposta da leitura anterior estava a caminho', async () => {
    // A resposta chega DEPOIS de a pessoa pôr o próximo código no campo — o mesmo crachá
    // (a saída logo após a entrada) e depois outro. Antes, a resposta esvaziava o campo e a
    // leitura seguinte sumia sem aviso (era o que derrubava o E2E do credenciamento).
    const pendentes: Array<(value: CredentialActionState) => void> = [];
    const action = vi.fn(
      () =>
        new Promise<CredentialActionState>((resolve) => {
          pendentes.push(resolve);
        }),
    );

    render(
      <MonitorConsole
        tenantSlug="inst-res"
        eventId="evt-res-corrida"
        eventTitle="Congresso Teste"
        activities={[]}
        action={action}
        closeAction={noopClose}
      />,
    );

    const input = screen.getByTestId('monitor-code') as HTMLInputElement;
    const ok: CredentialActionState = {
      ok: true,
      message: 'Entrada registrada.',
      data: { action: 'CHECKED_IN', userName: 'Ana', code: 'CR-ANA-01' },
    };

    fireEvent.change(input, { target: { value: 'CR-ANA-01' } });
    fireEvent.submit(screen.getByTestId('monitor-form'));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));

    // O MESMO código, digitado de novo antes da resposta: é intenção nova e fica.
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: 'CR-ANA-01' } });
    await act(async () => pendentes[0]!(ok));
    expect(input.value).toBe('CR-ANA-01');

    fireEvent.submit(screen.getByTestId('monitor-form'));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));

    // OUTRO código, posto pelo leitor antes da resposta: também fica.
    fireEvent.change(input, { target: { value: 'CR-BIA-02' } });
    await act(async () => pendentes[1]!(ok));
    expect(input.value).toBe('CR-BIA-02');

    // Sem edição depois do envio, a resposta esvazia o campo como sempre.
    fireEvent.submit(screen.getByTestId('monitor-form'));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(3));
    await act(async () => pendentes[2]!(ok));
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('devolve leituras de SYNCING para PENDING quando o lote de sincronização falha por erro de rede', async () => {
    await enqueueOfflineScan({
      tenantSlug: 'inst-res',
      eventId: 'evt-res-2',
      contextKind: 'EVENT',
      code: 'CR-OFF-1',
      mode: 'IN',
    });

    mockSyncOfflinePresencesAction.mockRejectedValueOnce(new Error('502 Bad Gateway'));

    render(
      <MonitorConsole
        tenantSlug="inst-res"
        eventId="evt-res-2"
        eventTitle="Congresso Teste"
        activities={[]}
        action={vi.fn(async () => ({ ok: true, message: 'OK' }))}
        closeAction={noopClose}
      />,
    );

    const syncButton = await screen.findByTestId('sync-offline-queue');
    fireEvent.click(syncButton);

    await waitFor(() => expect(mockSyncOfflinePresencesAction).toHaveBeenCalledTimes(1));

    const summary = await getOfflineQueueSummary('inst-res', 'evt-res-2');
    expect(summary.syncing).toBe(0);
    expect(summary.pending).toBe(1);

    const pending = await listPendingScans('inst-res', 'evt-res-2');
    expect(pending).toHaveLength(1);
    expect(pending[0]!.code).toBe('CR-OFF-1');
    expect(screen.getByTestId('monitor-pending-count')).toHaveTextContent('1 pendente');
  });

  it('mostra contagem de falhas e permite reenviar itens FAILED pela fila offline', async () => {
    const failedScan = await enqueueOfflineScan({
      tenantSlug: 'inst-res',
      eventId: 'evt-res-3',
      contextKind: 'EVENT',
      code: 'CR-FAIL-1',
      mode: 'IN',
    });
    await markScanStatus(failedScan.id, 'FAILED', { error: 'Timeout no servidor' });

    mockSyncOfflinePresencesAction.mockResolvedValueOnce([
      { id: failedScan.id, code: 'CR-FAIL-1', ok: true, message: 'Sincronizado', data: { action: 'CHECKED_IN' } },
    ]);

    render(
      <MonitorConsole
        tenantSlug="inst-res"
        eventId="evt-res-3"
        eventTitle="Congresso Teste"
        activities={[]}
        action={vi.fn(async () => ({ ok: true, message: 'OK' }))}
        closeAction={noopClose}
      />,
    );

    expect(await screen.findByTestId('monitor-failed-count')).toHaveTextContent('1 falha');
    const retryBtn = screen.getByTestId('retry-failed-queue');

    await act(async () => {
      fireEvent.click(retryBtn);
    });

    await waitFor(() => expect(mockSyncOfflinePresencesAction).toHaveBeenCalledTimes(1));

    await waitFor(async () => {
      const summary = await getOfflineQueueSummary('inst-res', 'evt-res-3');
      expect(summary.failed).toBe(0);
      expect(summary.synced).toBe(1);
    });
  });

  it('cai para a fila offline local quando a ação online falha com erro de rede/5xx', async () => {
    const flakyAction = vi
      .fn<(prev: CredentialActionState | null, formData: FormData) => Promise<CredentialActionState>>()
      .mockRejectedValue(new Error('Failed to fetch'));

    render(
      <MonitorConsole
        tenantSlug="inst-res"
        eventId="evt-res-4"
        eventTitle="Congresso Teste"
        activities={[]}
        action={flakyAction}
        closeAction={noopClose}
      />,
    );

    const input = screen.getByTestId('monitor-code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'CR-FLAKY-01' } });
    fireEvent.submit(screen.getByTestId('monitor-form'));

    await waitFor(() => expect(flakyAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('monitor-pending-count')).toHaveTextContent('1 pendente'));
    expect(screen.getByTestId('monitor-feedback')).toHaveTextContent('Rede instável');

    const pending = await listPendingScans('inst-res', 'evt-res-4');
    expect(pending.map((item) => item.code)).toEqual(['CR-FLAKY-01']);

    // Segunda leitura com Wi-Fi ainda falhando também entra na fila e não trava o balcão.
    fireEvent.change(input, { target: { value: 'CR-FLAKY-02' } });
    fireEvent.submit(screen.getByTestId('monitor-form'));

    await waitFor(() => expect(flakyAction).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId('monitor-pending-count')).toHaveTextContent('2 pendentes'));
  });
});
