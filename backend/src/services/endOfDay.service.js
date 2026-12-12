const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');
const { resolveCustomRange, ymdInTz } = require('../utils/dateRange');
const { toCents, fromCents } = require('../utils/money');
const shiftService = require('./shift.service');

// Same store-wide timezone every other report uses (set STORE_TIMEZONE on the server).
const STORE_TIMEZONE = process.env.STORE_TIMEZONE || 'America/New_York';

function todayYmd() {
  const { year, month, day } = ymdInTz(new Date(), STORE_TIMEZONE);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The owner's end-of-day sheet for one local calendar day, laid out like the
 * Onway Mart financial report:
 *   - sales, discounts, HST, total collected
 *   - merchandise sales by category ("department sales")
 *   - non-add departments (Lotto Sold / Lotto Paid, gift cards…): money that
 *     moves through the till but is NOT store sales
 *   - payments by tender (cash vs debit/card)
 *   - drawer reconciliation per shift
 * Everything is summed in integer cents, voided sales are excluded.
 */
async function endOfDay({ date }) {
  const ymd = date || todayYmd();
  const { from, to } = resolveCustomRange(ymd, ymd, STORE_TIMEZONE);

  const [sales, voided, items, payouts, shifts] = await Promise.all([
    prisma.sale.findMany({
      where: { status: 'COMPLETED', createdAt: { gte: from, lt: to } },
      select: { subtotal: true, taxTotal: true, discountTotal: true, total: true, paymentMethod: true },
    }),
    prisma.sale.aggregate({
      where: { status: 'VOIDED', createdAt: { gte: from, lt: to } },
      _sum: { total: true },
      _count: { _all: true },
    }),
    prisma.saleItem.findMany({
      where: { sale: { status: 'COMPLETED', createdAt: { gte: from, lt: to } } },
      select: {
        productId: true,
        departmentId: true,
        productName: true,
        quantity: true,
        lineTotal: true,
        taxRate: true,
        product: { select: { category: { select: { name: true } } } },
        department: { select: { name: true } },
      },
    }),
    prisma.tillTransaction.findMany({
      where: { createdAt: { gte: from, lt: to } },
      select: { type: true, amount: true, reason: true, department: { select: { name: true } } },
    }),
    prisma.shift.findMany({
      where: { openedAt: { gte: from, lt: to } },
      include: { cashier: { select: { id: true, name: true } }, closedBy: { select: { id: true, name: true } } },
      orderBy: { openedAt: 'asc' },
    }),
  ]);

  // --- headline totals -------------------------------------------------
  let subtotal = 0;
  let tax = 0;
  let discount = 0;
  let total = 0;
  const tenders = { CASH: { count: 0, cents: 0 }, CARD: { count: 0, cents: 0 }, OTHER: { count: 0, cents: 0 } };
  for (const s of sales) {
    subtotal += toCents(s.subtotal);
    tax += toCents(s.taxTotal);
    discount += toCents(s.discountTotal);
    total += toCents(s.total);
    tenders[s.paymentMethod].count += 1;
    tenders[s.paymentMethod].cents += toCents(s.total);
  }

  // --- merchandise by category vs. non-add departments -----------------
  const categories = new Map(); // name -> { quantity, cents }
  const nonAdd = new Map(); // dept name -> { soldCents, paidOutCents }
  let merchandiseCents = 0;
  let nonAddSoldCents = 0;

  for (const item of items) {
    const cents = toCents(item.lineTotal);
    if (item.productId || !item.departmentId) {
      const name = item.product?.category?.name || 'Uncategorized';
      const row = categories.get(name) || { quantity: 0, cents: 0 };
      row.quantity += Number(item.quantity);
      row.cents += cents;
      categories.set(name, row);
      merchandiseCents += cents;
    } else {
      const name = item.department?.name || item.productName;
      const row = nonAdd.get(name) || { soldCents: 0, paidOutCents: 0 };
      row.soldCents += cents;
      nonAdd.set(name, row);
      nonAddSoldCents += cents;
    }
  }

  let paidOutCents = 0;
  let paidInCents = 0;
  const manualEntries = [];
  for (const t of payouts) {
    const cents = toCents(t.amount);
    if (t.type === 'PAID_OUT') {
      paidOutCents += cents;
      if (t.department?.name) {
        const row = nonAdd.get(t.department.name) || { soldCents: 0, paidOutCents: 0 };
        row.paidOutCents += cents;
        nonAdd.set(t.department.name, row);
      } else {
        manualEntries.push({ type: t.type, reason: t.reason, amount: fromCents(cents) });
      }
    } else {
      paidInCents += cents;
      manualEntries.push({ type: t.type, reason: t.reason, amount: fromCents(cents) });
    }
  }

  // --- drawer reconciliation, one row per shift ------------------------
  const shiftRows = await Promise.all(shifts.map((s) => shiftService.summarize(s)));
  let expectedCents = 0;
  let countedCents = 0;
  let varianceCents = 0;
  let openShifts = 0;
  const shiftOut = shiftRows.map((s) => {
    expectedCents += toCents(s.summary.expectedCash);
    if (s.status === 'CLOSED') {
      countedCents += toCents(s.summary.countedCash);
      varianceCents += toCents(s.summary.variance);
    } else {
      openShifts += 1;
    }
    return {
      id: s.id,
      cashier: s.cashier?.name || '—',
      openedAt: s.openedAt,
      closedAt: s.closedAt,
      status: s.status,
      startingFloat: s.summary.startingFloat,
      cashSales: s.summary.cashSales,
      cardSales: s.summary.cardSales,
      paidIn: s.summary.paidIn,
      paidOut: s.summary.paidOut,
      expectedCash: s.summary.expectedCash,
      countedCash: s.summary.countedCash ?? null,
      variance: s.summary.variance ?? null,
      varianceStatus: s.summary.varianceStatus ?? null,
    };
  });

  const byName = (a, b) => a.name.localeCompare(b.name);

  return {
    date: ymd,
    timezone: STORE_TIMEZONE,
    from,
    to,
    sales: {
      count: sales.length,
      grossSales: fromCents(subtotal),
      merchandiseSales: fromCents(merchandiseCents),
      nonAddSales: fromCents(nonAddSoldCents),
      discounts: fromCents(discount),
      hst: fromCents(tax),
      totalCollected: fromCents(total),
      voidedCount: voided._count._all,
      voidedTotal: Number(voided._sum.total || 0),
    },
    departmentSales: [...categories.entries()]
      .map(([name, v]) => ({ name, quantity: Math.round(v.quantity * 1000) / 1000, amount: fromCents(v.cents) }))
      .sort((a, b) => b.amount - a.amount),
    nonAddDepartments: [...nonAdd.entries()]
      .map(([name, v]) => ({
        name,
        sold: fromCents(v.soldCents),
        paidOut: fromCents(v.paidOutCents),
        net: fromCents(v.soldCents - v.paidOutCents),
      }))
      .sort(byName),
    payments: {
      cash: { count: tenders.CASH.count, amount: fromCents(tenders.CASH.cents) },
      debitCard: { count: tenders.CARD.count, amount: fromCents(tenders.CARD.cents) },
      other: { count: tenders.OTHER.count, amount: fromCents(tenders.OTHER.cents) },
    },
    till: {
      shifts: shiftOut,
      openShifts,
      paidIn: fromCents(paidInCents),
      paidOut: fromCents(paidOutCents),
      manualEntries,
      expectedCash: fromCents(expectedCents),
      countedCash: fromCents(countedCents),
      variance: fromCents(varianceCents),
    },
  };
}

function assertValidDate(date) {
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw AppError.badRequest('date must be YYYY-MM-DD');
  }
}

module.exports = { endOfDay, assertValidDate };
