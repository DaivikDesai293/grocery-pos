// Client-side price preview ONLY — purely for a responsive cart UI. The
// backend recomputes every total from the product catalog at checkout time
// (see backend/src/utils/money.js and dealPricing.js) and that server-side
// number is always the one actually charged. The maths below mirrors the
// server (integer cents, whole deal groups only) so the cart shows the same
// total the customer will be charged.

const toCents = (n) => Math.round(Number(n) * 100);

/**
 * @param unitPrice  regular per-unit price in dollars
 * @param quantity   quantity in the cart
 * @param taxRate    e.g. 0.13
 * @param deal       optional { dealQuantity, dealPrice } (a product object works)
 */
export function previewLine(unitPrice, quantity, taxRate, deal) {
  const unitCents = toCents(unitPrice);
  const qty = Number(quantity);
  const rate = Number(taxRate) || 0;
  const dealQty = Number(deal?.dealQuantity);
  const hasDeal = dealQty > 0 && deal?.dealPrice != null && deal.dealPrice !== '';

  let subtotalCents;
  let dealGroups = 0;
  if (hasDeal) {
    dealGroups = Math.floor(qty / dealQty);
    const remainder = qty - dealGroups * dealQty;
    subtotalCents = dealGroups * toCents(deal.dealPrice) + Math.round(unitCents * remainder);
  } else {
    subtotalCents = Math.round(unitCents * qty);
  }
  const taxCents = Math.round(subtotalCents * rate);

  return {
    subtotal: subtotalCents / 100,
    tax: taxCents / 100,
    total: (subtotalCents + taxCents) / 100,
    dealGroups,
  };
}

/** A quick-key line (e.g. "Lotto Sold $20"): a manually priced amount taxed at its department's rate. */
export function previewAmountLine(amount, taxRate) {
  const subtotalCents = toCents(amount);
  const taxCents = Math.round(subtotalCents * (Number(taxRate) || 0));
  return { subtotal: subtotalCents / 100, tax: taxCents / 100, total: (subtotalCents + taxCents) / 100 };
}

export function previewCartTotals(lines, discount = 0) {
  const subtotal = lines.reduce((sum, l) => sum + l.subtotal, 0);
  const tax = lines.reduce((sum, l) => sum + l.tax, 0);
  const total = Math.max(0, subtotal + tax - Number(discount || 0));
  return { subtotal, tax, discount: Number(discount || 0), total };
}
