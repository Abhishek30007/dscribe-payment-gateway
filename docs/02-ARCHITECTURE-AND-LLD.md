# Architecture

## Modules

```text
src/
├── App.tsx                          Page layout. Shows the form only while Idle or Processing
├── components/
│   ├── CardPreview.tsx              Live card preview with a reveal/mask button
│   ├── CardInput.tsx                Payment form. Keeps the cursor in place while formatting
│   ├── StatusScreen.tsx             Processing and result panels. Moves focus to their headings
│   └── TransactionHistory.tsx       History list and details dialog
├── hooks/usePaymentFlow.ts          Form state, validation, submit, 6-second timeout, retry
├── services/mockGateway.ts          Simulated gateway: 60% success, 25% declined, 15% slow (8s)
├── store/usePaymentStore.ts         Zustand store: payment status, attempts and history
├── types/payment.ts                 PaymentStatus, CardType, Transaction and other shared types
└── utils/
    ├── cardValidation.ts            Card type detection, formatting and field validation
    ├── formatTimestamp.ts           Date display for history
    ├── removeRetryAdvice.ts         Hides old retry advice in history details
    └── storage.ts                   Reads, merges and writes history in localStorage
```

## Payment status

| From | To | When |
| --- | --- | --- |
| Idle | Processing | A valid form is submitted |
| Processing | Success | The gateway approves the payment |
| Processing | Failed | The gateway declines the payment, or the call is rejected |
| Processing | Timeout | Our 6-second timer fires |
| Failed or Timeout | Processing | The user retries and fewer than 3 attempts were made |
| Success, Failed or Timeout | Idle | The user starts a new payment |

A decline and a connection problem both have the status Failed. The store's `failureKind` (`declined` or `network`) tells them apart, so each gets its own heading.

## How one payment runs

1. `handleSubmit` runs only while Idle. It validates the form, creates the transaction ID and builds the payload.
2. The store saves a Processing row and keeps the payload for retries.
3. `executeAttempt` calls the gateway with an `AbortSignal` and starts the 6-second timer.
4. The result updates the store and the same history row. Results from an attempt cancelled by a reset or unmount are ignored.
5. `handleRetry` sends the saved payload again, so the transaction ID does not change.

## Saved history

- Rows are stored in localStorage by transaction ID, so a retry updates its row and does not add one.
- Every save starts from the list in localStorage, so payments from other tabs are kept. The `storage` event updates the other open tabs.
- Saved failure reasons state only what happened. Retry advice appears on the result screen.
- Only the last 4 card digits are saved. The full number and the CVV are never stored.
- When the page loads, a row still marked Processing becomes Timeout, because its request was lost in the refresh.
- If the browser blocks storage, the page still works but history is not kept.
