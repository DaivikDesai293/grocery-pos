const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Replace the real Prisma client with canned data so the report maths can be
// checked without a database.
const prismaPath = require.resolve(path.join('..', 'src', 'lib', 'prisma'));

const sales = [
  { subtotal: '10.00', taxTotal: '1.30', discountTotal: '0', total: '11.30', paymentMethod: 'CASH' },
  { subtotal: '25.00', taxTotal: '1.30', discountTotal: '1.00', total: '25.30', paymentMethod: 'CARD' },
  // Lotto Sold $20 (no tax) bundled with a $10 product on a debit sale
  { subtotal: '30.00', taxTotal: '1.30', discountTotal: '0', total: '31.30', paymentMethod: 'CARD' },
];
const items = [
  { productId: 'p1', departmentId: null, productName: 'Pop', quantity: '2', lineTotal: '10.00', product: { category: { name: 'Beverages' } }, department: null },
  { productId: 'p2', departmentId: null, productName: 'Vape A', quantity: '1', lineTotal: '25.00', product: { category: { name: 'Vapes' } }, department: null },
  { productId: 'p3', departmentId: null, productName: 'Gum', quantity: '1', lineTotal: '10.00', product: { category: null }, department: null },
  { productId: null, departmentId: 'd1', productName: 'Lotto Sold', quantity: '1', lineTotal: '20.00', product: null, department: { name: 'Lotto' } },
];
const till = [
  { type: 'PAID_OUT', amount: '15.00', reason: 'Lotto Paid', department: { name: 'Lotto' } },
  { type: 'PAID_IN', amount: '5.00', reason: 'Change', department: null },
];
const shiftRow = {
  id: 's1',
  status: 'CLOSED',
  openedAt: new Date(),
  closedAt: new Date(),
  startingFloat: '100.00',
  countedCash: '101.30',
  cashier: { id: 'u1', name: 'Dev' },
  closedBy: { id: 'u1', name: 'Dev' },
};

const fakePrisma = {
  sale: {
    findMany: async () => sales,
    aggregate: async () => ({ _sum: { total: '4.00' }, _count: { _all: 1 } }),
    groupBy: async () => [{ paymentMethod: 'CASH', _sum: { total: '11.30' }, _count: { _all: 1 } }, { paymentMethod: 'CARD', _sum: { total: '56.60' }, _count: { _all: 2 } }],
  },
  saleItem: { findMany: async () => items },
  tillTransaction: {
    findMany: async () => till,
    groupBy: async () => [{ type: 'PAID_OUT', _sum: { amount: '15.00' } }, { type: 'PAID_IN', _sum: { amount: '5.00' } }],
  },
  shift: { findMany: async () => [shiftRow] },
};

require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: fakePrisma };
const { endOfDay, assertValidDate } = require('../src/services/endOfDay.service');

test('end of day: headline totals add up in cents', async () => {
  const r = await endOfDay({ date: '2026-12-12' });
  assert.equal(r.sales.count, 3);
  assert.equal(r.sales.grossSales, 65);
  assert.equal(r.sales.hst, 3.9);
  assert.equal(r.sales.discounts, 1);
  assert.equal(r.sales.totalCollected, 67.9);
  assert.equal(r.sales.voidedCount, 1);
});

test('end of day: lotto is non-add, not merchandise', async () => {
  const r = await endOfDay({ date: '2026-12-12' });
  assert.equal(r.sales.merchandiseSales, 45);
  assert.equal(r.sales.nonAddSales, 20);
  assert.deepEqual(r.nonAddDepartments, [{ name: 'Lotto', sold: 20, paidOut: 15, net: 5 }]);
  assert.deepEqual(
    r.departmentSales.map((d) => d.name),
    ['Vapes', 'Beverages', 'Uncategorized']
  );
});

test('end of day: cash vs debit and drawer expectation', async () => {
  const r = await endOfDay({ date: '2026-12-12' });
  assert.equal(r.payments.cash.amount, 11.3);
  assert.equal(r.payments.debitCard.amount, 56.6);
  assert.equal(r.till.paidOut, 15);
  assert.equal(r.till.paidIn, 5);
  // 100 float + 11.30 cash sales + 5 in - 15 out = 101.30 -> counted exactly
  assert.equal(r.till.expectedCash, 101.3);
  assert.equal(r.till.variance, 0);
  assert.equal(r.till.manualEntries.length, 1);
});

test('end of day: date must be YYYY-MM-DD', () => {
  assert.doesNotThrow(() => assertValidDate('2026-12-12'));
  assert.doesNotThrow(() => assertValidDate(undefined));
  assert.throws(() => assertValidDate('12/12/2026'));
});
