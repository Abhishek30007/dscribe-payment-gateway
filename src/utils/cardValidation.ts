import type {
  CardType,
  CurrencyCode,
  PaymentFieldErrors,
  PaymentFieldName,
  PaymentFormValues,
} from '../types/payment';

const CARD_GROUP_SIZES: Record<CardType, readonly number[]> = {
  amex: [4, 6, 5],
  visa: [4, 4, 4, 4],
  mastercard: [4, 4, 4, 4],
  unknown: [4, 4, 4, 4],
};

export function stripNonDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Detects card network from BIN prefixes (Visa, Mastercard, Amex).
 */
export function detectCardNetwork(rawOrFormatted: string): CardType {
  const digits = stripNonDigits(rawOrFormatted);
  if (!digits) {
    return 'unknown';
  }

  if (digits.startsWith('4')) {
    return 'visa';
  }

  if (digits.startsWith('34') || digits.startsWith('37')) {
    return 'amex';
  }

  if (/^5[1-5]/.test(digits)) {
    return 'mastercard';
  }

  if (digits.length >= 4) {
    const prefix4 = Number.parseInt(digits.slice(0, 4), 10);
    if (prefix4 >= 2221 && prefix4 <= 2720) {
      return 'mastercard';
    }
  }

  return 'unknown';
}

function getMaxCardDigits(network: CardType): number {
  return network === 'amex' ? 15 : 16;
}

/**
 * Formats a card number with network-aware spacing (4-6-5 for Amex, 4-4-4-4 otherwise).
 */
export function formatCardNumber(rawInput: string): string {
  const digitsOnly = stripNonDigits(rawInput);
  const network = detectCardNetwork(digitsOnly);
  const capped = digitsOnly.slice(0, getMaxCardDigits(network));
  const groups = CARD_GROUP_SIZES[network];

  const parts: string[] = [];
  let cursor = 0;
  for (const size of groups) {
    if (cursor >= capped.length) {
      break;
    }
    parts.push(capped.slice(cursor, cursor + size));
    cursor += size;
  }

  return parts.join(' ');
}

/**
 * Masks all digits except the last 4 entered digits while preserving card spacing.
 */
export function maskCardNumber(rawOrFormatted: string): string {
  const digits = stripNonDigits(rawOrFormatted);
  const network = detectCardNetwork(digits);
  const targetLength = getMaxCardDigits(network);
  const groups = CARD_GROUP_SIZES[network];
  const visibleStart = Math.max(0, digits.length - 4);

  const chars: string[] = [];
  for (let i = 0; i < targetLength; i += 1) {
    const ch = digits[i];
    if (ch !== undefined && i >= visibleStart) {
      chars.push(ch);
    } else {
      chars.push('•');
    }
  }

  const joined = chars.join('');
  const parts: string[] = [];
  let cursor = 0;
  for (const size of groups) {
    parts.push(joined.slice(cursor, cursor + size));
    cursor += size;
  }

  return parts.join(' ');
}

/**
 * Runs the Luhn modulus-10 checksum on a numeric card string.
 */
export function isValidLuhn(rawOrFormatted: string): boolean {
  const digits = stripNonDigits(rawOrFormatted);
  if (digits.length < 13) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const char = digits[i];
    if (char === undefined) {
      return false;
    }
    let digit = Number.parseInt(char, 10);
    if (Number.isNaN(digit)) {
      return false;
    }

    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export function validateCardholderName(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'Cardholder name is required.';
  }
  if (trimmed.length < 2) {
    return 'Cardholder name must be at least 2 characters.';
  }
  if (!/^\p{L}[\p{L}\p{M}\s'’.-]*$/u.test(trimmed)) {
    return 'Enter a valid name using letters, spaces, hyphens, or apostrophes.';
  }
  return undefined;
}

/**
 * Validates card number length by network and Luhn checksum.
 */
export function validateCardNumber(value: string): string | undefined {
  const digits = stripNonDigits(value);
  if (!digits) {
    return 'Card number is required.';
  }

  const network = detectCardNetwork(digits);
  if (network === 'amex' && digits.length !== 15) {
    return 'American Express cards must be 15 digits.';
  }
  if (network === 'visa' && digits.length !== 13 && digits.length !== 16) {
    return 'Visa cards must be 13 or 16 digits.';
  }
  if (network === 'mastercard' && digits.length !== 16) {
    return 'Mastercard numbers must be 16 digits.';
  }
  if (network === 'unknown') {
    // Some Mastercard ranges need four digits before the network is certain.
    return digits.length < 4
      ? 'Enter your full card number.'
      : 'We only accept Visa, Mastercard and American Express cards.';
  }

  if (!isValidLuhn(digits)) {
    return 'Invalid card number. Please check the digits.';
  }

  return undefined;
}

/**
 * Formats typed, pasted or autofilled expiry input as MM/YY.
 * Also reads MM/YYYY, MMYYYY and a single-digit month such as 8/29.
 */
export function formatExpiryInput(rawInput: string): string {
  const digits = stripNonDigits(rawInput);
  const parts = /^\D*(\d+)\D+(\d*)/.exec(rawInput);
  let month = digits.slice(0, 2);
  let year = digits.slice(2);

  // Inserting a month digit can push one past the slash (112/9 means 11/29), so a long
  // month is cut only when there are too many digits. A lone 0 is an unfinished month.
  const typedMonth = parts?.[1] ?? '0';
  if (typedMonth !== '0' && (typedMonth.length <= 2 || digits.length > 4)) {
    month = typedMonth.slice(0, 2).padStart(2, '0');
    year = parts?.[2] ?? '';
  }

  const shortYear = /^20\d{2}$/.test(year) ? year.slice(2) : year.slice(0, 2);
  return shortYear ? `${month}/${shortYear}` : month;
}

/**
 * Finds the cursor position just after the given number of digits in a formatted value.
 */
export function getCaretAfterDigits(formatted: string, digitCount: number): number {
  let position = 0;
  let digitsSeen = 0;
  while (digitsSeen < digitCount && position < formatted.length) {
    if (/\d/.test(formatted.charAt(position))) {
      digitsSeen += 1;
    }
    position += 1;
  }
  return position;
}

/**
 * Validates MM/YY expiry string, rejecting invalid months and past months.
 */
export function validateExpiry(
  value: string,
  referenceDate: Date = new Date(),
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Expiry date is required.';
  }

  const match = /^(\d{2})\/(\d{2})$/.exec(trimmed);
  if (!match) {
    return 'Enter expiry date in MM/YY format.';
  }

  const monthStr = match[1];
  const yearStr = match[2];
  if (!monthStr || !yearStr) {
    return 'Enter expiry date in MM/YY format.';
  }

  const month = Number.parseInt(monthStr, 10);
  const yearTwoDigits = Number.parseInt(yearStr, 10);

  if (month < 1 || month > 12) {
    return 'Expiry month must be between 01 and 12.';
  }

  const expiryYear = 2000 + yearTwoDigits;
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;

  if (
    expiryYear < currentYear ||
    (expiryYear === currentYear && month < currentMonth)
  ) {
    return 'This card has expired. Use a card that is still valid.';
  }

  return undefined;
}

export function getCvvLength(network: CardType): 3 | 4 {
  return network === 'amex' ? 4 : 3;
}

export function validateCvv(
  value: string,
  network: CardType,
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'CVV is required.';
  }

  if (!/^\d+$/.test(trimmed) || trimmed.length !== getCvvLength(network)) {
    return network === 'amex'
      ? 'CVV must be 4 digits for American Express.'
      : 'CVV must be 3 digits.';
  }

  return undefined;
}

// Commas must group thousands (1,499 or 1,00,000), so "1,50" is not read as 150.
const AMOUNT_PATTERN = /^(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d*))?$/;

/**
 * Parses a decimal currency string into exact integer minor units (paise/cents).
 * Returns null if invalid or <= 0.
 */
export function parseAmountToMinorUnits(rawAmount: string): number | null {
  const trimmed = rawAmount.trim();
  const match = AMOUNT_PATTERN.exec(trimmed);
  const fracPart = match?.[1] ?? '';
  if (!match || fracPart.length > 2) {
    return null;
  }

  const [wholePart = '0'] = trimmed.replaceAll(',', '').split('.');
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(fracPart.padEnd(2, '0'), 10);
  const minorUnits = whole * 100 + frac;

  if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) {
    return null;
  }

  return minorUnits;
}

/**
 * Validates payment amount using exact integer minor-unit rules (> 0, <= 2 decimals).
 */
export function validateAmount(rawAmount: string): string | undefined {
  const trimmed = rawAmount.trim();
  if (!trimmed) {
    return 'Amount is required.';
  }

  if (trimmed.startsWith('-')) {
    return 'Amount must be greater than 0.';
  }

  const match = AMOUNT_PATTERN.exec(trimmed);
  if (!match) {
    return 'Enter a valid numeric amount.';
  }

  if ((match[1] ?? '').length > 2) {
    return 'Amount can have at most 2 decimal places.';
  }

  if (parseAmountToMinorUnits(trimmed) === null) {
    return /[1-9]/.test(trimmed)
      ? 'Amount is too large.'
      : 'Amount must be greater than 0.';
  }

  return undefined;
}

/**
 * Formats exact integer minor units into localized currency display.
 */
export function formatMinorUnits(
  minorUnits: number,
  currency: CurrencyCode,
): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minorUnits / 100);
}

/**
 * Formats a typed amount for display, or returns null while it is not valid.
 */
export function formatAmountInput(
  rawAmount: string,
  currency: CurrencyCode,
): string | null {
  const minorUnits = parseAmountToMinorUnits(rawAmount);
  return minorUnits === null ? null : formatMinorUnits(minorUnits, currency);
}

function validatePaymentField(
  field: PaymentFieldName,
  values: PaymentFormValues,
  referenceDate: Date = new Date(),
): string | undefined {
  switch (field) {
    case 'cardholderName':
      return validateCardholderName(values.cardholderName);
    case 'cardNumber':
      return validateCardNumber(values.cardNumber);
    case 'expiry':
      return validateExpiry(values.expiry, referenceDate);
    case 'cvv':
      return validateCvv(values.cvv, detectCardNetwork(values.cardNumber));
    case 'amount':
      return validateAmount(values.amount);
    case 'currency':
      return undefined;
  }
}

/**
 * Validates all fields of the payment form and returns an error map.
 */
export function validatePaymentForm(
  values: PaymentFormValues,
  referenceDate: Date = new Date(),
): PaymentFieldErrors {
  const errors: PaymentFieldErrors = {};
  const fields: readonly PaymentFieldName[] = [
    'cardholderName',
    'cardNumber',
    'expiry',
    'cvv',
    'amount',
    'currency',
  ];

  for (const field of fields) {
    const error = validatePaymentField(field, values, referenceDate);
    if (error !== undefined) {
      errors[field] = error;
    }
  }

  return errors;
}
