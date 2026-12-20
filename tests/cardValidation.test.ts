import { describe, expect, it } from 'vitest';
import {
  detectCardNetwork,
  formatCardNumber,
  formatExpiryInput,
  formatMinorUnits,
  getCaretAfterDigits,
  isValidLuhn,
  maskCardNumber,
  parseAmountToMinorUnits,
  validateAmount,
  validateCardholderName,
  validateCardNumber,
  validateCvv,
  validateExpiry,
  validatePaymentForm,
} from '../src/utils/cardValidation';

describe('Card formatting, BIN detection & validation', () => {
  describe('detectCardNetwork', () => {
    it('detects Visa for numbers starting with 4', () => {
      expect(detectCardNetwork('4')).toBe('visa');
      expect(detectCardNetwork('4242 4242 4242 4242')).toBe('visa');
    });

    it('detects Mastercard for 51-55 and 2221-2720 ranges', () => {
      expect(detectCardNetwork('5100 0000 0000 0000')).toBe('mastercard');
      expect(detectCardNetwork('5555 5555 5555 4444')).toBe('mastercard');
      expect(detectCardNetwork('2221 0000 0000 0009')).toBe('mastercard');
      expect(detectCardNetwork('2720 9999 9999 9999')).toBe('mastercard');
      expect(detectCardNetwork('2220 0000 0000 0000')).toBe('unknown');
      expect(detectCardNetwork('2721 0000 0000 0000')).toBe('unknown');
    });

    it('detects Amex for 34 and 37 prefixes', () => {
      expect(detectCardNetwork('3400 000000 00009')).toBe('amex');
      expect(detectCardNetwork('3782 822463 10005')).toBe('amex');
      expect(detectCardNetwork('3500 0000 0000 0000')).toBe('unknown');
    });

    it('returns unknown for unrecognized or empty prefixes', () => {
      expect(detectCardNetwork('')).toBe('unknown');
      expect(detectCardNetwork('6011 1111 1111 1117')).toBe('unknown');
    });
  });

  describe('formatCardNumber & maskCardNumber', () => {
    it('formats 16-digit Visa/Mastercard in 4-4-4-4 blocks', () => {
      expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242');
      expect(formatCardNumber('5555-5555-5555-4444')).toBe('5555 5555 5555 4444');
    });

    it('formats Amex in 4-6-5 blocks and caps at 15 digits', () => {
      expect(formatCardNumber('378282246310005999')).toBe('3782 822463 10005');
    });

    it('masks all digits except the last 4 while preserving grouping', () => {
      expect(maskCardNumber('4242 4242 4242 4242')).toBe('•••• •••• •••• 4242');
      expect(maskCardNumber('3782 822463 10005')).toBe('•••• •••••• •0005');
      expect(maskCardNumber('')).toBe('•••• •••• •••• ••••');
    });
  });

  describe('isValidLuhn & validateCardNumber', () => {
    it('validates known Luhn-passing test cards and rejects invalid check digits', () => {
      expect(isValidLuhn('4242424242424242')).toBe(true);
      expect(isValidLuhn('5555555555554444')).toBe(true);
      expect(isValidLuhn('378282246310005')).toBe(true);
      expect(isValidLuhn('4242424242424243')).toBe(false);
    });

    it('enforces network-specific lengths and Luhn check in validateCardNumber', () => {
      expect(validateCardNumber('4242 4242 4242 4242')).toBeUndefined();
      expect(validateCardNumber('3782 822463 10005')).toBeUndefined();
      expect(validateCardNumber('4242 4242 4242 4243')).toMatch(/invalid card number/i);
      expect(validateCardNumber('3782 822463 1000')).toMatch(/15 digits/i);
      expect(validateCardNumber('')).toMatch(/required/i);
    });

    it('rejects other card networks, but not a prefix that could still be Mastercard', () => {
      expect(validateCardNumber('6011 1111 1111 1117')).toMatch(/only accept/i);
      expect(validateCardNumber('3530 1113 3330 0000')).toMatch(/only accept/i);
      expect(validateCardNumber('222')).toMatch(/full card number/i);
    });
  });

  describe('formatExpiryInput & validateExpiry', () => {
    const dec2026 = new Date(2026, 11, 18); // Dec 2026 (month index 11 -> 12)

    it('formats digits into MM/YY', () => {
      expect(formatExpiryInput('1228')).toBe('12/28');
      expect(formatExpiryInput('09')).toBe('09');
      expect(formatExpiryInput('092')).toBe('09/2');
    });

    it.each([
      ['08/2029', '08/29'],
      ['08 / 2029', '08/29'],
      ['082029', '08/29'],
      ['8/29', '08/29'],
      ['8/2029', '08/29'],
      ['08/29', '08/29'],
      ['8/', '08'],
      ['08/295', '08/29'],
      ['112/9', '11/29'],
      ['108/29', '10/29'],
    ])('reads the expiry %s as %s', (input, expected) => {
      expect(formatExpiryInput(input)).toBe(expected);
    });

    it.each(['00/2029', '13/2029'])('still rejects the invalid month in %s', (input) => {
      expect(validateExpiry(formatExpiryInput(input), dec2026)).toMatch(/month/i);
    });

    it('still rejects past and incomplete dates after formatting', () => {
      expect(validateExpiry(formatExpiryInput('08/2025'), dec2026)).toMatch(/expired/i);
      expect(validateExpiry(formatExpiryInput('08/2'), dec2026)).toMatch(/MM\/YY/);
    });

    it('finds the cursor position after a number of digits', () => {
      expect(getCaretAfterDigits('4242 4242', 0)).toBe(0);
      expect(getCaretAfterDigits('4242 4242', 4)).toBe(4);
      expect(getCaretAfterDigits('4242 4242', 5)).toBe(6);
      expect(getCaretAfterDigits('08/29', 9)).toBe(5);
    });

    it('rejects months < 01 or > 12', () => {
      expect(validateExpiry('00/28', dec2026)).toMatch(/month/i);
      expect(validateExpiry('13/28', dec2026)).toMatch(/month/i);
    });

    it('rejects past months and accepts a card through its expiry month', () => {
      expect(validateExpiry('11/26', dec2026)).toMatch(/expired/i);
      expect(validateExpiry('12/25', dec2026)).toMatch(/expired/i);
      expect(validateExpiry('12/26', dec2026)).toBeUndefined();
      expect(validateExpiry('01/27', dec2026)).toBeUndefined();
      expect(validateExpiry('12/30', dec2026)).toBeUndefined();
    });
  });

  describe('validateCvv', () => {
    it('requires 4 digits for Amex and 3 digits otherwise', () => {
      expect(validateCvv('1234', 'amex')).toBeUndefined();
      expect(validateCvv('123', 'amex')).toMatch(/4 digits/i);
      expect(validateCvv('123', 'visa')).toBeUndefined();
      expect(validateCvv('1234', 'visa')).toMatch(/3 digits/i);
      expect(validateCvv('12', 'mastercard')).toMatch(/3 digits/i);
    });
  });

  describe('parseAmountToMinorUnits, validateAmount & formatMinorUnits', () => {
    it('converts decimal strings to exact integer minor units without floating-point drift', () => {
      expect(parseAmountToMinorUnits('19.99')).toBe(1999);
      expect(parseAmountToMinorUnits('500')).toBe(50000);
      expect(parseAmountToMinorUnits('10.5')).toBe(1050);
      expect(parseAmountToMinorUnits('0.01')).toBe(1);
      expect(parseAmountToMinorUnits('0')).toBeNull();
      expect(parseAmountToMinorUnits('-12.00')).toBeNull();
      expect(parseAmountToMinorUnits('12.345')).toBeNull();
      expect(parseAmountToMinorUnits('abc')).toBeNull();
    });

    it('validates positive amounts with at most 2 decimals', () => {
      expect(validateAmount('1499.50')).toBeUndefined();
      expect(validateAmount('0')).toMatch(/greater than 0/i);
      expect(validateAmount('12.999')).toMatch(/2 decimal/i);
      expect(validateAmount('')).toMatch(/required/i);
    });

    it('accepts grouped thousands and a trailing decimal point', () => {
      expect(parseAmountToMinorUnits('1,499')).toBe(149900);
      expect(parseAmountToMinorUnits('1,00,000.5')).toBe(10000050);
      expect(parseAmountToMinorUnits('1499.')).toBe(149900);
      expect(validateAmount('1,499')).toBeUndefined();
      expect(validateAmount('1499.')).toBeUndefined();
    });

    it('rejects misplaced commas and more than 2 decimals', () => {
      expect(parseAmountToMinorUnits('1,50')).toBeNull();
      expect(validateAmount('1,50')).toMatch(/valid numeric/i);
      expect(validateAmount('1,,499')).toMatch(/valid numeric/i);
      expect(validateAmount('1,499.999')).toMatch(/2 decimal/i);
    });

    it('says when an amount is too large, and still rejects zero and negatives', () => {
      expect(validateAmount('999999999999999999')).toBe('Amount is too large.');
      expect(validateAmount('0.00')).toMatch(/greater than 0/i);
      expect(validateAmount('-5')).toMatch(/greater than 0/i);
    });

    it('formats minor units cleanly for INR, USD, and EUR', () => {
      expect(formatMinorUnits(149950, 'INR')).toContain('1,499.50');
      expect(formatMinorUnits(2500, 'USD')).toBe('$25.00');
      expect(formatMinorUnits(2500, 'EUR')).toContain('25.00');
    });
  });

  describe('validateCardholderName & validatePaymentForm', () => {
    it('validates cardholder name', () => {
      expect(validateCardholderName('Abhishek Kumar')).toBeUndefined();
      expect(validateCardholderName('A')).toMatch(/at least 2/i);
      expect(validateCardholderName('12345')).toMatch(/valid name/i);
      expect(validateCardholderName('   ')).toMatch(/required/i);
    });

    it.each(['José', 'अभिषेक', 'O’Brien', "O'Brien", 'Anne-Marie'])(
      'accepts the name %s',
      (name) => {
        expect(validateCardholderName(name)).toBeUndefined();
      },
    );

    it('validates complete payment form cleanly', () => {
      const refDate = new Date(2026, 11, 18);
      const valid = validatePaymentForm(
        {
          cardholderName: 'Abhishek Kumar',
          cardNumber: '4242 4242 4242 4242',
          expiry: '08/29',
          cvv: '123',
          amount: '499.00',
          currency: 'INR',
        },
        refDate,
      );
      expect(valid).toEqual({});
    });
  });
});
