import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { processMockPayment } from '../services/mockGateway';
import { usePaymentStore } from '../store/usePaymentStore';
import type {
  CardType,
  CurrencyCode,
  GatewayResponse,
  PaymentFieldErrors,
  PaymentFieldName,
  PaymentFormValues,
  PaymentPayload,
  PaymentTouchedFields,
} from '../types/payment';
import {
  detectCardNetwork,
  formatCardNumber,
  formatExpiryInput,
  getCvvLength,
  parseAmountToMinorUnits,
  stripNonDigits,
  validatePaymentForm,
} from '../utils/cardValidation';

export const PAYMENT_TIMEOUT_MS = 6000;
const TIMEOUT_MESSAGE =
  'Your payment timed out before we got a response. You can retry safely with the same transaction ID.';
const NETWORK_ERROR_MESSAGE =
  'We could not reach the payment service. Check your internet connection and try again.';
const FINAL_TIMEOUT_MESSAGE =
  'Your payment timed out and no retries remain for this transaction ID. We could not confirm the payment status.';
const FINAL_NETWORK_ERROR_MESSAGE =
  'We could not reach the payment service, and no retries remain for this transaction ID.';

export type PaymentGatewayFn = (
  payload: PaymentPayload,
  signal: AbortSignal,
) => Promise<GatewayResponse>;

interface UsePaymentFlowOptions {
  gateway?: PaymentGatewayFn;
}

const INITIAL_FORM_VALUES: PaymentFormValues = {
  cardholderName: '',
  cardNumber: '',
  expiry: '',
  cvv: '',
  amount: '',
  currency: 'INR',
};

const ALL_FIELDS: readonly PaymentFieldName[] = [
  'cardholderName',
  'cardNumber',
  'expiry',
  'cvv',
  'amount',
  'currency',
];

/**
 * Custom hook encapsulating live form validation, card formatting,
 * idempotent payment submission, 6s AbortController timeout, and retry flow.
 */
export function usePaymentFlow(options?: UsePaymentFlowOptions) {
  const gateway = options?.gateway ?? processMockPayment;

  const status = usePaymentStore((s) => s.status);
  const activeTransactionId = usePaymentStore((s) => s.activeTransactionId);
  const activePayload = usePaymentStore((s) => s.activePayload);
  const attemptCount = usePaymentStore((s) => s.attemptCount);
  const maxAttempts = usePaymentStore((s) => s.maxAttempts);
  const lastErrorReason = usePaymentStore((s) => s.lastErrorReason);
  const failureKind = usePaymentStore((s) => s.failureKind);
  const lastGatewayReference = usePaymentStore((s) => s.lastGatewayReference);
  const transactions = usePaymentStore((s) => s.transactions);
  const selectedTransactionId = usePaymentStore((s) => s.selectedTransactionId);

  const startPayment = usePaymentStore((s) => s.startPayment);
  const prepareRetry = usePaymentStore((s) => s.prepareRetry);
  const markSuccess = usePaymentStore((s) => s.markSuccess);
  const markFailed = usePaymentStore((s) => s.markFailed);
  const markTimeout = usePaymentStore((s) => s.markTimeout);
  const resetFlow = usePaymentStore((s) => s.resetFlow);
  const selectTransaction = usePaymentStore((s) => s.selectTransaction);

  const [values, setValues] = useState<PaymentFormValues>(INITIAL_FORM_VALUES);
  const [touched, setTouched] = useState<PaymentTouchedFields>({});

  const activeAbortRef = useRef<AbortController | null>(null);

  const cancelInFlight = useCallback(() => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
  }, []);

  useEffect(() => {
    return cancelInFlight;
  }, [cancelInFlight]);

  const cardNetwork: CardType = useMemo(
    () => detectCardNetwork(values.cardNumber),
    [values.cardNumber],
  );

  const validationErrors = useMemo(() => validatePaymentForm(values), [values]);
  const isFormValid = Object.keys(validationErrors).length === 0;
  const isProcessing = status === 'Processing';
  const isSubmitDisabled = !isFormValid || status !== 'Idle';
  const canRetry =
    (status === 'Failed' || status === 'Timeout') &&
    attemptCount < maxAttempts &&
    activeTransactionId !== null;

  const visibleErrors: PaymentFieldErrors = useMemo(() => {
    const next: PaymentFieldErrors = {};
    for (const field of ALL_FIELDS) {
      if (touched[field] && validationErrors[field]) {
        next[field] = validationErrors[field];
      }
    }
    return next;
  }, [touched, validationErrors]);

  const handleFieldChange = useCallback(
    (field: PaymentFieldName, rawValue: string) => {
      setValues((prev) => {
        let nextValue = rawValue;

        if (field === 'cardNumber') {
          nextValue = formatCardNumber(rawValue);
        } else if (field === 'expiry') {
          nextValue = formatExpiryInput(rawValue);
        } else if (field === 'cvv') {
          const cvvLength = getCvvLength(detectCardNetwork(prev.cardNumber));
          nextValue = stripNonDigits(rawValue).slice(0, cvvLength);
        }

        return {
          ...prev,
          [field]: nextValue,
        };
      });
    },
    [],
  );

  const handleCurrencyChange = useCallback((currency: CurrencyCode) => {
    setValues((prev) => ({ ...prev, currency }));
  }, []);

  const handleFieldBlur = useCallback((field: PaymentFieldName) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  }, []);

  const executeAttempt = useCallback(
    async (payload: PaymentPayload): Promise<void> => {
      cancelInFlight();

      const controller = new AbortController();
      activeAbortRef.current = controller;
      // Reset and unmount clear the ref, so a cancelled attempt is no longer current.
      const isCurrentAttempt = (): boolean =>
        activeAbortRef.current === controller;

      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, PAYMENT_TIMEOUT_MS);

      try {
        const response = await gateway(payload, controller.signal);
        if (!isCurrentAttempt()) {
          return;
        }

        if (response.ok) {
          markSuccess(payload.transactionId, response.gatewayReference);
        } else {
          markFailed(payload.transactionId, response.reason, 'declined');
        }
      } catch {
        if (!isCurrentAttempt()) {
          return;
        }

        const { attemptCount: attempt, maxAttempts: limit } =
          usePaymentStore.getState();
        const isFinalAttempt = attempt >= limit;

        if (timedOut) {
          markTimeout(
            payload.transactionId,
            isFinalAttempt ? FINAL_TIMEOUT_MESSAGE : TIMEOUT_MESSAGE,
          );
        } else {
          markFailed(
            payload.transactionId,
            isFinalAttempt ? FINAL_NETWORK_ERROR_MESSAGE : NETWORK_ERROR_MESSAGE,
            'network',
          );
        }
      } finally {
        clearTimeout(timeoutId);
        if (isCurrentAttempt()) {
          activeAbortRef.current = null;
        }
      }
    },
    [cancelInFlight, gateway, markFailed, markSuccess, markTimeout],
  );

  const handleSubmit = useCallback(async (): Promise<void> => {
    const currentStatus = usePaymentStore.getState().status;
    if (currentStatus !== 'Idle') {
      return;
    }

    const currentErrors = validatePaymentForm(values);
    if (Object.keys(currentErrors).length > 0) {
      setTouched({
        cardholderName: true,
        cardNumber: true,
        expiry: true,
        cvv: true,
        amount: true,
        currency: true,
      });
      return;
    }

    const amountMinorUnits = parseAmountToMinorUnits(values.amount);
    if (amountMinorUnits === null) {
      return;
    }

    const digits = stripNonDigits(values.cardNumber);
    const payload: PaymentPayload = {
      transactionId: crypto.randomUUID(),
      amountMinorUnits,
      currency: values.currency,
      cardholderName: values.cardholderName.trim(),
      cardLast4: digits.slice(-4),
      cardNetwork: detectCardNetwork(digits),
      expiry: values.expiry,
    };

    startPayment(payload);
    await executeAttempt(payload);
  }, [executeAttempt, startPayment, values]);

  const handleRetry = useCallback(async (): Promise<void> => {
    const state = usePaymentStore.getState();
    if (!state.activePayload) {
      return;
    }
    const payloadToReuse = state.activePayload;
    const allowed = prepareRetry();
    if (!allowed) {
      return;
    }
    await executeAttempt(payloadToReuse);
  }, [executeAttempt, prepareRetry]);

  const handleReset = useCallback(
    (clearInputs: boolean = false) => {
      cancelInFlight();
      resetFlow();
      if (clearInputs) {
        setValues(INITIAL_FORM_VALUES);
        setTouched({});
      }
    },
    [cancelInFlight, resetFlow],
  );

  return {
    values,
    errors: visibleErrors,
    cardNetwork,
    isSubmitDisabled,
    isProcessing,
    status,
    activeTransactionId,
    activePayload,
    attemptCount,
    maxAttempts,
    canRetry,
    lastErrorReason,
    failureKind,
    lastGatewayReference,
    transactions,
    selectedTransactionId,
    handleFieldChange,
    handleCurrencyChange,
    handleFieldBlur,
    handleSubmit,
    handleRetry,
    handleReset,
    selectTransaction,
  };
}
