/**
 * Severity for the n-th consecutive failure of a repeating job (market scan, balance sync).
 *
 * Oanda throws sporadic single 401/503/504s that clear on the next attempt, so a one-off is
 * 'warn'. Once `escalateAfter` attempts in a row have failed it is a real outage: report 'error'
 * on that attempt and on every `errorEvery`-th attempt after, and 'warn' in between so one long
 * outage (Friday-night maintenance) does not write an error line per attempt.
 */
export function failureLevel(n, escalateAfter, errorEvery) {
  if (n < escalateAfter) return 'warn';
  if (n === escalateAfter || n % errorEvery === 0) return 'error';
  return 'warn';
}
