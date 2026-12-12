const { z } = require('zod');
const { emptyToNull, numeric } = require('./common');

const positiveMoney = numeric.refine((v) => v > 0, 'Amount must be greater than zero');

const departmentSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  // Taxable departments are charged the store-wide HST rate from Settings.
  taxable: z.boolean().optional().default(false),
  active: z.boolean().optional(),
});

const departmentUpdateSchema = departmentSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

const quickKeyFields = z.object({
  label: z.string().trim().min(1, 'Label is required').max(40),
  departmentId: z.string().uuid('Invalid department id'),
  action: z.enum(['SALE_LINE', 'TILL_PAYOUT']),
  // null/blank = the cashier types the amount on a keypad each time
  fixedAmount: emptyToNull(positiveMoney.nullable().optional()),
  color: emptyToNull(
    z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Color must look like #16a34a')
      .nullable()
      .optional()
  ),
  sortOrder: numeric.refine((v) => Number.isInteger(v), 'Sort order must be a whole number').optional().default(0),
  active: z.boolean().optional(),
});

const quickKeySchema = quickKeyFields;

const quickKeyUpdateSchema = quickKeyFields
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

module.exports = { departmentSchema, departmentUpdateSchema, quickKeySchema, quickKeyUpdateSchema };
