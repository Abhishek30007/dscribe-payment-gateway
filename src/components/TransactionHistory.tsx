import { History, Trash2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { MAX_PAYMENT_ATTEMPTS } from '../store/usePaymentStore';
import type { TransactionRecord, TransactionStatus } from '../types/payment';
import { formatMinorUnits } from '../utils/cardValidation';

interface TransactionHistoryProps {
  transactions: TransactionRecord[];
  selectedTransactionId: string | null;
  isProcessing: boolean;
  onSelectTransaction: (id: string | null) => void;
  onClearHistory: () => void;
}

const STATUS_BADGE: Record<TransactionStatus, string> = {
  Processing: 'bg-indigo-100 text-indigo-900',
  Success: 'bg-emerald-100 text-emerald-900',
  Failed: 'bg-rose-100 text-rose-900',
  Timeout: 'bg-amber-100 text-amber-950',
};

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Persistent localStorage transaction history list and accessible detail modal (BR-5, BR-6).
 */
export function TransactionHistory({
  transactions,
  selectedTransactionId,
  isProcessing,
  onSelectTransaction,
  onClearHistory,
}: TransactionHistoryProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const selectedTransaction =
    transactions.find((item) => item.id === selectedTransactionId) ?? null;

  const isModalOpen = selectedTransaction !== null;

  useEffect(() => {
    if (!isModalOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onSelectTransaction(null);
      } else if (event.key === 'Tab') {
        // Close is the only control in the dialog, so Tab always stays on it.
        event.preventDefault();
        closeButtonRef.current?.focus();
      }
    };

    // A payment result can move focus behind the dialog while it is open.
    const handleFocusIn = (event: FocusEvent): void => {
      if (
        event.target instanceof Node &&
        !dialogRef.current?.contains(event.target)
      ) {
        closeButtonRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.body.style.overflow = previousOverflow;
      lastTriggerRef.current?.focus();
    };
  }, [isModalOpen, onSelectTransaction]);

  const handleCloseModal = (): void => {
    onSelectTransaction(null);
  };

  const handleClear = (): void => {
    if (window.confirm('Clear all transaction history? This cannot be undone.')) {
      onClearHistory();
    }
  };

  return (
    <section
      aria-labelledby="transaction-history-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-indigo-700" aria-hidden="true" />
          <h2
            id="transaction-history-heading"
            className="text-base font-bold text-slate-900"
          >
            Transaction History
          </h2>
        </div>

        {transactions.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            disabled={isProcessing}
            className="disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {transactions.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
          No transactions recorded yet. Completed or failed payments appear here
          and persist across reloads.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {transactions.map((tx) => (
            <li key={tx.id} className="py-3 first:pt-0 last:pb-0">
              <button
                type="button"
                onClick={(event) => {
                  lastTriggerRef.current = event.currentTarget;
                  onSelectTransaction(tx.id);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl p-2 text-left transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                <span className="sr-only">View transaction </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {formatMinorUnits(tx.amountMinorUnits, tx.currency)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[tx.status]}`}
                    >
                      {tx.status}
                    </span>
                  </div>
                  <p className="mt-1 break-all font-mono text-xs text-slate-700">
                    {tx.id}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    •••• {tx.cardLast4} · Attempt {tx.attempts}/
                    {MAX_PAYMENT_ATTEMPTS} · {formatTimestamp(tx.timestamp)}
                  </p>
                </div>

                <span className="shrink-0 text-xs font-semibold text-indigo-700">
                  Details
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedTransaction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={handleCloseModal}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-modal-title"
            className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-200"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="tx-modal-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Transaction Details
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  {formatTimestamp(selectedTransaction.timestamp)}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close transaction details"
                onClick={handleCloseModal}
                className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-600">Amount</dt>
                <dd className="font-mono font-bold text-slate-900">
                  {formatMinorUnits(
                    selectedTransaction.amountMinorUnits,
                    selectedTransaction.currency,
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-600">Status</dt>
                <dd>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[selectedTransaction.status]}`}
                  >
                    {selectedTransaction.status}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-600">Card</dt>
                <dd className="font-mono text-slate-900 uppercase">
                  {selectedTransaction.cardNetwork} ••••{' '}
                  {selectedTransaction.cardLast4}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-600">Cardholder</dt>
                <dd className="text-slate-900">
                  {selectedTransaction.cardholderName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-600">Attempts</dt>
                <dd className="font-mono text-slate-900">
                  {selectedTransaction.attempts} / {MAX_PAYMENT_ATTEMPTS}
                </dd>
              </div>
              <div className="border-b border-slate-100 pb-2">
                <dt className="font-medium text-slate-600">
                  Idempotent Transaction ID
                </dt>
                <dd className="mt-1 break-all font-mono text-xs text-slate-900">
                  {selectedTransaction.id}
                </dd>
              </div>
              {selectedTransaction.gatewayReference && (
                <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                  <dt className="font-medium text-slate-600">
                    Gateway Reference
                  </dt>
                  <dd className="font-mono text-xs font-semibold text-slate-900">
                    {selectedTransaction.gatewayReference}
                  </dd>
                </div>
              )}
              {selectedTransaction.lastErrorReason && (
                <div className="rounded-lg bg-rose-50 p-3">
                  <dt className="text-xs font-semibold text-rose-900">
                    Failure / Timeout Reason
                  </dt>
                  <dd className="mt-1 text-xs text-rose-800">
                    {selectedTransaction.lastErrorReason}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
