/**
 * Drops sentences that tell the user to retry. Rows saved by earlier versions contain them,
 * but a past payment can no longer be retried.
 */
export function removeRetryAdvice(reason: string): string {
  return reason.replace(/[^.]*\b(?:retry safely|try again)\b[^.]*\.?/gi, '').trim();
}
