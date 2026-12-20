import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PAYMENT_TIMEOUT_MS,
  type PaymentGatewayFn,
  usePaymentFlow,
} from '../src/hooks/usePaymentFlow';
import {
  GATEWAY_RESPONSE_DELAY_MS,
  GATEWAY_SLOW_DELAY_MS,
  processMockPayment,
} from '../src/services/mockGateway';
import { usePaymentStore } from '../src/store/usePaymentStore';
import type {
  GatewayResponse,
  PaymentPayload,
  Transaction,
} from '../src/types/payment';
import {
  STORAGE_KEY,
  clearTransactions,
  loadTransactions,
  upsertTransaction,
} from '../src/utils/storage';

const SAMPLE_PAYLOAD: PaymentPayload = {
  transactionId: '11111111-1111-4111-8111-111111111111',
  amountMinorUnits: 149950,
  currency: 'INR',
  cardholderName: 'Abhishek Kumar',
  cardLast4: '4242',
  cardNetwork: 'visa',
  expiry: '08/29',
};

describe('Mock Gateway, Store, Storage & 6s AbortController Flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    usePaymentStore.getState().clearHistory();
    usePaymentStore.getState().resetFlow();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('storage.ts upsertTransaction', () => {
    it('upserts by transactionId without creating duplicate rows across retries', () => {
      upsertTransaction({
        id: 'tx-1',
        amountMinorUnits: 50000,
        currency: 'INR',
        status: 'Processing',
        attempts: 1,
        timestamp: '2026-12-18T10:00:00.000Z',
        lastErrorReason: null,
        cardLast4: '4242',
        cardNetwork: 'visa',
        cardholderName: 'Abhishek Kumar',
      });

      upsertTransaction({
        id: 'tx-1',
        amountMinorUnits: 50000,
        currency: 'INR',
        status: 'Timeout',
        attempts: 1,
        timestamp: '2026-12-18T10:00:06.000Z',
        lastErrorReason: 'Gateway timed out after 6 seconds.',
        cardLast4: '4242',
        cardNetwork: 'visa',
        cardholderName: 'Abhishek Kumar',
      });

      const finalRows = upsertTransaction({
        id: 'tx-1',
        amountMinorUnits: 50000,
        currency: 'INR',
        status: 'Success',
        attempts: 2,
        timestamp: '2026-12-18T10:00:08.000Z',
        lastErrorReason: null,
        cardLast4: '4242',
        cardNetwork: 'visa',
        cardholderName: 'Abhishek Kumar',
        gatewayReference: 'DSB-999999',
      });

      expect(finalRows).toHaveLength(1);
      expect(finalRows[0]?.status).toBe('Success');
      expect(finalRows[0]?.attempts).toBe(2);
      expect(loadTransactions()).toHaveLength(1);
      expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

      clearTransactions();
      expect(loadTransactions()).toHaveLength(0);
    });
  });

  describe('history recovery on load', () => {
    const interrupted: Transaction = {
      id: 'tx-interrupted',
      amountMinorUnits: 50000,
      currency: 'INR',
      status: 'Processing',
      attempts: 2,
      timestamp: '2026-12-18T10:00:00.000Z',
      lastErrorReason: null,
      cardLast4: '4242',
      cardNetwork: 'visa',
      cardholderName: 'Abhishek Kumar',
    };

    it('changes a saved Processing row to Timeout when the app loads', async () => {
      const finished: Transaction = {
        ...interrupted,
        id: 'tx-finished',
        status: 'Success',
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify([interrupted, finished]));

      vi.resetModules();
      const { usePaymentStore: freshStore } = await import(
        '../src/store/usePaymentStore'
      );

      const expected = [
        {
          ...interrupted,
          status: 'Timeout',
          lastErrorReason: 'Interrupted by a page refresh. Outcome unknown.',
        },
        finished,
      ];
      expect(freshStore.getState().transactions).toEqual(expected);
      expect(loadTransactions()).toEqual(expected);
    });

    it('keeps working when the browser blocks storage', () => {
      vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
        throw new DOMException('Access denied', 'SecurityError');
      });

      expect(loadTransactions()).toEqual([]);
      const earlier: Transaction = { ...interrupted, id: 'tx-earlier' };
      expect(upsertTransaction(interrupted, [earlier])).toEqual([interrupted, earlier]);
      expect(() => clearTransactions()).not.toThrow();
    });
  });

  describe('history shared between tabs', () => {
    async function openTab() {
      vi.resetModules();
      const { usePaymentStore: store } = await import('../src/store/usePaymentStore');
      return store;
    }

    it('keeps the payments made in both tabs, newest first', async () => {
      const tabA = await openTab();
      const tabB = await openTab();

      tabA.getState().startPayment({ ...SAMPLE_PAYLOAD, transactionId: 'tx-a' });
      tabB.getState().startPayment({ ...SAMPLE_PAYLOAD, transactionId: 'tx-b' });
      tabA.getState().markSuccess('tx-a', 'DSB-A');
      tabB.getState().markSuccess('tx-b', 'DSB-B');

      const saved = loadTransactions();
      expect(saved.map((tx) => [tx.id, tx.status])).toEqual([
        ['tx-b', 'Success'],
        ['tx-a', 'Success'],
      ]);
      expect(tabB.getState().transactions).toEqual(saved);
    });

    it('does not bring back history that another tab cleared', async () => {
      const tabA = await openTab();
      tabA.getState().startPayment({ ...SAMPLE_PAYLOAD, transactionId: 'tx-old' });
      tabA.getState().markSuccess('tx-old', 'DSB-OLD');
      const tabB = await openTab();
      tabB.getState().clearHistory();

      tabA.getState().startPayment({ ...SAMPLE_PAYLOAD, transactionId: 'tx-new' });
      expect(loadTransactions().map((tx) => tx.id)).toEqual(['tx-new']);
    });

    it('still keeps the latest 50 payments', () => {
      for (let i = 1; i <= 51; i += 1) {
        usePaymentStore
          .getState()
          .startPayment({ ...SAMPLE_PAYLOAD, transactionId: `tx-${i}` });
      }
      const ids = loadTransactions().map((tx) => tx.id);
      expect(ids).toHaveLength(50);
      expect(ids[0]).toBe('tx-51');
      expect(ids).not.toContain('tx-1');
    });
  });

  describe('mockGateway.ts', () => {
    it.each([
      { roll: 0, delay: GATEWAY_RESPONSE_DELAY_MS, ok: true },
      { roll: 0.599, delay: GATEWAY_RESPONSE_DELAY_MS, ok: true },
      { roll: 0.6, delay: GATEWAY_RESPONSE_DELAY_MS, ok: false },
      { roll: 0.849, delay: GATEWAY_RESPONSE_DELAY_MS, ok: false },
      { roll: 0.85, delay: GATEWAY_SLOW_DELAY_MS, ok: true },
      { roll: 0.999, delay: GATEWAY_SLOW_DELAY_MS, ok: true },
    ])('roll $roll answers after $delay ms with ok=$ok', async ({ roll, delay, ok }) => {
      const onSettled = vi.fn();
      const promise = processMockPayment(
        SAMPLE_PAYLOAD,
        new AbortController().signal,
        () => roll,
      );
      void promise.then(onSettled);

      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(onSettled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onSettled).toHaveBeenCalledWith(expect.objectContaining({ ok }));
    });

    it('resolves Success (~60% branch) after ~2s', async () => {
      const controller = new AbortController();
      const promise = processMockPayment(SAMPLE_PAYLOAD, controller.signal, () => 0.3);

      await vi.advanceTimersByTimeAsync(GATEWAY_RESPONSE_DELAY_MS);
      const result = await promise;
      expect(result.ok).toBe(true);
    });

    it('resolves Failed (~25% branch) with a reason string after ~2s', async () => {
      const controller = new AbortController();
      const promise = processMockPayment(SAMPLE_PAYLOAD, controller.signal, () => 0.7);

      await vi.advanceTimersByTimeAsync(GATEWAY_RESPONSE_DELAY_MS);
      const result = await promise;
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason.length).toBeGreaterThan(5);
      }
    });

    it('delays 8000ms on slow branch (~15%) and rejects with AbortError when aborted at 6000ms', async () => {
      const controller = new AbortController();
      const promise = processMockPayment(SAMPLE_PAYLOAD, controller.signal, () => 0.95);
      const rejectionCheck = expect(promise).rejects.toMatchObject({ name: 'AbortError' });

      await vi.advanceTimersByTimeAsync(6000);
      controller.abort();

      await rejectionCheck;
    });

    it('rejects with a network error when the browser is offline', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

      await expect(
        processMockPayment(SAMPLE_PAYLOAD, new AbortController().signal),
      ).rejects.toMatchObject({ name: 'NetworkError' });
    });

    it('resolves if slow 8000ms branch is not aborted', async () => {
      const controller = new AbortController();
      const promise = processMockPayment(SAMPLE_PAYLOAD, controller.signal, () => 0.95);

      await vi.advanceTimersByTimeAsync(GATEWAY_SLOW_DELAY_MS);
      const result = await promise;
      expect(result.ok).toBe(true);
    });
  });

  describe('usePaymentFlow hook: 6s timeout, idempotent UUID, max 3 retries', () => {
    it('aborts an 8s slow gateway response cleanly at 6000ms and sets Timeout state', async () => {
      const slowGateway = (
        _payload: PaymentPayload,
        signal: AbortSignal,
      ): Promise<GatewayResponse> => {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve({
              ok: true,
              gatewayReference: 'DSB-LATE',
              settledAt: new Date().toISOString(),
            });
          }, 8000);

          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(new DOMException('Request timed out', 'AbortError'));
            },
            { once: true },
          );
        });
      };

      const { result } = renderHook(() => usePaymentFlow({ gateway: slowGateway }));

      act(() => {
        result.current.handleFieldChange('cardholderName', 'Abhishek Kumar');
        result.current.handleFieldChange('cardNumber', '4242424242424242');
        result.current.handleFieldChange('expiry', '08/29');
        result.current.handleFieldChange('cvv', '123');
        result.current.handleFieldChange('amount', '999.50');
      });

      expect(result.current.isSubmitDisabled).toBe(false);

      act(() => {
        void result.current.handleSubmit();
      });

      expect(result.current.status).toBe('Processing');
      expect(result.current.attemptCount).toBe(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5999);
      });
      expect(result.current.status).toBe('Processing');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(result.current.status).toBe('Timeout');
      expect(result.current.lastErrorReason).toMatch(/timed out/i);
      expect(result.current.transactions).toHaveLength(1);
      expect(result.current.transactions[0]?.status).toBe('Timeout');
    });

    it('generates crypto.randomUUID once, reuses the exact transactionId across up to 3 attempts, and disables retry after Attempt 3', async () => {
      const seenIds: string[] = [];
      const fixedUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
      vi.spyOn(crypto, 'randomUUID').mockReturnValue(fixedUuid);

      const failingGateway = async (
        payload: PaymentPayload,
      ): Promise<GatewayResponse> => {
        seenIds.push(payload.transactionId);
        return {
          ok: false,
          errorCode: 'INSUFFICIENT_FUNDS',
          reason: 'Card declined due to insufficient funds.',
        };
      };

      const { result } = renderHook(() => usePaymentFlow({ gateway: failingGateway }));

      act(() => {
        result.current.handleFieldChange('cardholderName', 'Abhishek Kumar');
        result.current.handleFieldChange('cardNumber', '4242424242424242');
        result.current.handleFieldChange('expiry', '08/29');
        result.current.handleFieldChange('cvv', '123');
        result.current.handleFieldChange('amount', '250.00');
      });

      // Attempt 1
      await act(async () => {
        await result.current.handleSubmit();
      });
      expect(result.current.status).toBe('Failed');
      expect(result.current.attemptCount).toBe(1);
      expect(result.current.canRetry).toBe(true);

      // Attempt 2
      await act(async () => {
        await result.current.handleRetry();
      });
      expect(result.current.status).toBe('Failed');
      expect(result.current.attemptCount).toBe(2);
      expect(result.current.canRetry).toBe(true);

      // Attempt 3
      await act(async () => {
        await result.current.handleRetry();
      });
      expect(result.current.status).toBe('Failed');
      expect(result.current.attemptCount).toBe(3);
      expect(result.current.canRetry).toBe(false);

      // Attempt 4 must be ignored
      await act(async () => {
        await result.current.handleRetry();
      });
      expect(seenIds).toEqual([fixedUuid, fixedUuid, fixedUuid]);
      expect(result.current.transactions).toHaveLength(1);
      expect(result.current.transactions[0]?.id).toBe(fixedUuid);
      expect(result.current.transactions[0]?.attempts).toBe(3);
    });

    it.each<{ status: string; gateway: PaymentGatewayFn }>([
      {
        status: 'Success',
        gateway: async () => ({
          ok: true,
          gatewayReference: 'DSB-4242',
          settledAt: '2026-12-18T12:00:00.000Z',
        }),
      },
      {
        status: 'Failed',
        gateway: async () => ({
          ok: false,
          errorCode: 'DO_NOT_HONOR',
          reason: 'Issuing bank declined authorization.',
        }),
      },
      {
        status: 'Timeout',
        gateway: (payload, signal) =>
          processMockPayment(payload, signal, () => 0.95),
      },
    ])('ignores a second submit after $status', async ({ status, gateway }) => {
      const gatewaySpy = vi.fn(gateway);
      const { result } = renderHook(() => usePaymentFlow({ gateway: gatewaySpy }));

      act(() => {
        result.current.handleFieldChange('cardholderName', 'Abhishek Kumar');
        result.current.handleFieldChange('cardNumber', '4242424242424242');
        result.current.handleFieldChange('expiry', '08/29');
        result.current.handleFieldChange('cvv', '123');
        result.current.handleFieldChange('amount', '250.00');
      });

      await act(async () => {
        void result.current.handleSubmit();
        await vi.advanceTimersByTimeAsync(PAYMENT_TIMEOUT_MS);
      });
      expect(result.current.status).toBe(status);
      expect(result.current.isSubmitDisabled).toBe(true);

      await act(async () => {
        await result.current.handleSubmit();
      });
      expect(gatewaySpy).toHaveBeenCalledTimes(1);
      expect(result.current.transactions).toHaveLength(1);
    });

    it('does not call the gateway again when retrying after Success', async () => {
      const gateway = vi.fn<PaymentGatewayFn>(async () => ({
        ok: true,
        gatewayReference: 'DSB-4242',
        settledAt: '2026-12-18T12:00:00.000Z',
      }));
      const { result } = renderHook(() => usePaymentFlow({ gateway }));

      act(() => {
        result.current.handleFieldChange('cardholderName', 'Abhishek Kumar');
        result.current.handleFieldChange('cardNumber', '4242424242424242');
        result.current.handleFieldChange('expiry', '08/29');
        result.current.handleFieldChange('cvv', '123');
        result.current.handleFieldChange('amount', '250.00');
      });
      await act(async () => {
        await result.current.handleSubmit();
      });
      await act(async () => {
        await result.current.handleRetry();
      });

      expect(gateway).toHaveBeenCalledTimes(1);
      expect(result.current.status).toBe('Success');
      expect(result.current.attemptCount).toBe(1);
    });

    it('reports an abort that our timer did not cause as a network error, not a timeout', async () => {
      const gateway: PaymentGatewayFn = async () => {
        throw new DOMException('Aborted elsewhere', 'AbortError');
      };
      const { result } = renderHook(() => usePaymentFlow({ gateway }));

      act(() => {
        result.current.handleFieldChange('cardholderName', 'Abhishek Kumar');
        result.current.handleFieldChange('cardNumber', '4242424242424242');
        result.current.handleFieldChange('expiry', '08/29');
        result.current.handleFieldChange('cvv', '123');
        result.current.handleFieldChange('amount', '250.00');
      });
      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(result.current.status).toBe('Failed');
      expect(result.current.failureKind).toBe('network');
    });

    it.each(['reset', 'unmount'] as const)(
      'ignores the abort caused by %s',
      async (cause) => {
        const { result, unmount } = renderHook(() =>
          usePaymentFlow({
            gateway: (payload, signal) =>
              processMockPayment(payload, signal, () => 0.95),
          }),
        );

        act(() => {
          result.current.handleFieldChange('cardholderName', 'Abhishek Kumar');
          result.current.handleFieldChange('cardNumber', '4242424242424242');
          result.current.handleFieldChange('expiry', '08/29');
          result.current.handleFieldChange('cvv', '123');
          result.current.handleFieldChange('amount', '250.00');
        });
        act(() => {
          void result.current.handleSubmit();
        });
        act(() => {
          if (cause === 'reset') {
            result.current.handleReset();
          } else {
            unmount();
          }
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(PAYMENT_TIMEOUT_MS);
        });

        const { status, lastErrorReason } = usePaymentStore.getState();
        expect(status).toBe(cause === 'reset' ? 'Idle' : 'Processing');
        expect(lastErrorReason).toBeNull();
      },
    );
  });
});
