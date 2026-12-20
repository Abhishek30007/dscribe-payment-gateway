import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { PAYMENT_TIMEOUT_MS, type PaymentGatewayFn } from '../src/hooks/usePaymentFlow';
import { processMockPayment } from '../src/services/mockGateway';
import { usePaymentStore } from '../src/store/usePaymentStore';
import type {
  GatewayResponse,
  PaymentPayload,
  Transaction,
} from '../src/types/payment';
import { STORAGE_KEY } from '../src/utils/storage';

describe('Payment UI, Live Preview, A11y, Focus Management & History Modal', () => {
  beforeEach(() => {
    localStorage.clear();
    usePaymentStore.getState().clearHistory();
    usePaymentStore.getState().resetFlow();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('wires every input with visible <label>, aria-describedby, aria-invalid, and updates CardPreview live', async () => {
    const user = userEvent.setup();
    render(<App />);

    const nameInput = screen.getByLabelText(/cardholder name/i);
    const numberInput = screen.getByLabelText(/card number/i);
    const expiryInput = screen.getByLabelText(/expiry/i);
    const cvvInput = screen.getByLabelText(/cvv/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const currencySelect = screen.getByLabelText(/currency/i);

    expect(nameInput).toBeInTheDocument();
    expect(numberInput).toBeInTheDocument();
    expect(expiryInput).toBeInTheDocument();
    expect(cvvInput).toBeInTheDocument();
    expect(amountInput).toBeInTheDocument();
    expect(currencySelect).toBeInTheDocument();

    const submitButton = screen.getByRole('button', { name: /pay/i });
    expect(submitButton).toBeDisabled();

    // Trigger invalid card number error and check aria-invalid + aria-describedby
    await user.type(numberInput, '4242424242424243');
    expect(numberInput).toHaveAttribute('aria-invalid', 'false');
    await user.tab();
    expect(numberInput).toHaveAttribute('aria-invalid', 'true');
    const describedById = numberInput.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();
    if (describedById) {
      const errorText = document.getElementById(describedById.split(' ')[0] ?? '');
      expect(errorText?.textContent).toMatch(/invalid card number/i);
    }

    // Fix card number and complete form -> live preview updates
    await user.clear(numberInput);
    await user.type(nameInput, 'Abhishek Kumar');
    await user.type(numberInput, '4242424242424242');
    await user.type(expiryInput, '0829');
    await user.type(cvvInput, '123');
    await user.type(amountInput, '1499.50');

    expect(numberInput).toHaveValue('4242 4242 4242 4242');
    expect(expiryInput).toHaveValue('08/29');
    expect(submitButton).toBeEnabled();

    const preview = screen.getByTestId('card-preview');
    expect(preview).toHaveTextContent('Abhishek Kumar');
    expect(preview).toHaveTextContent('08/29');
    expect(preview).toHaveTextContent('4242');
    expect(preview).toHaveTextContent(/visa/i);
  });

  it('shows an error after the first blur, then updates it live', async () => {
    const user = userEvent.setup();
    render(<App />);
    const amountInput = screen.getByLabelText(/amount/i);

    await user.type(amountInput, '0');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.tab();
    expect(screen.getByRole('alert')).toHaveTextContent(/greater than 0/i);

    await user.type(amountInput, '.555');
    expect(screen.getByRole('alert')).toHaveTextContent(/2 decimal/i);

    await user.type(amountInput, '{Backspace}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('links an invalid CVV to its visible error', async () => {
    const user = userEvent.setup();
    render(<App />);
    const cvvInput = screen.getByLabelText(/cvv/i);

    await user.type(cvvInput, '12');
    await user.tab();

    expect(cvvInput).toHaveAttribute('aria-invalid', 'true');
    const errorId = cvvInput.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(errorId)).toHaveTextContent('CVV must be 3 digits.');
  });

  it.each([
    ['4242', 'Visa'],
    ['5555', 'Mastercard'],
    ['3782', 'Amex'],
  ])('shows the badge for %s as %s in the form', async (digits, badge) => {
    const user = userEvent.setup();
    render(<App />);
    const form = within(screen.getByRole('form'));
    expect(form.queryByText(badge)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/card number/i), digits);
    expect(form.getByText(badge)).toBeVisible();
  });

  it('keeps the cursor in place when editing the middle of the card number or expiry', async () => {
    const user = userEvent.setup();
    render(<App />);
    const numberInput = screen.getByLabelText<HTMLInputElement>(/card number/i);
    const expiryInput = screen.getByLabelText<HTMLInputElement>(/expiry/i);

    await user.type(numberInput, '4242424242424242');
    await user.type(numberInput, '{Backspace}', {
      initialSelectionStart: 7,
      initialSelectionEnd: 7,
    });
    expect(numberInput).toHaveValue('4242 4424 2424 242');
    expect(numberInput.selectionStart).toBe(6);

    await user.keyboard('2');
    expect(numberInput).toHaveValue('4242 4242 4242 4242');
    expect(numberInput.selectionStart).toBe(7);

    await user.type(expiryInput, '0829');
    await user.type(expiryInput, '{Backspace}', {
      initialSelectionStart: 2,
      initialSelectionEnd: 2,
    });
    expect(expiryInput).toHaveValue('02/9');
    expect(expiryInput.selectionStart).toBe(1);
  });

  it.each(['08/2029', '082029', '8/29'])('formats a pasted expiry of %s as 08/29', async (pasted) => {
    const user = userEvent.setup();
    render(<App />);
    const expiryInput = screen.getByLabelText<HTMLInputElement>(/expiry/i);

    await user.click(expiryInput);
    await user.paste(pasted);
    expect(expiryInput).toHaveValue('08/29');
    expect(expiryInput.selectionStart).toBe(5);
  });

  it('lets the user type a single-digit month and correct a month digit', async () => {
    const user = userEvent.setup();
    render(<App />);
    const expiryInput = screen.getByLabelText(/expiry/i);

    await user.type(expiryInput, '8/29');
    expect(expiryInput).toHaveValue('08/29');

    await user.clear(expiryInput);
    await user.type(expiryInput, '1229');
    await user.type(expiryInput, '{Backspace}1', {
      initialSelectionStart: 2,
      initialSelectionEnd: 2,
    });
    expect(expiryInput).toHaveValue('11/29');
  });

  it('transitions programmatic focus to result heading after Processing -> Success and opens transaction modal', async () => {
    const user = userEvent.setup();
    const successGateway = async (
      payload: PaymentPayload,
    ): Promise<GatewayResponse> => {
      return {
        ok: true,
        gatewayReference: `DSB-${payload.cardLast4}`,
        settledAt: '2026-12-18T12:00:00.000Z',
      };
    };

    render(<App gateway={successGateway} />);

    await user.type(screen.getByLabelText(/cardholder name/i), 'Abhishek Kumar');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.type(screen.getByLabelText(/expiry/i), '0829');
    await user.type(screen.getByLabelText(/cvv/i), '123');
    await user.type(screen.getByLabelText(/amount/i), '500');

    await user.click(screen.getByRole('button', { name: /pay/i }));

    const resultHeading = await screen.findByRole('heading', {
      name: /payment successful/i,
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(resultHeading);
    });

    // Click transaction in history to open detail modal
    const historyTrigger = screen.getByRole('button', {
      name: /view transaction/i,
    });
    await user.click(historyTrigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent('DSB-4242');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('supports retry up to 3 attempts on failure and disables retry after Attempt 3', async () => {
    const user = userEvent.setup();
    const failGateway = async (): Promise<GatewayResponse> => ({
      ok: false,
      errorCode: 'DO_NOT_HONOR',
      reason: 'Issuing bank declined authorization.',
    });

    render(<App gateway={failGateway} />);

    await user.type(screen.getByLabelText(/cardholder name/i), 'Abhishek Kumar');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.type(screen.getByLabelText(/expiry/i), '0829');
    await user.type(screen.getByLabelText(/cvv/i), '123');
    await user.type(screen.getByLabelText(/amount/i), '750');

    await user.click(screen.getByRole('button', { name: /pay/i }));

    expect(
      await screen.findByRole('heading', { name: /payment failed/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/attempt 1 of 3/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry payment/i }));
    expect(await screen.findByText(/attempt 2 of 3/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry payment/i }));
    expect(await screen.findByText(/attempt 3 of 3/i)).toBeInTheDocument();

    expect(
      screen.queryByRole('button', { name: /retry payment/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/couldn't complete this payment after 3 attempts/i),
    ).toBeInTheDocument();
  });

  it.each<{ outcome: string; heading: RegExp; response: GatewayResponse }>([
    {
      outcome: 'Success',
      heading: /payment successful/i,
      response: {
        ok: true,
        gatewayReference: 'DSB-4242',
        settledAt: '2026-12-18T12:00:00.000Z',
      },
    },
    {
      outcome: 'Failed',
      heading: /payment failed/i,
      response: {
        ok: false,
        errorCode: 'DO_NOT_HONOR',
        reason: 'Issuing bank declined authorization.',
      },
    },
  ])(
    'replaces the form with the result screen after $outcome, leaving one history row',
    async ({ heading, response }) => {
      const user = userEvent.setup();
      render(<App gateway={async () => response} />);

      await user.type(screen.getByLabelText(/cardholder name/i), 'Abhishek Kumar');
      await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
      await user.type(screen.getByLabelText(/expiry/i), '0829');
      await user.type(screen.getByLabelText(/cvv/i), '123');
      await user.type(screen.getByLabelText(/amount/i), '500');
      await user.click(screen.getByRole('button', { name: /^pay/i }));

      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^pay/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /view transaction/i })).toHaveLength(1);
    },
  );

  it('shows the network message, never the raw error, when the gateway call is rejected', async () => {
    const user = userEvent.setup();
    const rejectingGateway = async (): Promise<GatewayResponse> => {
      throw new TypeError('ECONNREFUSED 10.0.0.1:443');
    };
    render(<App gateway={rejectingGateway} />);

    await user.type(screen.getByLabelText(/cardholder name/i), 'Abhishek Kumar');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.type(screen.getByLabelText(/expiry/i), '0829');
    await user.type(screen.getByLabelText(/cvv/i), '123');
    await user.type(screen.getByLabelText(/amount/i), '500');
    await user.click(screen.getByRole('button', { name: /^pay/i }));

    expect(
      await screen.findByRole('heading', { name: 'Connection problem' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /could not reach the payment service/i,
    );
    expect(screen.getByRole('button', { name: /retry payment/i })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/ECONNREFUSED/);
    expect(usePaymentStore.getState().transactions[0]).toMatchObject({
      status: 'Failed',
      lastErrorReason: expect.stringMatching(/could not reach the payment service/i),
    });
  });

  it('focuses the Processing heading on submit and retry, and the result heading after each outcome', async () => {
    const user = userEvent.setup();
    let respond: (response: GatewayResponse) => void = () => undefined;
    const gateway = () =>
      new Promise<GatewayResponse>((resolve) => {
        respond = resolve;
      });
    render(<App gateway={gateway} />);

    await user.type(screen.getByLabelText(/cardholder name/i), 'Abhishek Kumar');
    await user.type(screen.getByLabelText(/card number/i), '4242424242424242');
    await user.type(screen.getByLabelText(/expiry/i), '0829');
    await user.type(screen.getByLabelText(/cvv/i), '123');
    await user.type(screen.getByLabelText(/amount/i), '500');

    await user.click(screen.getByRole('button', { name: /^pay/i }));
    expect(screen.getByRole('heading', { name: /processing payment/i })).toHaveFocus();

    await act(async () =>
      respond({ ok: false, errorCode: 'DO_NOT_HONOR', reason: 'Declined.' }),
    );
    expect(screen.getByRole('heading', { name: /payment failed/i })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: /retry payment/i }));
    expect(screen.getByRole('heading', { name: /processing payment/i })).toHaveFocus();

    await act(async () =>
      respond({
        ok: true,
        gatewayReference: 'DSB-4242',
        settledAt: '2026-12-18T12:00:00.000Z',
      }),
    );
    expect(screen.getByRole('heading', { name: /payment successful/i })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: /start new payment/i }));
    expect(screen.getByLabelText(/amount/i)).toHaveFocus();
  });

  describe('final attempt and timeout messages', () => {
    const slowGateway: PaymentGatewayFn = (payload, signal) =>
      processMockPayment(payload, signal, () => 0.95);

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function clickAndSettle(buttonName: RegExp): Promise<void> {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: buttonName }));
        await vi.advanceTimersByTimeAsync(PAYMENT_TIMEOUT_MS);
      });
    }

    async function submitPayment(gateway: PaymentGatewayFn): Promise<void> {
      render(<App gateway={gateway} />);
      const fields: [RegExp, string][] = [
        [/cardholder name/i, 'Abhishek Kumar'],
        [/card number/i, '4242424242424242'],
        [/expiry/i, '0829'],
        [/cvv/i, '123'],
        [/amount/i, '500'],
      ];
      for (const [label, value] of fields) {
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
      }
      await clickAndSettle(/^pay/i);
    }

    async function useAllAttempts(gateway: PaymentGatewayFn): Promise<HTMLElement> {
      await submitPayment(gateway);
      await clickAndSettle(/retry payment/i);
      await clickAndSettle(/retry payment/i);

      const result = screen.getByRole('alert');
      expect(result).toHaveTextContent('Attempt 3 of 3');
      expect(result).toHaveTextContent(
        "We couldn't complete this payment after 3 attempts. No further retries are allowed for this transaction. Please start a new payment.",
      );
      expect(result).not.toHaveTextContent(/retry|try again/i);
      expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
      expect(usePaymentStore.getState().transactions).toHaveLength(1);
      return result;
    }

    it('shows the final message after the third timeout, and saves a factual reason in history', async () => {
      const result = await useAllAttempts(slowGateway);

      expect(result).toHaveTextContent('Payment Timed Out');
      expect(usePaymentStore.getState().transactions[0]?.lastErrorReason).toBe(
        'Payment timed out after 6 seconds before receiving a confirmation.',
      );
    });

    it('shows a final message after the third network error', async () => {
      const result = await useAllAttempts(async () => {
        throw new TypeError('Failed to fetch');
      });

      expect(result).toHaveTextContent('Connection problem');
    });

    it('keeps the decline reason after the third decline', async () => {
      const result = await useAllAttempts(async () => ({
        ok: false,
        errorCode: 'INSUFFICIENT_FUNDS',
        reason: 'Card declined by issuer due to insufficient funds.',
      }));

      expect(result).toHaveTextContent(/insufficient funds.*We couldn't complete/i);
      expect(result).not.toHaveTextContent(/outcome is unknown/i);
    });

    it('gives retry advice on the result screen but not in the history details', async () => {
      await submitPayment(slowGateway);
      expect(screen.getByRole('alert')).toHaveTextContent(
        /You can retry safely with the same transaction ID/,
      );

      fireEvent.click(screen.getByRole('button', { name: /view transaction/i }));
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveTextContent(
        'Payment timed out after 6 seconds before receiving a confirmation.',
      );
      expect(dialog).not.toHaveTextContent(/retry safely|try again/i);
    });

    it('warns above Start New Payment that the outcome is unknown after a timeout', async () => {
      await submitPayment(slowGateway);

      expect(screen.getByRole('alert')).toHaveTextContent(
        /The previous payment's outcome is unknown\. Check your history before paying again\..*Start New Payment/,
      );
      expect(screen.getByRole('button', { name: /retry payment/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /start new payment/i })).toBeEnabled();
    });
  });

  describe('transaction history', () => {
    const transaction: Transaction = {
      id: '11111111-2222-4333-8444-555555555555',
      amountMinorUnits: 50000,
      currency: 'INR',
      status: 'Failed',
      attempts: 1,
      timestamp: '2026-12-18T10:00:00.000Z',
      lastErrorReason: 'Declined.',
      cardLast4: '4242',
      cardNetwork: 'visa',
      cardholderName: 'Abhishek Kumar',
    };

    beforeEach(() => {
      usePaymentStore.setState({ transactions: [transaction] });
    });

    it('shows the full transaction ID in each row', () => {
      render(<App />);
      expect(screen.getByText(transaction.id)).toBeVisible();
    });

    it('shows the date and time in each row', () => {
      render(<App />);
      expect(
        screen.getByRole('button', { name: /view transaction/i }),
      ).toHaveTextContent(/18 Dec 2026, \d{1,2}:\d{2}/);
    });

    it('traps focus and locks scroll in the details dialog, and restores both on Escape', async () => {
      const user = userEvent.setup();
      render(<App />);
      const row = screen.getByRole('button', { name: /view transaction/i });

      await user.click(row);
      const closeButton = screen.getByRole('button', {
        name: /close transaction details/i,
      });
      expect(closeButton).toHaveFocus();
      expect(document.body.style.overflow).toBe('hidden');

      await user.tab();
      expect(closeButton).toHaveFocus();
      await user.tab({ shift: true });
      expect(closeButton).toHaveFocus();
      act(() => screen.getByLabelText(/amount/i).focus());
      expect(closeButton).toHaveFocus();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(row).toHaveFocus();
      expect(document.body.style.overflow).toBe('');
    });

    it.each([
      [
        'Your payment timed out before we got a response. You can retry safely with the same transaction ID.',
        'Your payment timed out before we got a response.',
      ],
      [
        'We could not reach the payment service. Check your internet connection and try again.',
        'We could not reach the payment service.',
      ],
    ])('hides retry advice saved by an earlier version: %s', (saved, shown) => {
      usePaymentStore.setState({
        transactions: [{ ...transaction, lastErrorReason: saved }],
      });
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /view transaction/i }));

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveTextContent(shown);
      expect(dialog).not.toHaveTextContent(/retry safely|try again/i);
    });

    it('shows a payment saved by another tab without a reload', () => {
      render(<App />);
      const otherTabTransaction: Transaction = { ...transaction, id: 'tx-other-tab' };
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify([otherTabTransaction, transaction]),
      );
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
      });

      expect(screen.getByText('tx-other-tab')).toBeInTheDocument();
      expect(screen.getByText(transaction.id)).toBeInTheDocument();
    });

    it('clears history only after confirmation', async () => {
      const user = userEvent.setup();
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      render(<App />);

      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.getByText(transaction.id)).toBeInTheDocument();

      confirm.mockReturnValue(true);
      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.queryByText(transaction.id)).not.toBeInTheDocument();
    });

    it('disables Clear while a payment is processing', () => {
      usePaymentStore.setState({ status: 'Processing' });
      render(<App />);
      expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
    });
  });
});
