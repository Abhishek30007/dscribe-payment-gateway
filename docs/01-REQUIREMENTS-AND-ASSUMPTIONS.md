# DScribe (Unriddle) React.js Intern Assignment — Requirements & Assumptions

- **Role**: React.js Developer Intern (`DScribe`, Unriddle Technologies Private Limited)
- **Hard Deadline**: **Sunday, 20 December 2026 at 11:59 PM IST**
- **Submission Portal**: `https://zfrmz.in/iNEQM5CwE5H6QRtY3fNV`
- **Deliverables**: Public GitHub repository (meaningful commits per section + `README.md`) + **Mandatory** live deployed URL (Vercel / Netlify).

---

## 1. Numbered Business Rules (`BR-*`)

- **BR-1 (Real-Time Field Validation & Submit Guard)**: Collect Cardholder Name, Card Number, Expiry (`MM/YY`), CVV, and Amount + Currency (`INR`, `USD`, optional `EUR`). Validate each field live (`onChange` / `onBlur`, never waiting for submit) using exact minor-unit/Decimal integer validation for amount (`> 0`). Keep Submit disabled until all fields are valid, and prevent double-submission during `Processing`.
- **BR-2 (Card Formatting, BIN Detection & CVV/Expiry Rules)**:
  - Auto-format Card Number with spaces every 4 digits (plus Amex `4-6-5` or clean 4-digit spacing consistent with examples like `4242 4242 4242 4242`), run Luhn validation, and detect card network badge (**Visa** `4*`, **Mastercard** `51-55` / `2221-2720`, **Amex** `34`/`37`).
  - Expiry `MM/YY` rejects invalid months (`<01` / `>12`) and past dates (`<= current month` edge handling).
  - CVV requires `4` digits when Amex, `3` digits otherwise.
- **BR-3 (Live Card Preview)**: Interactive card-like visual preview updating live with masked/formatted card number, cardholder name, expiry `MM/YY`, and detected network badge.
- **BR-4 (Payment Lifecycle & 6s AbortController Timeout)**:
  - Global store (Zustand or Redux Toolkit, strictly typed TypeScript with zero `any`) tracks `Idle`, `Processing` (~2s on resolved responses), `Success`, `Failed`, and `Timeout`.
  - `services/mockGateway.ts` accepts `(payload: PaymentPayload, signal: AbortSignal)` and randomly resolves `Success` (~60%), `Failed` with reason string (~25%), or simulates a slow timeout (~15% after `8000ms`), respecting `signal.addEventListener('abort', ...)`.
  - Frontend wraps call with `AbortController` timing out cleanly at **`6000ms`**, mapping `AbortError` into user-friendly `Timeout` UI state (never raw error stacks).
- **BR-5 (Idempotent Retries & Persistent Transaction History)**:
  - Generate `transactionId = crypto.randomUUID()` once before Attempt 1 and reuse the exact same ID across retries for that payment.
  - Limit retries to max **`3` attempts** (`Attempt 1 of 3` .. `Attempt 3 of 3`); disable retry after Attempt 3 fails/times out with clear final failure UI.
  - Upsert (never duplicate) each transaction by `transactionId` in `localStorage`-persisted history (`id`, `amount`, `currency`, `status`, `attempts`, `timestamp`, `lastErrorReason`) with clickable transaction detail view.
- **BR-6 (Accessibility, Focus Management & Responsive Layout)**:
  - Every input has a visible `<label>` and error message wired via `aria-describedby` + `aria-invalid`.
  - Programmatic focus moves cleanly to the result heading / alert region after state transitions (`Processing -> Success/Failed/Timeout`).
  - Verified layout at `375px` mobile & `1280px` desktop with zero horizontal overflow or WCAG A/AA violations.
- **BR-7 (Clean Code & Git Hygiene)**: Folder structure `src/components/`, `src/hooks/`, `src/store/`, `src/utils/`, `src/types/`, `src/services/`; zero business logic inside JSX; zero `any`; atomic section commits + comprehensive tests + `README.md`.

---

## 2. Explicit Assumptions

- **State Management**: Choose **Zustand** (lightweight, minimal boilerplate, clean selector subscriptions and middleware persistence for transaction history, easy to justify cleanly in `README.md`) while keeping ephemeral controlled input text/touched state in custom hook / component `useState` as explicitly permitted by the brief.
- **Testing & Quality**: Vitest + React Testing Library for card formatting, Luhn/expiry/CVV rules, `6s` AbortController cancellation, idempotent `crypto.randomUUID()` retry cap (3 max), and `localStorage` persistence; Playwright + `@axe-core/playwright` at `375px` and `1280px` for live accessibility & focus-transition verification.
