const { z } = require('zod');

// Each line is either a real product (by id + quantity) or a configurable
// quick key (e.g. "Lotto Sold") by id, with an amount only if that key
// doesn't have a fixed price — see sale.service.js for how these merge.
const saleItemInputSchema = z
  .object({
    productId: z.string().uuid('Invalid product id').optional(),
    quantity: z.number().positive('Quantity must be greater than zero').optional(),
    quickKeyId: z.string().uuid('Invalid quick key id').optional(),
    amount: z.number().positive('Amount must be greater than zero').optional(),
  })
  .refine((item) => Boolean(item.productId) !== Boolean(item.quickKeyId), {
    message: 'Each line needs exactly one of productId or quickKeyId',
  })
  .refine((item) => !item.productId || typeof item.quantity === 'number', {
    message: 'quantity is required when productId is set',
    path: ['quantity'],
  });

const createSaleSchema = z
  .object({
    items: z.array(saleItemInputSchema).min(1, 'A sale needs at least one item'),
    paymentMethod: z.enum(['CASH', 'CARD', 'OTHER']),
    amountTendered: z.number().nonnegative().optional(),
    customerId: z.string().uuid().optional().nullable(),
    discountCents: z.number().int().min(0).max(100_000_00).optional().default(0),
  })
  .refine((data) => data.paymentMethod !== 'CASH' || typeof data.amountTendered === 'number', {
    message: 'amountTendered is required for cash payments',
    path: ['amountTendered'],
  });

const voidSaleSchema = z.object({
  reason: z.string().trim().min(1, 'A void reason is required').max(300),
});

const listSalesQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  cashierId: z.string().uuid().optional(),
  status: z.enum(['COMPLETED', 'VOIDED', 'REFUNDED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

module.exports = { createSaleSchema, voidSaleSchema, listSalesQuerySchema };
