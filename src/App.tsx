import { Shield } from 'lucide-react';
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { CardInput } from './components/CardInput';
import { CardPreview } from './components/CardPreview';
import { StatusScreen } from './components/StatusScreen';
import { TransactionHistory } from './components/TransactionHistory';
import { type PaymentGatewayFn, usePaymentFlow } from './hooks/usePaymentFlow';
import { usePaymentStore } from './store/usePaymentStore';

interface AppProps {
  gateway?: PaymentGatewayFn;
}

/**
 * Root checkout application composing live card preview, payment form,
 * lifecycle status display, and persistent transaction history.
 */
export function App({ gateway }: AppProps) {
  const flow = usePaymentFlow(gateway ? { gateway } : undefined);
  const clearHistory = usePaymentStore((s) => s.clearHistory);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const isFormVisible = flow.status === 'Idle' || flow.isProcessing;

  const handleStartNewPayment = (clearInputs?: boolean): void => {
    // The form must be back in the page before its Amount field can take focus.
    flushSync(() => flow.handleReset(clearInputs));
    amountInputRef.current?.focus();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-700 text-white shadow-xs">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                DScribe Pay
              </h1>
              <p className="text-xs text-slate-600">
                Resilient Payment Gateway Checkout
              </p>
            </div>
          </div>

          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
            Sandbox Mode
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* Left column: Payment Form & Status */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            <StatusScreen
              status={flow.status}
              attemptCount={flow.attemptCount}
              maxAttempts={flow.maxAttempts}
              activeTransactionId={flow.activeTransactionId}
              activePayload={flow.activePayload}
              lastGatewayReference={flow.lastGatewayReference}
              lastErrorReason={flow.lastErrorReason}
              failureKind={flow.failureKind}
              canRetry={flow.canRetry}
              onRetry={flow.handleRetry}
              onReset={handleStartNewPayment}
            />

            {isFormVisible && (
              <section
                aria-labelledby="checkout-form-heading"
                className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
              >
                <div className="mb-5 border-b border-slate-100 pb-4">
                  <h2
                    id="checkout-form-heading"
                    className="text-base font-bold text-slate-900"
                  >
                    Payment Details
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Enter card credentials below. Validation runs live as you type.
                  </p>
                </div>

                <CardInput
                  amountInputRef={amountInputRef}
                  values={flow.values}
                  errors={flow.errors}
                  cardNetwork={flow.cardNetwork}
                  isSubmitDisabled={flow.isSubmitDisabled}
                  isProcessing={flow.isProcessing}
                  onFieldChange={flow.handleFieldChange}
                  onCurrencyChange={flow.handleCurrencyChange}
                  onFieldBlur={flow.handleFieldBlur}
                  onSubmit={flow.handleSubmit}
                />
              </section>
            )}
          </div>

          {/* Right column: Live Card Preview & Transaction History */}
          <div className="min-w-0 space-y-6 lg:col-span-5">
            <CardPreview
              cardholderName={flow.values.cardholderName}
              cardNumber={flow.values.cardNumber}
              expiry={flow.values.expiry}
              amount={flow.values.amount}
              currency={flow.values.currency}
              network={flow.cardNetwork}
            />

            <TransactionHistory
              transactions={flow.transactions}
              selectedTransactionId={flow.selectedTransactionId}
              isProcessing={flow.isProcessing}
              onSelectTransaction={flow.selectTransaction}
              onClearHistory={clearHistory}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
