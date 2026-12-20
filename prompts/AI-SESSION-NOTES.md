# AI Session Notes

- **Project**: DScribe (Unriddle) React.js Payment Gateway UI
- **What this is**: A summary of the AI sessions, not a full transcript.
- **Labels**: `BR-n` and `SLICE-n` come from the original planning notes, which have since been removed.
- **Note**: Credentials, personal tokens, and machine-specific paths have been omitted/redacted.

---

## First version (Antigravity)

### Phase 1 — Requirements & Architecture Decomposition
- Reviewed assignment requirements (`BR-1` through `BR-7`) and architecture plan (`docs/02-ARCHITECTURE-AND-LLD.md`).
- Selected Vite + React 19 + TypeScript (`strict: true`, `noImplicitAny: true`, `noUncheckedIndexedAccess: true`, zero `any`) + Tailwind CSS v4 + Zustand + Vitest + React Testing Library + Playwright + `@axe-core/playwright`.

### Phase 2 — SLICE-1: Types & Card Validation (`BR-1`, `BR-2`)
- **Red**: Created `src/types/payment.ts` and failing `tests/cardValidation.test.ts` covering Visa/Mastercard/Amex BIN detection, 4-4-4-4 vs 4-6-5 formatting, masking, Luhn checksum, expiry `<01`/`>12` & `<= current month`, 3/4-digit CVV, and exact integer minor-unit amount parsing.
- **Green**: Implemented `src/utils/cardValidation.ts` — all 18 tests passed with zero `tsc --noEmit` errors.

### Phase 3 — SLICE-2: Mock Gateway, Zustand Store, Storage & 6s AbortController Flow (`BR-4`, `BR-5`)
- **Red**: Created failing `tests/paymentFlow.test.ts` with `vi.useFakeTimers()` verifying:
  - `localStorage` upsert by `transactionId` (zero duplicate rows).
  - `mockGateway.ts` 60% Success / 25% Fail / 15% 8000ms slow delay respecting `AbortSignal`.
  - `usePaymentFlow` aborting an 8s slow gateway cleanly at `6000ms` into `Timeout` state.
  - Idempotent `crypto.randomUUID()` reuse across up to 3 attempts and disabling retry after Attempt 3.
- **Green**: Implemented `src/utils/storage.ts`, `src/services/mockGateway.ts`, `src/store/usePaymentStore.ts`, and `src/hooks/usePaymentFlow.ts`. Fixed a synchronous multi-field update stale-closure bug in `usePaymentFlow` by switching to functional `setValues` updates and deriving `visibleErrors` from `validationErrors` + `touched` — all 25 tests passed.

### Phase 4 — SLICE-3: UI Components, Live Preview & Accessibility (`BR-3`, `BR-6`)
- **Red**: Created failing `tests/PaymentUI.test.tsx` verifying visible `<label>` wiring, `aria-describedby`, `aria-invalid`, live `CardPreview` updates, programmatic focus transition to result heading on `Processing -> Success`, retry cap of 3, and accessible Transaction History detail modal.
- **Green**: Implemented `CardPreview.tsx`, `CardInput.tsx`, `StatusScreen.tsx`, `TransactionHistory.tsx`, `App.tsx`, `main.tsx`, and `index.css` — all 28 unit/integration tests passed and production `vite build` succeeded.

### Phase 5 — SLICE-4: Playwright Responsive (`375px` / `1280px`) & `@axe-core/playwright` Audit
- Added `playwright.config.ts` and `e2e/payment.spec.ts` running against `vite preview`.
- Axe caught two real WCAG issues during the initial run:
  1. `label-content-name-mismatch` (WCAG 2.5.3) on the `CardPreview` Reveal/Mask button and `TransactionHistory` row button where `aria-label` omitted visible text inside the button. Fixed by aligning `aria-label` with visible text (`Reveal card digits` / `Mask card digits`) and using `<span className="sr-only">` inside the history button.
  2. Transient `color-contrast` (WCAG 1.4.3) on the submit button caused by CSS `transition` blending disabled/enabled colors mid-frame. Fixed by removing the color transition on the submit button.
- Re-ran Playwright + axe across both `375px` mobile and `1280px` desktop: 0 violations, 0 horizontal overflow, full end-to-end payment + reload persistence verified.

---

## Second round (Claude Code, Claude Opus 5.5)

The work started from a written list of sections, done in order with one commit each. Reviews of the finished app then led to more fixes, listed at the end. Typecheck and tests ran before every commit that changed code. Some rules from the first version changed here, such as accepting cards in their expiry month.

- **Double payments**: The form is hidden after a result, and submit works only while Idle.
- **Network errors and timeouts**: A connection problem has its own heading and message. Only our own 6-second timer counts as a timeout. Retry is refused after Success.
- **Transaction history**: Rows show the full transaction ID. Payments interrupted by a refresh become Timeout. Clearing asks for confirmation.
- **Validation**: Changed the rules for expiry, names, card networks and amounts. Errors appear after the first blur, and the cursor stays in place while editing.
- **Focus and mobile**: Focus moves to the Processing and result headings, then to Amount for a new payment. The details dialog traps focus and scrolls on short screens.
- **Cleanup, wording and docs**: Renamed types, removed repeated code, simplified the text on the page and rewrote the README.

Fixes after the reviews:

- **Final attempt**: After 3 attempts the screen shows one final message and no retry advice. A timeout also warns that the outcome is unknown.
- **Large amounts**: They now get their own error.
- **Two open tabs**: Each tab used to overwrite the other's history. Saves now merge, and open tabs update each other.
- **Expiry**: Pasted or autofilled dates such as `08/2029` and `8/29` are read correctly.
- **History reasons**: They state what happened and no longer include retry advice.
- **Tests**: Breaking the code on purpose showed gaps. New tests cover the gateway odds, the CVV error link, the form's card badge and the history timestamp.
