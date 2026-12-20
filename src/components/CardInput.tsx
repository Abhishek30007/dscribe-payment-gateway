import { CreditCard, Lock, ShieldCheck } from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';
import type {
  CardType,
  CurrencyCode,
  PaymentFieldErrors,
  PaymentFieldName,
  PaymentFormValues,
} from '../types/payment';
import {
  formatAmountInput,
  getCaretAfterDigits,
  getCvvLength,
  stripNonDigits,
} from '../utils/cardValidation';

interface CardInputProps {
  amountInputRef: RefObject<HTMLInputElement | null>;
  values: PaymentFormValues;
  errors: PaymentFieldErrors;
  cardNetwork: CardType;
  isSubmitDisabled: boolean;
  isProcessing: boolean;
  onFieldChange: (field: PaymentFieldName, value: string) => void;
  onCurrencyChange: (currency: CurrencyCode) => void;
  onFieldBlur: (field: PaymentFieldName) => void;
  onSubmit: () => Promise<void>;
}

const NETWORK_DISPLAY: Record<CardType, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'Amex',
  unknown: 'Card',
};

const CURRENCIES: readonly CurrencyCode[] = ['INR', 'USD', 'EUR'];

function inputClassName(hasError: boolean): string {
  const base =
    'mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs transition placeholder:text-slate-500 focus:outline-none focus:ring-2';
  return hasError
    ? `${base} border-rose-600 focus:border-rose-600 focus:ring-rose-500/30`
    : `${base} border-slate-300 focus:border-indigo-600 focus:ring-indigo-500/30`;
}

export function CardInput({
  amountInputRef,
  values,
  errors,
  cardNetwork,
  isSubmitDisabled,
  isProcessing,
  onFieldChange,
  onCurrencyChange,
  onFieldBlur,
  onSubmit,
}: CardInputProps) {
  const pendingCaretRef = useRef<{
    input: HTMLInputElement;
    digitsBeforeCaret: number;
  } | null>(null);

  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    if (!pending) {
      return;
    }
    pendingCaretRef.current = null;
    const caret = getCaretAfterDigits(
      pending.input.value,
      pending.digitsBeforeCaret,
    );
    pending.input.setSelectionRange(caret, caret);
  });

  const handleFormattedChange = (
    field: 'cardNumber' | 'expiry',
    event: ChangeEvent<HTMLInputElement>,
  ): void => {
    const input = event.target;
    const caret = input.selectionStart ?? input.value.length;
    pendingCaretRef.current = {
      input,
      // Formatting can add a leading zero, so a cursor at the end must stay at the end.
      digitsBeforeCaret:
        caret === input.value.length
          ? input.value.length
          : stripNonDigits(input.value.slice(0, caret)).length,
    };

    // Deleting a digit from 12/29 leaves 1/29, which must not be padded to 01/29.
    const isDeletion =
      event.nativeEvent instanceof InputEvent &&
      event.nativeEvent.inputType.startsWith('delete');
    onFieldChange(field, isDeletion ? stripNonDigits(input.value) : input.value);
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void onSubmit();
  };

  const submitAmountText =
    formatAmountInput(values.amount, values.currency) ?? 'Now';
  const cvvLength = getCvvLength(cardNetwork);

  return (
    <form
      onSubmit={handleFormSubmit}
      noValidate
      aria-label="Card payment checkout form"
      className="space-y-5"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <label
            htmlFor="payment-amount"
            className="block text-sm font-semibold text-slate-800"
          >
            Amount
          </label>
          <input
            ref={amountInputRef}
            id="payment-amount"
            name="amount"
            type="text"
            inputMode="decimal"
            autoComplete="transaction-amount"
            placeholder="1499.50"
            value={values.amount}
            disabled={isProcessing}
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={
              errors.amount
                ? 'payment-amount-error payment-amount-hint'
                : 'payment-amount-hint'
            }
            onChange={(e) => onFieldChange('amount', e.target.value)}
            onBlur={() => onFieldBlur('amount')}
            className={inputClassName(Boolean(errors.amount))}
          />
          <p id="payment-amount-hint" className="mt-1 text-xs text-slate-600">
            Up to 2 decimal places.
          </p>
          {errors.amount && (
            <p
              id="payment-amount-error"
              role="alert"
              className="mt-1 text-xs font-medium text-rose-700"
            >
              {errors.amount}
            </p>
          )}
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="payment-currency"
            className="block text-sm font-semibold text-slate-800"
          >
            Currency
          </label>
          <select
            id="payment-currency"
            name="currency"
            value={values.currency}
            disabled={isProcessing}
            onChange={(e) =>
              onCurrencyChange(e.target.value as CurrencyCode)
            }
            className={inputClassName(false)}
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label
          htmlFor="cardholder-name"
          className="block text-sm font-semibold text-slate-800"
        >
          Cardholder Name
        </label>
        <input
          id="cardholder-name"
          name="cardholderName"
          type="text"
          autoComplete="cc-name"
          placeholder="Abhishek Kumar"
          value={values.cardholderName}
          disabled={isProcessing}
          aria-invalid={Boolean(errors.cardholderName)}
          aria-describedby={
            errors.cardholderName ? 'cardholder-name-error' : undefined
          }
          onChange={(e) => onFieldChange('cardholderName', e.target.value)}
          onBlur={() => onFieldBlur('cardholderName')}
          className={inputClassName(Boolean(errors.cardholderName))}
        />
        {errors.cardholderName && (
          <p
            id="cardholder-name-error"
            role="alert"
            className="mt-1 text-xs font-medium text-rose-700"
          >
            {errors.cardholderName}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="card-number"
            className="block text-sm font-semibold text-slate-800"
          >
            Card Number
          </label>
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{NETWORK_DISPLAY[cardNetwork]}</span>
          </span>
        </div>
        <input
          id="card-number"
          name="cardNumber"
          type="text"
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="4242 4242 4242 4242"
          value={values.cardNumber}
          disabled={isProcessing}
          aria-invalid={Boolean(errors.cardNumber)}
          aria-describedby={
            errors.cardNumber
              ? 'card-number-error card-number-hint'
              : 'card-number-hint'
          }
          onChange={(e) => handleFormattedChange('cardNumber', e)}
          onBlur={() => onFieldBlur('cardNumber')}
          className={`${inputClassName(Boolean(errors.cardNumber))} font-mono`}
        />
        <p id="card-number-hint" className="mt-1 text-xs text-slate-600">
          We accept Visa, Mastercard and American Express.
        </p>
        {errors.cardNumber && (
          <p
            id="card-number-error"
            role="alert"
            className="mt-1 text-xs font-medium text-rose-700"
          >
            {errors.cardNumber}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="card-expiry"
            className="block text-sm font-semibold text-slate-800"
          >
            Expiry (MM/YY)
          </label>
          <input
            id="card-expiry"
            name="expiry"
            type="text"
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="08/29"
            value={values.expiry}
            disabled={isProcessing}
            aria-invalid={Boolean(errors.expiry)}
            aria-describedby={errors.expiry ? 'card-expiry-error' : undefined}
            onChange={(e) => handleFormattedChange('expiry', e)}
            onBlur={() => onFieldBlur('expiry')}
            className={`${inputClassName(Boolean(errors.expiry))} font-mono`}
          />
          {errors.expiry && (
            <p
              id="card-expiry-error"
              role="alert"
              className="mt-1 text-xs font-medium text-rose-700"
            >
              {errors.expiry}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="card-cvv"
            className="block text-sm font-semibold text-slate-800"
          >
            CVV ({cvvLength} digits)
          </label>
          <input
            id="card-cvv"
            name="cvv"
            type="password"
            inputMode="numeric"
            autoComplete="cc-csc"
            placeholder={'1234'.slice(0, cvvLength)}
            maxLength={cvvLength}
            value={values.cvv}
            disabled={isProcessing}
            aria-invalid={Boolean(errors.cvv)}
            aria-describedby={errors.cvv ? 'card-cvv-error' : undefined}
            onChange={(e) => onFieldChange('cvv', e.target.value)}
            onBlur={() => onFieldBlur('cvv')}
            className={`${inputClassName(Boolean(errors.cvv))} font-mono`}
          />
          {errors.cvv && (
            <p
              id="card-cvv-error"
              role="alert"
              className="mt-1 text-xs font-medium text-rose-700"
            >
              {errors.cvv}
            </p>
          )}
        </div>
      </div>

      <div className="pt-2">
        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-700"
        >
          <Lock className="h-4 w-4" aria-hidden="true" />
          <span>
            {isProcessing
              ? 'Processing Payment...'
              : `Pay ${submitAmountText}`}
          </span>
        </button>

        <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Test mode. No real card is charged.</span>
        </p>
      </div>
    </form>
  );
}
