import { create } from 'zustand';
import type {
  FailureKind,
  PaymentLifecycleStatus,
  PaymentPayload,
  TransactionRecord,
  TransactionStatus,
} from '../types/payment';
import {
  clearTransactions,
  loadAndRecoverTransactions,
  upsertTransaction,
} from '../utils/storage';

export const MAX_PAYMENT_ATTEMPTS = 3;

interface PaymentStoreState {
  status: PaymentLifecycleStatus;
  activeTransactionId: string | null;
  activePayload: PaymentPayload | null;
  attemptCount: number;
  maxAttempts: number;
  lastErrorReason: string | null;
  failureKind: FailureKind | null;
  lastGatewayReference: string | null;
  transactions: TransactionRecord[];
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
  clearHistory: () => void;
}

function buildRecord(
  payload: PaymentPayload,
  status: TransactionStatus,
  attempts: number,
  lastErrorReason: string | null,
  gatewayReference?: string,
): TransactionRecord {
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
    const state = get();
    if (
      state.activeTransactionId !== transactionId ||
      !state.activePayload
    ) {
      return;
    }

    const record = buildRecord(
      state.activePayload,
      'Success',
      state.attemptCount,
      null,
      gatewayReference,
    );
    const nextTransactions = upsertTransaction(record, state.transactions);

    set({
      status: 'Success',
      lastErrorReason: null,
      lastGatewayReference: gatewayReference,
      transactions: nextTransactions,
    });
  },

  markFailed: (transactionId, reason, failureKind) => {
    const state = get();
    if (
      state.activeTransactionId !== transactionId ||
      !state.activePayload
    ) {
      return;
    }

    const record = buildRecord(
      state.activePayload,
      'Failed',
      state.attemptCount,
      reason,
    );
    const nextTransactions = upsertTransaction(record, state.transactions);

    set({
      status: 'Failed',
      lastErrorReason: reason,
      failureKind,
      lastGatewayReference: null,
      transactions: nextTransactions,
    });
  },

  markTimeout: (transactionId, reason) => {
    const state = get();
    if (
      state.activeTransactionId !== transactionId ||
      !state.activePayload
    ) {
      return;
    }

    const record = buildRecord(
      state.activePayload,
      'Timeout',
      state.attemptCount,
      reason,
    );
    const nextTransactions = upsertTransaction(record, state.transactions);

    set({
      status: 'Timeout',
      lastErrorReason: reason,
      lastGatewayReference: null,
      transactions: nextTransactions,
    });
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

  clearHistory: () => {
    clearTransactions();
    set({ transactions: [], selectedTransactionId: null });
  },
}));
