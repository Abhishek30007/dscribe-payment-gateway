# DScribe React.js Payment Gateway UI — Architecture & Small-AI Vertical Slices

## 1. Module Architecture (`src/`)

```text
src/
├── types/payment.ts            # Strict TS interfaces (PaymentPayload, Transaction, PaymentStatus, CardType)
├── utils/
│   ├── cardValidation.ts       # Network detection, auto-formatting, Luhn, expiry, CVV, amount validators
│   └── storage.ts              # Safe JSON localStorage read/write for transaction history
├── services/mockGateway.ts     # Pure gateway simulation (60% Success / 25% Fail / 15% 8s delay + AbortSignal)
├── store/usePaymentStore.ts    # Zustand lifecycle store (Idle/Processing/Success/Failed/Timeout, retries, history)
├── hooks/usePaymentFlow.ts     # Form state, real-time touched validation, 6s AbortController orchestration
└── components/
    ├── CardPreview.tsx         # Live credit-card visual layout
    ├── CardInput.tsx           # Accessible form controls (visible labels + aria-describedby)
    ├── StatusScreen.tsx        # Distinct Result / Processing UI + focus management + Retry (max 3)
    └── TransactionHistory.tsx  # Persistent localStorage list + clickable transaction detail drawer/modal
```

---

## 2. Small-AI Vertical Slices (Autonomous Build Plan)

| Slice | Scope & Commit Boundary | Verification Criteria | Owner |
|---|---|---|---|
| **SLICE-1** | Scaffold React + Vite + Tailwind + TypeScript (strict, no `any`), `src/types/payment.ts`, `src/utils/cardValidation.ts` | Unit tests for Visa/MC/Amex detection, spacing, Luhn, expiry past-date checks, CVV 3/4, INR/USD amount (`BR-1`, `BR-2`) | **Agent AI** |
| **SLICE-2** | `services/mockGateway.ts` + `store/usePaymentStore.ts` + `hooks/usePaymentFlow.ts` (`6s` AbortController + idempotent `crypto.randomUUID()` + max `3` retries + `localStorage`) | Fake-timer Vitest tests proving `6s` abort on `8s` timeout, max `3` retries reusing same ID, zero duplicate history rows (`BR-4`, `BR-5`) | **Agent AI** |
| **SLICE-3** | `CardPreview.tsx`, `CardInput.tsx`, `StatusScreen.tsx`, `TransactionHistory.tsx`, `App.tsx` wired with `aria-describedby`, `aria-live`, focus transition management (`BR-3`, `BR-6`) | React Testing Library interaction tests + responsive polish (`375px` & `1280px`) | **Agent AI** |
| **SLICE-4** | Playwright E2E + `@axe-core/playwright` audit at `375px` & `1280px` + polished `README.md` (setup, Zustand justification, assumptions) | `npm run typecheck && npm test && npm run build` + Playwright E2E all green, zero axe violations (`BR-7`) | **Agent AI** |
| **SLICE-5** | **Human Final Gates**: Create/push public GitHub repo (`Abhishek30007`), connect/verify Vercel deploy URL, review live UI, submit GitHub + Live URL to `https://zfrmz.in/iNEQM5CwE5H6QRtY3fNV` before `Dec 20 11:59 PM IST` | Live Vercel URL + GitHub repo submitted before deadline | **Your AI (Abhishek)** |
