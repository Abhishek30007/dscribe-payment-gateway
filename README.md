# DScribe Pay — Resilient React.js Payment Gateway UI

A production-grade, accessible React + TypeScript payment checkout and transaction gateway UI built for the **DScribe (Unriddle) React.js Intern Assignment**.

## Key Features & Business Rules (`BR-1` – `BR-7`)

- **Real-Time Validation & Exact Minor-Unit Math (`BR-1`)**: Live `onChange` / `onBlur` validation across Cardholder Name, Card Number, Expiry (`MM/YY`), CVV, and Amount + Currency (`INR`, `USD`, `EUR`). Payment amounts are parsed directly into exact integer minor units (`paise` / `cents`) without binary floating-point rounding drift. Submit remains disabled until all fields are valid and while `Processing`.
- **Card Formatting, BIN Detection & CVV/Expiry Rules (`BR-2`)**:
  - Auto-formats Visa/Mastercard (`4-4-4-4`) and Amex (`4-6-5`).
  - Runs Luhn modulus-10 checksum validation.
  - Detects **Visa** (`4*`), **Mastercard** (`51–55`, `2221–2720`), and **Amex** (`34`, `37`).
  - Rejects invalid expiry months (`<01` / `>12`) and dates `<= current month`.
  - Requires 4-digit CVV for Amex and 3-digit CVV otherwise.
- **Interactive Live Card Preview (`BR-3`)**: Updates live with masked card digits (plus an accessible **Reveal / Mask** toggle), cardholder name, `MM/YY`, amount badge, and network theme/badge.
- **Payment Lifecycle & 6s `AbortController` Timeout (`BR-4`)**:
  - `src/services/mockGateway.ts` simulates ~60% Success (`~2s`), ~25% Failed with issuer decline reason (`~2s`), and ~15% Slow delay (`8000ms`) respecting `AbortSignal`.
  - `usePaymentFlow` enforces a strict **`6000ms` timeout** via `AbortController`, translating `AbortError` into a friendly `Timeout` state with zero raw error stacks exposed.
- **Idempotent Retries & Persistent History (`BR-5`)**:
  - Generates `transactionId = crypto.randomUUID()` once before Attempt 1 and reuses the exact same ID across retries (`Attempt 1 of 3` through `Attempt 3 of 3`).
  - Disables retry after Attempt 3 fails or times out.
  - Upserts transactions by `transactionId` in `localStorage` (zero duplicate rows across retries) with a clickable Transaction Detail modal.
- **Accessibility & Responsive Design (`BR-6`)**:
  - Visible `<label>` on every field, `aria-describedby` + `aria-invalid` error wiring, `aria-live` status announcements, and programmatic focus transition to the outcome heading after `Processing -> Success / Failed / Timeout`.
  - Verified at `375px` mobile and `1280px` desktop with zero horizontal overflow and zero `@axe-core/playwright` violations.

## Folder Structure

```text
src/
├── types/payment.ts              # Strict TypeScript interfaces (zero `any`)
├── utils/
│   ├── cardValidation.ts         # BIN detection, spacing, Luhn, expiry, CVV, minor-unit math
│   └── storage.ts                # Safe JSON localStorage read/write/upsert
├── services/
│   └── mockGateway.ts            # 60% Success / 25% Fail / 15% 8s delay + AbortSignal
├── store/
│   └── usePaymentStore.ts        # Zustand lifecycle & history store
├── hooks/
│   └── usePaymentFlow.ts         # Form state, live validation, 6s AbortController, retries
├── components/
│   ├── CardPreview.tsx           # Interactive live card visual preview
│   ├── CardInput.tsx             # Accessible form controls
│   ├── StatusScreen.tsx          # Lifecycle status alerts, focus management & retry UI
│   └── TransactionHistory.tsx    # Persistent localStorage list & detail modal
└── App.tsx                       # Root checkout layout
```

## Why Zustand?

Zustand was chosen over Redux Toolkit for global payment lifecycle and transaction history state because:
1. **Minimal boilerplate with strict TypeScript**: Typed selectors (`usePaymentStore((s) => s.status)`) prevent unnecessary re-renders when unrelated form inputs change.
2. **Clean separation of concerns**: Form text/touched state stays local inside `usePaymentFlow`, while durable lifecycle state (`Idle | Processing | Success | Failed | Timeout`, `activeTransactionId`, `attemptCount`, and `localStorage`-backed `transactions`) lives cleanly in Zustand.
3. **Predictable testability**: Unit and component tests can reset store state synchronously between test cases without wrapping renders in custom Context providers.

## Setup & Verification Commands

```bash
# Install dependencies
npm install

# Run local dev server
npm run dev

# Typecheck (strict TypeScript, zero `any`)
npm run typecheck

# Run Vitest + React Testing Library suite
npm test

# Production build
npm run build

# Run Playwright responsive (375px & 1280px) + axe accessibility audit
npm run test:e2e
```

## Assumptions

- **Expiry Current-Month Boundary**: Expiry validation rejects dates `<= current month` (e.g., if today is December 2026, `12/26` is rejected and `01/27` is accepted).
- **Card Length Bounds**: Visa supports 13 or 16 digits, Mastercard supports 16 digits, Amex supports 15 digits (`4-6-5` spacing), and unknown BINs require 13–16 digits + Luhn validity.
- **Browser Crypto**: Uses native `crypto.randomUUID()` available in modern browsers and Node 23+.

## My AI Usage

- **Tools Used**: Antigravity coding assistant for scaffolding, strict Red -> Green -> Refactor test-driven implementation, accessibility verification, and documentation.
- **Workflow**:
  1. Decomposed requirements into numbered business rules (`BR-1`–`BR-7`) and four vertical slices (`SLICE-1`–`SLICE-4`).
  2. Authored failing Vitest / React Testing Library tests before writing each implementation slice, verifying Red -> Green -> Refactor commits with `Co-authored-by` trailers.
  3. Audited live production builds in headless Chromium via Playwright and `@axe-core/playwright` at both `375px` and `1280px`, fixing WCAG 2.5.3 (`label-content-name-mismatch`) and transient button color-contrast findings caught by axe.
- **Reflection**: Enforcing fake-timer unit tests alongside real browser `@axe-core/playwright` runs caught two subtle issues early: a stale closure during synchronous multi-field updates in `usePaymentFlow` and a 150ms CSS color transition dip on the submit button. Full prompt/session notes are archived in `prompts/SESSION-TRANSCRIPT.md`.
