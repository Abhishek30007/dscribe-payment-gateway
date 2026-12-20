import type { TransactionRecord } from '../types/payment';

export const STORAGE_KEY = 'dscribe_payment_transactions_v1';
const MAX_STORED_TRANSACTIONS = 50;
const INTERRUPTED_REASON =
  'Interrupted by a page refresh. Outcome unknown.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidTransactionRecord(value: unknown): value is TransactionRecord {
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

/**
 * Safely loads persisted transaction records from localStorage.
 */
export function loadTransactions(): TransactionRecord[] {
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
    return parsed.filter(isValidTransactionRecord);
  } catch {
    return [];
  }
}

/**
 * Safely persists the transaction list to localStorage.
 */
export function saveTransactions(records: TransactionRecord[]): void {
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
export function loadAndRecoverTransactions(): TransactionRecord[] {
  const saved = loadTransactions();
  if (!saved.some((item) => item.status === 'Processing')) {
    return saved;
  }

  const recovered = saved.map((item): TransactionRecord =>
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
  record: TransactionRecord,
  existingList?: TransactionRecord[],
): TransactionRecord[] {
  const current = existingList ?? loadTransactions();
  const existingIndex = current.findIndex((item) => item.id === record.id);

  let next: TransactionRecord[];
  if (existingIndex >= 0) {
    next = current.map((item, idx) => (idx === existingIndex ? record : item));
  } else {
    next = [record, ...current].slice(0, MAX_STORED_TRANSACTIONS);
  }

  saveTransactions(next);
  return next;
}

/**
 * Clears all persisted transactions from localStorage.
 */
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
