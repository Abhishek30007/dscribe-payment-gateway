import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { processMockPayment } from '../services/mockGateway';
import { usePaymentStore } from '../store/usePaymentStore';
import type {
  CardNetwork,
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
  parseAmountToMinorUnits,
  stripNonDigits,
  validatePaymentForm,
} from '../utils/cardValidation';

export const PAYMENT_TIMEOUT_MS = 6000;
const FRIENDLY_TIMEOUT_MESSAGE =
  'Payment gateway timed out after 6 seconds. No charge was captured.';
const FRIENDLY_UNEXPECTED_ERROR =
  'Unable to reach the payment gateway right now. Please try again.';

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

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException || error instanceof Error) &&
    error.name === 'AbortError'
  );
}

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
  const activeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanupInFlight = useCallback(() => {
    if (activeTimerRef.current !== null) {
      clearTimeout(activeTimerRef.current);
      activeTimerRef.current = null;
    }
    if (activeAbortRef.current !== null) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupInFlight();
    };
  }, [cleanupInFlight]);

  const cardNetwork: CardNetwork = useMemo(
    () => detectCardNetwork(values.cardNumber),
    [values.cardNumber],
  );

  const validationErrors = useMemo(() => validatePaymentForm(values), [values]);
  const isFormValid = Object.keys(validationErrors).length === 0;
  const isProcessing = status === 'Processing';
  const isSubmitDisabled = !isFormValid || isProcessing;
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
          const currentNetwork = detectCardNetwork(prev.cardNumber);
          const maxCvv = currentNetwork === 'amex' ? 4 : 3;
          nextValue = stripNonDigits(rawValue).slice(0, maxCvv);
        }

        return {
          ...prev,
          [field]: nextValue,
        };
      });

      setTouched((prev) => ({ ...prev, [field]: true }));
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
      cleanupInFlight();

      const controller = new AbortController();
      activeAbortRef.current = controller;

      let timedOut = false;
      activeTimerRef.current = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, PAYMENT_TIMEOUT_MS);

      try {
        const response = await gateway(payload, controller.signal);
        if (activeTimerRef.current !== null) {
          clearTimeout(activeTimerRef.current);
          activeTimerRef.current = null;
        }
        activeAbortRef.current = null;

        if (response.ok) {
          markSuccess(payload.transactionId, response.gatewayReference);
        } else {
          markFailed(payload.transactionId, response.reason);
        }
      } catch (error: unknown) {
        if (activeTimerRef.current !== null) {
          clearTimeout(activeTimerRef.current);
          activeTimerRef.current = null;
        }
        activeAbortRef.current = null;

        if (timedOut || isAbortError(error)) {
          markTimeout(payload.transactionId, FRIENDLY_TIMEOUT_MESSAGE);
          return;
        }

        markFailed(payload.transactionId, FRIENDLY_UNEXPECTED_ERROR);
      }
    },
    [cleanupInFlight, gateway, markFailed, markSuccess, markTimeout],
  );

  const handleSubmit = useCallback(async (): Promise<void> => {
    const currentStatus = usePaymentStore.getState().status;
    if (currentStatus === 'Processing') {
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
      cleanupInFlight();
      resetFlow();
      if (clearInputs) {
        setValues(INITIAL_FORM_VALUES);
        setTouched({});
      }
    },
    [cleanupInFlight, resetFlow],
  );

  return {
    values,
    errors: visibleErrors,
    touched,
    cardNetwork,
    isFormValid,
    isSubmitDisabled,
    isProcessing,
    status,
    activeTransactionId,
    activePayload,
    attemptCount,
    maxAttempts,
    canRetry,
    lastErrorReason,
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
