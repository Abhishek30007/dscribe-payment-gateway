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

/** Returns null when the browser blocks storage, so callers can tell that from empty history. */
function readStoredTransactions(): Transaction[] | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isValidTransaction) : [];
  } catch {
    return [];
  }
}

export function loadTransactions(): Transaction[] {
  return readStoredTransactions() ?? [];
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
 * Starts from the saved list, which can hold rows from other tabs. The in-memory list is
 * used only when storage is blocked.
 */
export function upsertTransaction(
  record: Transaction,
  inMemoryList: Transaction[] = [],
): Transaction[] {
  const current = readStoredTransactions() ?? inMemoryList;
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

/**
 * Calls onChange when another tab changes the saved history. Returns an unsubscribe function.
 */
export function subscribeToOtherTabs(onChange: () => void): () => void {
  const handleStorage = (event: StorageEvent): void => {
    // The key is null when another tab clears all of localStorage.
    if (event.key === STORAGE_KEY || event.key === null) {
      onChange();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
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
