import { Eye, EyeOff, Wifi } from 'lucide-react';
import { useState } from 'react';
import type { CardNetwork, CurrencyCode } from '../types/payment';
import {
  formatMinorUnits,
  maskCardNumber,
  parseAmountToMinorUnits,
} from '../utils/cardValidation';

interface CardPreviewProps {
  cardholderName: string;
  cardNumber: string;
  expiry: string;
  amount: string;
  currency: CurrencyCode;
  network: CardNetwork;
}

const NETWORK_THEME: Record<CardNetwork, string> = {
  visa: 'from-indigo-900 via-blue-900 to-slate-900',
  mastercard: 'from-slate-900 via-zinc-900 to-amber-950',
  amex: 'from-emerald-950 via-teal-900 to-slate-900',
  unknown: 'from-slate-900 via-slate-800 to-indigo-950',
};

const NETWORK_LABEL: Record<CardNetwork, string> = {
  visa: 'VISA',
  mastercard: 'Mastercard',
  amex: 'AMEX',
  unknown: 'CARD',
};

/**
 * Interactive live credit/debit card visual preview (BR-3).
 */
export function CardPreview({
  cardholderName,
  cardNumber,
  expiry,
  amount,
  currency,
  network,
}: CardPreviewProps) {
  const [showFullNumber, setShowFullNumber] = useState(false);

  const displayedNumber = showFullNumber
    ? cardNumber || '•••• •••• •••• ••••'
    : maskCardNumber(cardNumber);

  const parsedMinor = parseAmountToMinorUnits(amount);
  const formattedAmount =
    parsedMinor !== null ? formatMinorUnits(parsedMinor, currency) : null;

  return (
    <section aria-label="Live card preview" className="w-full">
      <div
        data-testid="card-preview"
        className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${NETWORK_THEME[network]} p-5 sm:p-6 text-white shadow-xl ring-1 ring-white/15`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl"
        />

        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              aria-hidden="true"
              className="h-7 w-10 rounded-md border border-amber-200/40 bg-gradient-to-br from-amber-200/90 to-amber-400/70"
            />
            <Wifi className="h-4 w-4 rotate-90 text-slate-200" aria-hidden="true" />
          </div>

          <span
            data-testid="card-network-badge"
            className="inline-flex items-center rounded-md bg-white/15 px-2.5 py-1 text-xs font-bold tracking-wider text-white uppercase ring-1 ring-white/25"
          >
            {NETWORK_LABEL[network]}
          </span>
        </div>

        <div className="relative mt-7 sm:mt-8">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium tracking-widest text-slate-300 uppercase">
              Card Number
            </p>
            <button
              type="button"
              onClick={() => setShowFullNumber((prev) => !prev)}
              aria-pressed={showFullNumber}
              aria-label={showFullNumber ? 'Mask card digits' : 'Reveal card digits'}
              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-100 transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {showFullNumber ? (
                <>
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                  <span>Mask</span>
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  <span>Reveal</span>
                </>
              )}
            </button>
          </div>
          <p className="mt-1.5 font-mono text-lg sm:text-xl font-semibold tracking-wider text-white break-words">
            {displayedNumber}
          </p>
        </div>

        <div className="relative mt-6 flex items-end justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium tracking-widest text-slate-300 uppercase">
              Cardholder
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold tracking-wide text-white uppercase">
              {cardholderName.trim() || 'YOUR NAME'}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-[10px] font-medium tracking-widest text-slate-300 uppercase">
              Expires
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-white">
              {expiry || 'MM/YY'}
            </p>
          </div>

          {formattedAmount !== null && (
            <div className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-right ring-1 ring-white/20">
              <p className="text-[10px] font-medium tracking-wider text-slate-200 uppercase">
                Total
              </p>
              <p className="font-mono text-xs font-bold text-white">
                {formattedAmount}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
