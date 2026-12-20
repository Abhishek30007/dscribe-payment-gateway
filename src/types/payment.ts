export type CurrencyCode = 'INR' | 'USD' | 'EUR';

export type CardNetwork = 'visa' | 'mastercard' | 'amex' | 'unknown';

export type PaymentLifecycleStatus =
  | 'Idle'
  | 'Processing'
  | 'Success'
  | 'Failed'
  | 'Timeout';

export interface PaymentFormValues {
  cardholderName: string;
  cardNumber: string;
  expiry: string;
  cvv: string;
  amount: string;
  currency: CurrencyCode;
}

export type PaymentFieldName = keyof PaymentFormValues;

export type PaymentFieldErrors = Partial<Record<PaymentFieldName, string>>;

export type PaymentTouchedFields = Partial<Record<PaymentFieldName, boolean>>;

export interface PaymentPayload {
  transactionId: string;
  amountMinorUnits: number;
  currency: CurrencyCode;
  cardholderName: string;
  cardLast4: string;
  cardNetwork: CardNetwork;
  expiry: string;
}

export type GatewayResponse =
  | {
      ok: true;
      gatewayReference: string;
      settledAt: string;
    }
  | {
      ok: false;
      errorCode: string;
      reason: string;
    };

export type FailureKind = 'declined' | 'network';

export type TransactionStatus = Exclude<PaymentLifecycleStatus, 'Idle'>;

export interface TransactionRecord {
  id: string;
  amountMinorUnits: number;
  currency: CurrencyCode;
  status: TransactionStatus;
  attempts: number;
  timestamp: string;
  lastErrorReason: string | null;
  cardLast4: string;
  cardNetwork: CardNetwork;
  cardholderName: string;
  gatewayReference?: string;
}
