import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import type {
  FailureKind,
  PaymentStatus,
  PaymentPayload,
} from '../types/payment';
import { formatMinorUnits } from '../utils/cardValidation';

interface StatusScreenProps {
  status: PaymentStatus;
  attemptCount: number;
  maxAttempts: number;
  activeTransactionId: string | null;
  activePayload: PaymentPayload | null;
  lastGatewayReference: string | null;
  lastErrorReason: string | null;
  failureKind: FailureKind | null;
  canRetry: boolean;
  onRetry: () => Promise<void>;
  onReset: (clearInputs?: boolean) => void;
}

export function StatusScreen({
  status,
  attemptCount,
  maxAttempts,
  activeTransactionId,
  activePayload,
  lastGatewayReference,
  lastErrorReason,
  failureKind,
  canRetry,
  onRetry,
  onReset,
}: StatusScreenProps) {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const previousStatusRef = useRef<PaymentStatus>(status);

  useEffect(() => {
    const prev = previousStatusRef.current;
    previousStatusRef.current = status;

    if (status !== 'Idle' && prev !== status) {
      headingRef.current?.focus();
    }
  }, [status]);

  if (status === 'Idle') {
    return null;
  }

  const amountLabel = activePayload
    ? formatMinorUnits(activePayload.amountMinorUnits, activePayload.currency)
    : '';

  if (status === 'Processing') {
    return (
      <section
        key={status}
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-indigo-200 bg-indigo-50 p-6 text-slate-900 shadow-xs"
      >
        <div className="flex items-start gap-4">
          <Loader2
            className="mt-0.5 h-6 w-6 shrink-0 animate-spin text-indigo-700"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="rounded text-lg font-bold text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-700"
              >
                Processing Payment...
              </h2>
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-900">
                Attempt {attemptCount} of {maxAttempts}
              </span>
            </div>
            <p className="text-sm text-slate-700">
              Authorizing {amountLabel || 'your payment'} securely. This request
              automatically times out after 6 seconds if the gateway stalls.
            </p>
            {activeTransactionId && (
              <p className="break-all font-mono text-xs text-slate-700">
                Transaction ID: {activeTransactionId}
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (status === 'Success') {
    return (
      <section
        key={status}
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-slate-900 shadow-xs"
      >
        <div className="flex items-start gap-4">
          <CheckCircle2
            className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-lg font-bold text-emerald-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
              >
                Payment Successful
              </h2>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                Attempt {attemptCount} of {maxAttempts}
              </span>
            </div>

            <p className="text-sm text-emerald-900">
              Payment of <strong className="font-semibold">{amountLabel}</strong>{' '}
              was authorized and settled.
            </p>

            <dl className="grid grid-cols-1 gap-2 rounded-xl bg-white/80 p-3 text-xs text-slate-800 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="font-semibold text-slate-600">Transaction ID</dt>
                <dd className="mt-0.5 break-all font-mono text-slate-900">
                  {activeTransactionId}
                </dd>
              </div>
              {lastGatewayReference && (
                <div>
                  <dt className="font-semibold text-slate-600">
                    Gateway Reference
                  </dt>
                  <dd className="mt-0.5 font-mono text-slate-900">
                    {lastGatewayReference}
                  </dd>
                </div>
              )}
            </dl>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => onReset(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Start New Payment</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isTimeout = status === 'Timeout';
  const failureHeading =
    failureKind === 'network' ? 'Connection problem' : 'Payment Failed';
  // On the final screen only a bank's reason adds to the final message.
  const showReason = canRetry || failureKind === 'declined';
  let retryAdvice = '';
  if (canRetry && isTimeout) {
    retryAdvice = 'You can retry safely with the same transaction ID.';
  } else if (canRetry && failureKind === 'network') {
    retryAdvice = 'Check your internet connection and try again.';
  }

  return (
    <section
      key={status}
      role="alert"
      aria-live="assertive"
      className={`rounded-2xl border p-6 text-slate-900 shadow-xs ${
        isTimeout
          ? 'border-amber-300 bg-amber-50'
          : 'border-rose-300 bg-rose-50'
      }`}
    >
      <div className="flex items-start gap-4">
        {isTimeout ? (
          <Clock
            className="mt-0.5 h-6 w-6 shrink-0 text-amber-800"
            aria-hidden="true"
          />
        ) : (
          <AlertTriangle
            className="mt-0.5 h-6 w-6 shrink-0 text-rose-700"
            aria-hidden="true"
          />
        )}

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className={`rounded text-lg font-bold focus:outline-none focus-visible:ring-2 ${
                isTimeout
                  ? 'text-amber-950 focus-visible:ring-amber-800'
                  : 'text-rose-950 focus-visible:ring-rose-700'
              }`}
            >
              {isTimeout ? 'Payment Timed Out' : failureHeading}
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isTimeout
                  ? 'bg-amber-200/80 text-amber-950'
                  : 'bg-rose-200/80 text-rose-950'
              }`}
            >
              Attempt {attemptCount} of {maxAttempts}
            </span>
          </div>

          {showReason && (
            <p
              className={`text-sm ${
                isTimeout ? 'text-amber-950' : 'text-rose-950'
              }`}
            >
              {lastErrorReason ?? 'The payment could not be completed.'}{' '}
              {retryAdvice}
            </p>
          )}

          {activeTransactionId && (
            <p className="break-all font-mono text-xs text-slate-800">
              Transaction ID: {activeTransactionId}
            </p>
          )}

          {!canRetry && (
            <p className="rounded-lg border border-rose-300 bg-white/80 px-3 py-2 text-xs font-semibold text-rose-900">
              We couldn't complete this payment after {maxAttempts} attempts. No
              further retries are allowed for this transaction. Please start a
              new payment.
            </p>
          )}

          {isTimeout && (
            <p className="rounded-lg border border-amber-300 bg-white/80 px-3 py-2 text-xs font-semibold text-amber-950">
              The previous payment's outcome is unknown. Check your history
              before paying again.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {canRetry && (
              <button
                type="button"
                onClick={() => void onRetry()}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Retry Payment</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onReset(false)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-700 focus-visible:ring-offset-2"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Start New Payment</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
