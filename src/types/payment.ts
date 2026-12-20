export type CurrencyCode = 'INR' | 'USD' | 'EUR';

export type CardType = 'visa' | 'mastercard' | 'amex' | 'unknown';

export type PaymentStatus =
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
  cardNetwork: CardType;
  expiry: string;
}

/**
 * What a gateway returns. settledAt and errorCode are part of that contract, as a real
 * gateway would send them, but the page does not show them.
 */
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

export type TransactionStatus = Exclude<PaymentStatus, 'Idle'>;

export interface Transaction {
  id: string;
  amountMinorUnits: number;
  currency: CurrencyCode;
  status: TransactionStatus;
  attempts: number;
  timestamp: string;
  lastErrorReason: string | null;
  cardLast4: string;
  cardNetwork: CardType;
  cardholderName: string;
  gatewayReference?: string;
}
