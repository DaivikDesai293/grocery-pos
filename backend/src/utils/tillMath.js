/**
 * Till / cash-drawer reconciliation math, in integer cents — same discipline
 * as money.js. Pure and dependency-free so it's testable without a database
 * and can't drift from what the close-shift screen actually shows a cashier.
 *
 * The physical drawer only ever holds cash. Card/other tenders never touch
 * it, so they play no part in this file — see report/dashboard services for
 * the broader tender breakdown (cash vs. card vs. other).
 */

/**
 * What should be sitting in the drawer right now, given everything that's
 * happened on this shift so far. Cash sales add to it; cash paid out (e.g. a
 * lottery win) removes from it; a manual paid-in (e.g. topping up change)
 * adds to it. Voided sales should already be excluded from `cashSalesCents`
 * by the caller (only COMPLETED cash sales count).
 */
function expectedCashCents({ startingFloatCents, cashSalesCents, paidInCents = 0, paidOutCents = 0 }) {
  return startingFloatCents + cashSalesCents + paidInCents - paidOutCents;
}

/**
 * Compares what a cashier actually counted against what the system expects.
 * Positive `varianceCents` means the drawer has more than expected (over);
 * negative means it's short.
 */
function tillVariance({ countedCashCents, expectedCashCents }) {
  const varianceCents = countedCashCents - expectedCashCents;
  return {
    varianceCents,
    isOver: varianceCents > 0,
    isShort: varianceCents < 0,
    isExact: varianceCents === 0,
  };
}

module.exports = { expectedCashCents, tillVariance };
