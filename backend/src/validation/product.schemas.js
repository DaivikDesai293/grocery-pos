const { z } = require('zod');
const { emptyToNull, numeric } = require('./common');

// Plain object shape with no refine yet, so both createProductSchema and
// updateProductSchema (via .partial()) can build on the same field
// definitions — a top-level .refine() below would otherwise turn this into
// a ZodEffects that no longer has .partial()/.extend() available.
const productFieldsSchema = z.object({
  sku: z.string().trim().min(1, 'SKU is required').max(64),
  barcode: emptyToNull(z.string().trim().max(64).nullable().optional()),
  name: z.string().trim().min(1, 'Name is required').max(200),
  description: emptyToNull(z.string().trim().max(1000).nullable().optional()),
  unit: z.string().trim().min(1).max(20).default('each'),
  costPrice: numeric,
  sellPrice: numeric,
  taxRate: numeric.optional().default(0),
  quantityOnHand: numeric.optional().default(0),
  reorderThreshold: numeric.optional().default(0),
  reorderQuantity: numeric.optional().default(0),
  // Optional multi-buy pricing, e.g. dealQuantity 2 + dealPrice 5.00 = "2 for
  // $5.00" — see utils/dealPricing.js for how this is applied at checkout.
  // Must be set together (enforced by dealFieldsConsistent below); sale
  // pricing already treats a lone dealQuantity with no dealPrice as "no
  // deal" (see sale.service.js), but a manager should get a clear
  // validation error instead of a deal that silently never applies.
  dealQuantity: emptyToNull(
    z
      .union([z.number(), z.string().trim().min(1)])
      .transform((v) => Number(v))
      .pipe(z.number().int('Deal quantity must be a whole number').min(2, 'A deal needs at least 2 units'))
      .nullable()
      .optional()
  ),
  dealPrice: emptyToNull(numeric.nullable().optional()),
  categoryId: emptyToNull(z.string().uuid().nullable().optional()),
  supplierId: emptyToNull(z.string().uuid().nullable().optional()),
});

function dealFieldsConsistent(data) {
  const hasQty = data.dealQuantity !== undefined && data.dealQuantity !== null;
  const hasPrice = data.dealPrice !== undefined && data.dealPrice !== null;
  return hasQty === hasPrice;
}

const dealRefineOptions = {
  message: 'A deal needs both a quantity and a price — set both, or leave both blank',
  path: ['dealPrice'],
};

const createProductSchema = productFieldsSchema.refine(dealFieldsConsistent, dealRefineOptions);

const updateProductSchema = productFieldsSchema
  .partial()
  .extend({ active: z.boolean().optional() })
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' })
  .refine(dealFieldsConsistent, dealRefineOptions);

const listProductsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  categoryId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  includeInactive: z.coerce.boolean().optional().default(false),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
// Note: "which products need reordering" is its own endpoint —
// GET /api/reports/reorder — because it compares two columns
// (quantityOnHand vs reorderThreshold), which needs a raw SQL predicate
// rather than a simple Prisma `where` filter. See report.service.js.

const stockAdjustmentSchema = z.object({
  type: z.enum(['RECEIVE', 'ADJUSTMENT', 'WASTE', 'RETURN']),
  // Sign convention: RECEIVE/RETURN always ADD stock — send a positive
  // quantity. WASTE always REMOVES stock — send a positive quantity; the
  // service negates it. ADJUSTMENT applies the signed quantity exactly as
  // sent (positive or negative), for stocktake corrections either way.
  quantity: numeric.refine((v) => v !== 0, 'quantity cannot be zero'),
  note: z.string().trim().max(300).optional(),
});

module.exports = {
  createProductSchema,
  updateProductSchema,
  listProductsQuerySchema,
  stockAdjustmentSchema,
};
