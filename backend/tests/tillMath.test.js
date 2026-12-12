const test = require('node:test');
const assert = require('node:assert/strict');
const { expectedCashCents, tillVariance } = require('../src/utils/tillMath');

test('expectedCashCents: starting float plus cash sales, nothing paid in/out', () => {
  const expected = expectedCashCents({ startingFloatCents: 10000, cashSalesCents: 25000 });
  assert.equal(expected, 35000);
});

test('expectedCashCents: a paid-out (e.g. a lottery win) reduces the expected drawer total', () => {
  const expected = expectedCashCents({
    startingFloatCents: 10000,
    cashSalesCents: 25000,
    paidOutCents: 5000, // paid out a $50 winning ticket
  });
  assert.equal(expected, 30000);
});

test('expectedCashCents: a paid-in (e.g. topping up change) increases the expected drawer total', () => {
  const expected = expectedCashCents({
    startingFloatCents: 10000,
    cashSalesCents: 25000,
    paidInCents: 2000,
  });
  assert.equal(expected, 37000);
});

test('expectedCashCents: paid-in and paid-out combine correctly alongside cash sales', () => {
  const expected = expectedCashCents({
    startingFloatCents: 10000,
    cashSalesCents: 25000,
    paidInCents: 2000,
    paidOutCents: 5000,
  });
  assert.equal(expected, 32000);
});

test('tillVariance: counted cash matches expected exactly', () => {
  const v = tillVariance({ countedCashCents: 35000, expectedCashCents: 35000 });
  assert.deepEqual(v, { varianceCents: 0, isOver: false, isShort: false, isExact: true });
});

test('tillVariance: drawer has more cash than expected ("over")', () => {
  const v = tillVariance({ countedCashCents: 35500, expectedCashCents: 35000 });
  assert.equal(v.varianceCents, 500);
  assert.equal(v.isOver, true);
  assert.equal(v.isShort, false);
});

test('tillVariance: drawer is short', () => {
  const v = tillVariance({ countedCashCents: 34000, expectedCashCents: 35000 });
  assert.equal(v.varianceCents, -1000);
  assert.equal(v.isShort, true);
  assert.equal(v.isOver, false);
});
