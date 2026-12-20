import type { Transaction } from '../types/payment';

export const STORAGE_KEY = 'dscribe_payment_transactions_v1';
const MAX_STORED_TRANSACTIONS = 50;
const INTERRUPTED_REASON =
  'Interrupted by a page refresh. Outcome unknown.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidTransaction(value: unknown): value is Transaction {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value['id'] === 'string' &&
    typeof value['amountMinorUnits'] === 'number' &&
    Number.isSafeInteger(value['amountMinorUnits']) &&
    (value['currency'] === 'INR' ||
      value['currency'] === 'USD' ||
      value['currency'] === 'EUR') &&
    (value['status'] === 'Processing' ||
      value['status'] === 'Success' ||
      value['status'] === 'Failed' ||
      value['status'] === 'Timeout') &&
    typeof value['attempts'] === 'number' &&
    typeof value['timestamp'] === 'string' &&
    (value['lastErrorReason'] === null ||
      typeof value['lastErrorReason'] === 'string') &&
    typeof value['cardLast4'] === 'string' &&
    (value['cardNetwork'] === 'visa' ||
      value['cardNetwork'] === 'mastercard' ||
      value['cardNetwork'] === 'amex' ||
      value['cardNetwork'] === 'unknown') &&
    typeof value['cardholderName'] === 'string'
  );
}

export function loadTransactions(): Transaction[] {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return [];
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidTransaction);
  } catch {
    return [];
  }
}

function saveTransactions(records: Transaction[]): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return;
    }
    const bounded = records.slice(0, MAX_STORED_TRANSACTIONS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully.
  }
}

/**
 * Loads history for a fresh page. A saved Processing row lost its request in the
 * refresh, so it becomes Timeout.
 */
export function loadAndRecoverTransactions(): Transaction[] {
  const saved = loadTransactions();
  if (!saved.some((item) => item.status === 'Processing')) {
    return saved;
  }

  const recovered = saved.map((item): Transaction =>
    item.status === 'Processing'
      ? { ...item, status: 'Timeout', lastErrorReason: INTERRUPTED_REASON }
      : item,
  );
  saveTransactions(recovered);
  return recovered;
}

/**
 * Upserts a transaction by its id so retries update the same row instead of duplicating.
 */
export function upsertTransaction(
  record: Transaction,
  existingList?: Transaction[],
): Transaction[] {
  const current = existingList ?? loadTransactions();
  const existingIndex = current.findIndex((item) => item.id === record.id);

  let next: Transaction[];
  if (existingIndex >= 0) {
    next = current.map((item, idx) => (idx === existingIndex ? record : item));
  } else {
    next = [record, ...current].slice(0, MAX_STORED_TRANSACTIONS);
  }

  saveTransactions(next);
  return next;
}

export function clearTransactions(): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return;
    }
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully.
  }
}
