import type { GatewayResponse, PaymentPayload } from '../types/payment';

export const GATEWAY_RESPONSE_DELAY_MS = 2000;
export const GATEWAY_SLOW_DELAY_MS = 8000;

interface FailureScenario {
  errorCode: string;
  reason: string;
}

const FAILURE_SCENARIOS: readonly [FailureScenario, ...FailureScenario[]] = [
  {
    errorCode: 'INSUFFICIENT_FUNDS',
    reason: 'Card declined by issuer due to insufficient funds.',
  },
  {
    errorCode: 'DO_NOT_HONOR',
    reason: 'Issuing bank declined the authorization. Please contact your bank.',
  },
  {
    errorCode: 'RISK_VELOCITY_LIMIT',
    reason: 'Your bank blocked this payment after too many recent attempts.',
  },
];

function createAbortError(): DOMException {
  return new DOMException('The payment request was aborted.', 'AbortError');
}

function buildGatewayReference(transactionId: string): string {
  const suffix = transactionId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `DSB-${suffix || 'TXN00001'}`;
}

/**
 * Simulates an asynchronous payment gateway call:
 * - ~60% Success after ~2s
 * - ~25% Failed with realistic decline reason after ~2s
 * - ~15% Slow response (8s delay) that honours AbortSignal cancellation
 * Rejects with a NetworkError when the browser is offline.
 */
export function processMockPayment(
  payload: PaymentPayload,
  signal: AbortSignal,
  rng: () => number = Math.random,
): Promise<GatewayResponse> {
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }

  if (!navigator.onLine) {
    return Promise.reject(
      new DOMException('The browser is offline.', 'NetworkError'),
    );
  }

  const roll = rng();
  const isSlowBranch = roll >= 0.85;
  const delayMs = isSlowBranch
    ? GATEWAY_SLOW_DELAY_MS
    : GATEWAY_RESPONSE_DELAY_MS;

  return new Promise<GatewayResponse>((resolve, reject) => {
    let settled = false;

    const onAbort = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timerId);
      reject(createAbortError());
    };

    const timerId = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      signal.removeEventListener('abort', onAbort);

      if (roll < 0.6 || isSlowBranch) {
        resolve({
          ok: true,
          gatewayReference: buildGatewayReference(payload.transactionId),
          settledAt: new Date().toISOString(),
        });
        return;
      }

      const scenarioIndex = Math.floor(rng() * FAILURE_SCENARIOS.length);
      const scenario =
        FAILURE_SCENARIOS[scenarioIndex] ?? FAILURE_SCENARIOS[0];
      resolve({
        ok: false,
        errorCode: scenario.errorCode,
        reason: scenario.reason,
      });
    }, delayMs);

    signal.addEventListener('abort', onAbort, { once: true });
  });
}
