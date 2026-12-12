const test = require('node:test');
const assert = require('node:assert/strict');
const { priceLineWithDeal, describeDeal } = require('../src/utils/dealPricing');

test('no deal: behaves exactly like a plain unit price x quantity line', () => {
  const line = priceLineWithDeal(299, 3, 0, null);
  assert.deepEqual(line, { subtotalCents: 897, taxCents: 0, totalCents: 897, dealGroups: 0 });
});

test('exact multiple of the deal quantity: one complete group', () => {
  // 2 for $5.00, buying exactly 2
  const line = priceLineWithDeal(299, 2, 0, { dealQuantity: 2, dealPriceCents: 500 });
  assert.equal(line.subtotalCents, 500);
  assert.equal(line.dealGroups, 1);
});

test('multiple complete groups: buying 4 at "2 for $5" is two groups, not one', () => {
  const line = priceLineWithDeal(299, 4, 0, { dealQuantity: 2, dealPriceCents: 500 });
  assert.equal(line.subtotalCents, 1000);
  assert.equal(line.dealGroups, 2);
});

test('a partial remainder past the last complete group is priced at the regular unit price', () => {
  // "2 for $5.00", regular price $2.99, buying 3:
  // 1 group @ $5.00 (500c) + 1 regular unit @ $2.99 (299c) = 799c
  const line = priceLineWithDeal(299, 3, 0, { dealQuantity: 2, dealPriceCents: 500 });
  assert.equal(line.subtotalCents, 799);
  assert.equal(line.dealGroups, 1);
});

test('buying fewer than the deal quantity never applies the deal', () => {
  const line = priceLineWithDeal(299, 1, 0, { dealQuantity: 2, dealPriceCents: 500 });
  assert.equal(line.subtotalCents, 299);
  assert.equal(line.dealGroups, 0);
});

test('tax is computed on the deal-adjusted subtotal, not the regular-price subtotal', () => {
  // 2 for $5.00 at 8.25% tax: 500 * 0.0825 = 41.25 -> rounds to 41
  const line = priceLineWithDeal(299, 2, 0.0825, { dealQuantity: 2, dealPriceCents: 500 });
  assert.equal(line.subtotalCents, 500);
  assert.equal(line.taxCents, 41);
  assert.equal(line.totalCents, 541);
});

test('a deal object missing dealPriceCents is treated as no deal', () => {
  const line = priceLineWithDeal(299, 2, 0, { dealQuantity: 2, dealPriceCents: null });
  assert.equal(line.dealGroups, 0);
  assert.equal(line.subtotalCents, 598);
});

test('describeDeal: returns a human-readable snapshot only when the deal actually applied', () => {
  assert.equal(describeDeal({ dealQuantity: 2, dealPriceCents: 500 }, 1), '2 for $5.00');
  assert.equal(describeDeal({ dealQuantity: 2, dealPriceCents: 500 }, 0), null);
  assert.equal(describeDeal(null, 0), null);
});

test('describeDeal: formats a non-round deal price with two decimal places', () => {
  assert.equal(describeDeal({ dealQuantity: 3, dealPriceCents: 1000 }, 1), '3 for $10.00');
});
