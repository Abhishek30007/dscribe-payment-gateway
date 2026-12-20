# DScribe Pay

- **Live site:** https://dscribe-payment-gateway-eta.vercel.app
- **Repository:** https://github.com/Abhishek30007/dscribe-payment-gateway

A payment checkout page built with React and TypeScript for the DScribe (Unriddle) React.js intern assignment. The payment gateway is simulated, so no real card is charged.

## What it does

- Checks the card number, name, expiry, CVV and amount, and shows a live card preview.
- Accepts Visa, Mastercard and American Express, in INR, USD or EUR.
- Simulates a gateway: about 60% of payments succeed, 25% are declined, and 15% are too slow and time out after 6 seconds.
- Shows separate screens for a decline, a timeout and a connection problem.
- Lets you retry a failed payment. One payment can have 3 attempts in total, all with the same transaction ID.
- Saves the transaction history in the browser, with one row per payment. Open tabs share the same history and update each other.

## Setup

You need Node 22 or later.

```bash
npm ci
npm run dev
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run typecheck` | Checks the TypeScript types |
| `npm test` | Runs the unit and component tests |
| `npm run build` | Builds the site into `dist/` |
| `npm run test:e2e` | Runs the browser tests at 375px and 1280px, with accessibility checks |

The browser tests need Chromium and run against the built site. Install Chromium once, and run the build before the tests:

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

## Folder structure

```text
src/
├── App.tsx            Page layout
├── components/        Card preview, payment form, status screen, transaction history
├── hooks/             usePaymentFlow: form state, submit, timeout and retry
├── services/          mockGateway: the simulated gateway
├── store/             usePaymentStore: payment status and history (Zustand)
├── types/             Shared TypeScript types
└── utils/             Validation, formatting and localStorage
tests/                 Unit and component tests (Vitest)
e2e/                   Browser tests (Playwright)
docs/                  Architecture
prompts/               Notes on the AI sessions
```

See [docs/02-ARCHITECTURE-AND-LLD.md](docs/02-ARCHITECTURE-AND-LLD.md) for how the parts work together.

## Why Zustand

The payment status and the history are used by several parts of the page. Zustand keeps them in one small store with typed actions, and needs no provider or reducer setup. Tests can read and reset the store directly. Text typed into the form is only needed by the form, so it stays in React state inside `usePaymentFlow`.

## Assumptions

- A card is valid through the last day of its expiry month. In December 2026, `12/26` is accepted and `11/26` is rejected.
- American Express numbers have 15 digits, shown in groups of 4-6-5 as printed on the card. Their CVV has 4 digits. Visa and Mastercard use groups of 4 and a 3-digit CVV.
- Other card networks are rejected.
- Amounts can have up to 2 decimal places. Commas may only separate thousands, so `1,499` and `1,00,000` are accepted and `1,50` is not.
- If the browser is offline, the payment fails at once with a connection message, without the 2-second processing step.
- After a timeout the outcome is unknown. Reusing the transaction ID is what would let a real gateway recognise a retry as the same payment.

## What is incomplete

- There is no real gateway or server. Every result is simulated in the browser.
- History stays in one browser and keeps the latest 50 payments.
- If the page is refreshed during a payment, that payment is marked as Timeout and cannot be retried.
- Opening the site in a second tab during a payment shows that payment as Timeout in both tabs until it finishes. Both tabs then show the real result.

## AI use

I used AI coding tools for most of the code, tests and documentation.

- **First version:** Antigravity planned the work, then wrote the app, the tests and the first documentation.
- **Second round:** Claude Code (Claude Opus 5.5) worked through a list of fixes I gave it. They covered double payments, network errors and timeouts, transaction history, validation, focus and mobile layout, code cleanup, wording and these docs. It then checked the finished app against the assignment, fixed the problems that turned up, ran the tests and deployed the site.

A summary of both rounds is in [prompts/AI-SESSION-NOTES.md](prompts/AI-SESSION-NOTES.md).
