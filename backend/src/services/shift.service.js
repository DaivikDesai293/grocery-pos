const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');
const { toCents, fromCents } = require('../utils/money');
const { expectedCashCents, tillVariance } = require('../utils/tillMath');

const cashierSelect = { select: { id: true, name: true } };

/**
 * Live money picture for one shift: what was sold by tender, what went in/out
 * of the drawer outside of sales, and what the drawer should hold. Only
 * COMPLETED sales count (voids drop out), and only CASH touches the drawer —
 * card/other are reported but never added to expected cash.
 */
async function summarize(shift) {
  const [salesByMethod, tillByType] = await Promise.all([
    prisma.sale.groupBy({
      by: ['paymentMethod'],
      where: { shiftId: shift.id, status: 'COMPLETED' },
      _sum: { total: true },
      _count: { _all: true },
    }),
    prisma.tillTransaction.groupBy({
      by: ['type'],
      where: { shiftId: shift.id },
      _sum: { amount: true },
    }),
  ]);

  const salesCents = { CASH: 0, CARD: 0, OTHER: 0 };
  let salesCount = 0;
  for (const row of salesByMethod) {
    salesCents[row.paymentMethod] = toCents(row._sum.total || 0);
    salesCount += row._count._all;
  }
  const tillCents = { PAID_IN: 0, PAID_OUT: 0 };
  for (const row of tillByType) tillCents[row.type] = toCents(row._sum.amount || 0);

  const startingFloatCents = toCents(shift.startingFloat);
  const expectedCents = expectedCashCents({
    startingFloatCents,
    cashSalesCents: salesCents.CASH,
    paidInCents: tillCents.PAID_IN,
    paidOutCents: tillCents.PAID_OUT,
  });

  const summary = {
    startingFloat: fromCents(startingFloatCents),
    salesCount,
    cashSales: fromCents(salesCents.CASH),
    cardSales: fromCents(salesCents.CARD),
    otherSales: fromCents(salesCents.OTHER),
    paidIn: fromCents(tillCents.PAID_IN),
    paidOut: fromCents(tillCents.PAID_OUT),
    expectedCash: fromCents(expectedCents),
  };

  if (shift.countedCash != null) {
    const v = tillVariance({
      countedCashCents: toCents(shift.countedCash),
      expectedCashCents: expectedCents,
    });
    summary.countedCash = fromCents(toCents(shift.countedCash));
    summary.variance = fromCents(v.varianceCents);
    summary.varianceStatus = v.isExact ? 'EXACT' : v.isOver ? 'OVER' : 'SHORT';
  }

  return { ...shift, summary };
}

async function open(cashier, { startingFloat }) {
  const existing = await prisma.shift.findFirst({
    where: { cashierId: cashier.id, status: 'OPEN' },
  });
  if (existing) {
    throw AppError.conflict('You already have an open shift. Close it before starting a new one.');
  }
  const shift = await prisma.shift.create({
    data: { cashierId: cashier.id, startingFloat: fromCents(toCents(startingFloat)) },
    include: { cashier: cashierSelect },
  });
  return summarize(shift);
}

/** The caller's open shift with live totals, or null when they haven't opened one. */
async function current(userId) {
  const shift = await prisma.shift.findFirst({
    where: { cashierId: userId, status: 'OPEN' },
    include: { cashier: cashierSelect },
  });
  return shift ? summarize(shift) : null;
}

async function getById(id, user) {
  const shift = await prisma.shift.findUnique({
    where: { id },
    include: { cashier: cashierSelect, closedBy: cashierSelect },
  });
  if (!shift) throw AppError.notFound('Shift not found');
  if (user.role === 'CASHIER' && shift.cashierId !== user.id) {
    throw AppError.forbidden('You can only view your own shifts');
  }
  return summarize(shift);
}

/** A cashier closes their own till; a manager/admin can close anyone's (e.g. a forgotten shift). */
async function close(id, { countedCash, notes }, user) {
  const shift = await prisma.shift.findUnique({ where: { id } });
  if (!shift) throw AppError.notFound('Shift not found');
  if (shift.status !== 'OPEN') throw AppError.conflict('This shift is already closed');
  if (user.role === 'CASHIER' && shift.cashierId !== user.id) {
    throw AppError.forbidden('You can only close your own shift');
  }

  const closed = await prisma.shift.update({
    where: { id },
    data: {
      status: 'CLOSED',
      countedCash: fromCents(toCents(countedCash)),
      closedAt: new Date(),
      closedById: user.id,
      notes: notes || null,
    },
    include: { cashier: cashierSelect, closedBy: cashierSelect },
  });
  return summarize(closed);
}

async function list({ status, cashierId, from, to, page, pageSize }) {
  const where = {
    ...(status ? { status } : {}),
    ...(cashierId ? { cashierId } : {}),
    ...(from || to
      ? {
          openedAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lt: new Date(to) } : {}),
          },
        }
      : {}),
  };

  const [rows, total] = await prisma.$transaction([
    prisma.shift.findMany({
      where,
      include: { cashier: cashierSelect, closedBy: cashierSelect },
      orderBy: { openedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.shift.count({ where }),
  ]);

  const items = await Promise.all(rows.map(summarize));
  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

module.exports = { open, current, getById, close, list, summarize };
