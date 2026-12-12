const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');
const { toCents, fromCents } = require('../utils/money');

/**
 * Cash moving in/out of the drawer outside a sale.
 *  - Payout quick key (e.g. "Lotto Paid"): any cashier, goes against their own open shift.
 *  - Manual paid-in / paid-out: managers/admins only, against their own open shift or an explicit shiftId.
 */
async function create(input, user) {
  if (input.quickKeyId) return createFromQuickKey(input, user);
  return createManual(input, user);
}

async function createFromQuickKey({ quickKeyId, amount }, user) {
  const key = await prisma.quickKey.findUnique({ where: { id: quickKeyId }, include: { department: true } });
  if (!key) throw AppError.badRequest('That quick key no longer exists');
  if (!key.active) throw AppError.badRequest(`"${key.label}" is no longer active`);
  if (key.action !== 'TILL_PAYOUT') {
    throw AppError.badRequest(`"${key.label}" is a sale key, not a payout — add it to the sale instead`);
  }

  let amountCents;
  if (key.fixedAmount != null) amountCents = toCents(key.fixedAmount);
  else if (typeof amount === 'number') amountCents = toCents(amount);
  else throw AppError.badRequest(`"${key.label}" needs an amount`);

  const shift = await openShiftFor(user.id);
  return prisma.tillTransaction.create({
    data: {
      shiftId: shift.id,
      type: 'PAID_OUT',
      amount: fromCents(amountCents),
      departmentId: key.departmentId,
      reason: key.label,
      userId: user.id,
    },
  });
}

async function createManual({ type, amount, reason, shiftId }, user) {
  if (user.role === 'CASHIER') {
    throw AppError.forbidden('Only managers and admins can enter manual paid-in/paid-out amounts');
  }

  let shift;
  if (shiftId) {
    shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) throw AppError.notFound('Shift not found');
    if (shift.status !== 'OPEN') throw AppError.conflict('That shift is already closed');
  } else {
    shift = await openShiftFor(user.id);
  }

  return prisma.tillTransaction.create({
    data: {
      shiftId: shift.id,
      type,
      amount: fromCents(toCents(amount)),
      reason,
      userId: user.id,
    },
  });
}

async function openShiftFor(userId) {
  const shift = await prisma.shift.findFirst({ where: { cashierId: userId, status: 'OPEN' } });
  if (!shift) throw AppError.conflict('Open a shift (enter your starting cash) before recording till payouts');
  return shift;
}

async function listForShift(shiftId, user) {
  const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
  if (!shift) throw AppError.notFound('Shift not found');
  if (user.role === 'CASHIER' && shift.cashierId !== user.id) {
    throw AppError.forbidden('You can only view your own shift');
  }
  return prisma.tillTransaction.findMany({
    where: { shiftId },
    include: { user: { select: { id: true, name: true } }, department: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  });
}

module.exports = { create, listForShift };
