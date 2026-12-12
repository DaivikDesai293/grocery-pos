const { z } = require('zod');
const { numeric } = require('./common');

const nonNegativeMoney = numeric.refine((v) => v >= 0, 'Amount cannot be negative');
const positiveMoney = numeric.refine((v) => v > 0, 'Amount must be greater than zero');

const openShiftSchema = z.object({
  startingFloat: nonNegativeMoney,
});

const closeShiftSchema = z.object({
  countedCash: nonNegativeMoney,
  notes: z.string().trim().max(500).optional(),
});

const listShiftsQuerySchema = z.object({
  status: z.enum(['OPEN', 'CLOSED']).optional(),
  cashierId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

// A till transaction is one of two shapes:
//  - a quick-key payout: { quickKeyId, amount? } (e.g. "Lotto Paid"); amount optional if the key has a fixedAmount
//  - a manual entry by a manager: { type: PAID_IN | PAID_OUT, amount, reason, shiftId? }
const tillTransactionSchema = z
  .object({
    quickKeyId: z.string().uuid('Invalid quick key id').optional(),
    amount: positiveMoney.optional(),
    type: z.enum(['PAID_IN', 'PAID_OUT']).optional(),
    reason: z.string().trim().min(1).max(200).optional(),
    shiftId: z.string().uuid('Invalid shift id').optional(),
  })
  .refine((t) => Boolean(t.quickKeyId) !== Boolean(t.type), {
    message: 'Send either quickKeyId (a payout key) or type (a manual entry), not both',
  })
  .refine((t) => !t.type || (typeof t.amount === 'number' && t.reason), {
    message: 'Manual entries need an amount and a reason',
    path: ['reason'],
  });

const listTillTransactionsQuerySchema = z.object({
  shiftId: z.string().uuid(),
});

module.exports = {
  openShiftSchema,
  closeShiftSchema,
  listShiftsQuerySchema,
  tillTransactionSchema,
  listTillTransactionsQuerySchema,
};
