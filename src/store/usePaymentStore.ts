import { create } from 'zustand';
import type {
  FailureKind,
  PaymentStatus,
  PaymentPayload,
  Transaction,
  TransactionStatus,
} from '../types/payment';
import {
  clearTransactions,
  loadAndRecoverTransactions,
  loadTransactions,
  upsertTransaction,
} from '../utils/storage';

export const MAX_PAYMENT_ATTEMPTS = 3;

interface PaymentStoreState {
  status: PaymentStatus;
  activeTransactionId: string | null;
  activePayload: PaymentPayload | null;
  attemptCount: number;
  maxAttempts: number;
  lastErrorReason: string | null;
  failureKind: FailureKind | null;
  lastGatewayReference: string | null;
  transactions: Transaction[];
  selectedTransactionId: string | null;
  startPayment: (payload: PaymentPayload) => void;
  prepareRetry: () => boolean;
  markSuccess: (transactionId: string, gatewayReference: string) => void;
  markFailed: (
    transactionId: string,
    reason: string,
    failureKind: FailureKind,
  ) => void;
  markTimeout: (transactionId: string, reason: string) => void;
  resetFlow: () => void;
  selectTransaction: (transactionId: string | null) => void;
  syncTransactions: () => void;
  clearHistory: () => void;
}

function buildRecord(
  payload: PaymentPayload,
  status: TransactionStatus,
  attempts: number,
  lastErrorReason: string | null,
  gatewayReference?: string,
): Transaction {
  return {
    id: payload.transactionId,
    amountMinorUnits: payload.amountMinorUnits,
    currency: payload.currency,
    status,
    attempts,
    timestamp: new Date().toISOString(),
    lastErrorReason,
    cardLast4: payload.cardLast4,
    cardNetwork: payload.cardNetwork,
    cardholderName: payload.cardholderName,
    ...(gatewayReference !== undefined ? { gatewayReference } : {}),
  };
}

interface AttemptOutcome {
  status: Exclude<TransactionStatus, 'Processing'>;
  lastErrorReason: string | null;
  failureKind: FailureKind | null;
  lastGatewayReference: string | null;
}

/**
 * Applies an outcome to the active payment and its history row.
 * An outcome for any other transaction is stale and leaves the state unchanged.
 */
function settleAttempt(
  state: PaymentStoreState,
  transactionId: string,
  outcome: AttemptOutcome,
): Partial<PaymentStoreState> {
  if (state.activeTransactionId !== transactionId || !state.activePayload) {
    return state;
  }

  const record = buildRecord(
    state.activePayload,
    outcome.status,
    state.attemptCount,
    outcome.lastErrorReason,
    outcome.lastGatewayReference ?? undefined,
  );
  return {
    ...outcome,
    transactions: upsertTransaction(record, state.transactions),
  };
}

export const usePaymentStore = create<PaymentStoreState>((set, get) => ({
  status: 'Idle',
  activeTransactionId: null,
  activePayload: null,
  attemptCount: 0,
  maxAttempts: MAX_PAYMENT_ATTEMPTS,
  lastErrorReason: null,
  failureKind: null,
  lastGatewayReference: null,
  transactions: loadAndRecoverTransactions(),
  selectedTransactionId: null,

  startPayment: (payload) => {
    const record = buildRecord(payload, 'Processing', 1, null);
    const nextTransactions = upsertTransaction(record, get().transactions);
    set({
      status: 'Processing',
      activeTransactionId: payload.transactionId,
      activePayload: payload,
      attemptCount: 1,
      lastErrorReason: null,
      failureKind: null,
      lastGatewayReference: null,
      transactions: nextTransactions,
    });
  },

  prepareRetry: () => {
    const state = get();
    if (
      (state.status !== 'Failed' && state.status !== 'Timeout') ||
      !state.activeTransactionId ||
      !state.activePayload ||
      state.attemptCount >= state.maxAttempts
    ) {
      return false;
    }

    const nextAttempt = state.attemptCount + 1;
    const record = buildRecord(
      state.activePayload,
      'Processing',
      nextAttempt,
      null,
    );
    const nextTransactions = upsertTransaction(record, state.transactions);

    set({
      status: 'Processing',
      attemptCount: nextAttempt,
      lastErrorReason: null,
      failureKind: null,
      lastGatewayReference: null,
      transactions: nextTransactions,
    });
    return true;
  },

  markSuccess: (transactionId, gatewayReference) => {
    set((state) =>
      settleAttempt(state, transactionId, {
        status: 'Success',
        lastErrorReason: null,
        failureKind: null,
        lastGatewayReference: gatewayReference,
      }),
    );
  },

  markFailed: (transactionId, reason, failureKind) => {
    set((state) =>
      settleAttempt(state, transactionId, {
        status: 'Failed',
        lastErrorReason: reason,
        failureKind,
        lastGatewayReference: null,
      }),
    );
  },

  markTimeout: (transactionId, reason) => {
    set((state) =>
      settleAttempt(state, transactionId, {
        status: 'Timeout',
        lastErrorReason: reason,
        failureKind: null,
        lastGatewayReference: null,
      }),
    );
  },

  resetFlow: () => {
    set({
      status: 'Idle',
      activeTransactionId: null,
      activePayload: null,
      attemptCount: 0,
      lastErrorReason: null,
      failureKind: null,
      lastGatewayReference: null,
    });
  },

  selectTransaction: (transactionId) => {
    set({ selectedTransactionId: transactionId });
  },

  syncTransactions: () => {
    set({ transactions: loadTransactions() });
  },

  clearHistory: () => {
    clearTransactions();
    set({ transactions: [], selectedTransactionId: null });
  },
}));
