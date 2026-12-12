/**
 * Multi-buy ("2 for $5.00") pricing math. Complements money.js's priceLine
 * with the same discipline: integer cents throughout, server computes it,
 * never trusts a client-sent price. A deal only ever discounts *complete*
 * groups — any leftover units past the last complete group are priced at
 * the regular unit price, never silently rounded in the customer's favor.
 *
 * Example: sellPrice $2.99, deal "2 for $5.00", customer buys 3 ->
 * 1 complete group (2 units @ $5.00) + 1 unit @ $2.99 = $7.99 before tax.
 */

/**
 * @param {number} unitPriceCents  the product's regular per-unit price, in cents
 * @param {number} quantity        quantity being purchased (may be fractional)
 * @param {number} taxRate         e.g. 0.0825
 * @param {{ dealQuantity: number, dealPriceCents: number } | null} deal
 *   Pass null (or an object missing either field) for "no deal" — behaves
 *   identically to money.js's priceLine in that case.
 */
function priceLineWithDeal(unitPriceCents, quantity, taxRate, deal) {
  const hasDeal = !!(deal && deal.dealQuantity > 0 && deal.dealPriceCents != null);

  if (!hasDeal) {
    const subtotalCents = Math.round(unitPriceCents * quantity);
    const taxCents = Math.round(subtotalCents * taxRate);
    return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents, dealGroups: 0 };
  }

  const dealGroups = Math.floor(quantity / deal.dealQuantity);
  const remainder = quantity - dealGroups * deal.dealQuantity;

  const dealSubtotalCents = dealGroups * deal.dealPriceCents;
  const remainderSubtotalCents = Math.round(unitPriceCents * remainder);
  const subtotalCents = dealSubtotalCents + remainderSubtotalCents;
  const taxCents = Math.round(subtotalCents * taxRate);

  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents, dealGroups };
}

/** Human-readable snapshot for the receipt/line item, or null if no deal actually applied. */
function describeDeal(deal, dealGroups) {
  if (!deal || !dealGroups || dealGroups <= 0) return null;
  const dollars = (deal.dealPriceCents / 100).toFixed(2);
  return `${deal.dealQuantity} for $${dollars}`;
}

module.exports = { priceLineWithDeal, describeDeal };
