const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');
const { toCents, fromCents, priceSale, computeChange } = require('../utils/money');
const { priceLineWithDeal, describeDeal } = require('../utils/dealPricing');

/**
 * The full checkout flow: price every line server-side (never trust a
 * client-sent price), verify stock, then write the sale + line items + stock
 * decrements + audit trail as one transaction so a crash mid-checkout can
 * never leave stock and sales history disagreeing.
 *
 * `items` can mix two kinds of line:
 *  - `{ productId, quantity }` — a real scanned product. Deal pricing
 *    (Product.dealQuantity/dealPrice, "2 for $5") is applied automatically.
 *  - `{ quickKeyId, amount? }` — a configurable department button, e.g.
 *    "Lotto Sold". `amount` is required unless that key has a fixedAmount.
 *    A quick key whose action is TILL_PAYOUT is rejected here — a payout
 *    isn't a sale, see tillTransaction.service.js.
 *
 * If the cashier has an open Shift (till), the sale is tagged to it — but
 * checkout is NOT blocked when there isn't one, so this stays compatible
 * with a POS that doesn't use shift-tracking yet.
 *
 * @param {object} input  { items, paymentMethod, amountTendered, customerId, discountCents }
 * @param {{id: string, role: string}} cashier  the authenticated user ringing up the sale
 */
async function createSale(input, cashier) {
  const { items, paymentMethod, amountTendered, customerId, discountCents = 0 } = input;

  if (discountCents > 0 && cashier.role === 'CASHIER') {
    throw AppError.forbidden('Only managers and admins can apply a discount');
  }

  const productItems = items.filter((i) => i.productId);
  const quickKeyItems = items.filter((i) => i.quickKeyId);

  const lines = [
    ...(await priceProductLines(productItems)),
    ...(await priceQuickKeyLines(quickKeyItems)),
  ];

  const totals = priceSale(lines, discountCents);

  let amountTenderedCents = null;
  let changeDueCents = null;
  if (paymentMethod === 'CASH') {
    amountTenderedCents = toCents(amountTendered);
    changeDueCents = computeChange(totals.totalCents, amountTenderedCents);
    if (changeDueCents === null) {
      throw AppError.badRequest(
        `Amount tendered ($${fromCents(amountTenderedCents)}) is less than the total ($${fromCents(
          totals.totalCents
        )})`
      );
    }
  }

  const openShift = await prisma.shift.findFirst({
    where: { cashierId: cashier.id, status: 'OPEN' },
    select: { id: true },
  });

  const sale = await prisma.$transaction(async (tx) => {
    const created = await tx.sale.create({
      data: {
        cashierId: cashier.id,
        customerId: customerId || null,
        shiftId: openShift ? openShift.id : null,
        subtotal: fromCents(totals.subtotalCents),
        taxTotal: fromCents(totals.taxCents),
        discountTotal: fromCents(totals.discountCents),
        total: fromCents(totals.totalCents),
        paymentMethod,
        amountTendered: amountTenderedCents === null ? null : fromCents(amountTenderedCents),
        changeDue: changeDueCents === null ? null : fromCents(changeDueCents),
        items: {
          create: lines.map((l) => ({
            productId: l.kind === 'product' ? l.product.id : null,
            departmentId: l.kind === 'quickKey' ? l.department.id : null,
            productName: l.kind === 'product' ? l.product.name : l.quickKey.label,
            quantity: l.quantity,
            unitPrice: fromCents(l.unitPriceCents),
            taxRate: l.taxRate,
            lineTotal: fromCents(l.totalCents - l.taxCents),
            dealDescription: l.dealDescription || null,
          })),
        },
      },
      include: { items: true, cashier: { select: { id: true, name: true } } },
    });

    for (const l of lines) {
      if (l.kind !== 'product') continue; // quick-key lines have no physical stock
      await tx.product.update({
        where: { id: l.product.id },
        data: { quantityOnHand: { decrement: l.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          productId: l.product.id,
          type: 'SALE',
          quantityChange: -l.quantity,
          userId: cashier.id,
          saleId: created.id,
        },
      });
    }

    return created;
  });

  return sale;
}

/** Product lines: stock check + deal-aware pricing. Extracted from createSale for readability. */
async function priceProductLines(productItems) {
  if (productItems.length === 0) return [];

  const productIds = [...new Set(productItems.map((i) => i.productId))];
  const products = await prisma.product.findMany({ where: { id: { in: productIds } } });
  const byId = new Map(products.map((p) => [p.id, p]));

  const missing = productIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw AppError.badRequest('One or more products no longer exist', { productIds: missing });
  }

  const inactiveIds = productIds.filter((id) => !byId.get(id).active);
  if (inactiveIds.length > 0) {
    throw AppError.badRequest('One or more products are inactive and cannot be sold', {
      productIds: inactiveIds,
    });
  }

  // Merge duplicate lines (e.g. the same barcode scanned twice) before checking stock —
  // this also makes sure a 2-for-$5 deal is applied once across the combined quantity,
  // not missed because the two scans were separate array entries.
  const qtyByProduct = new Map();
  for (const item of productItems) {
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
  }

  const insufficientStock = [];
  const lines = [];
  for (const [productId, quantity] of qtyByProduct) {
    const product = byId.get(productId);
    if (Number(product.quantityOnHand) < quantity) {
      insufficientStock.push({
        productId,
        name: product.name,
        available: Number(product.quantityOnHand),
        requested: quantity,
      });
      continue;
    }
    const unitPriceCents = toCents(product.sellPrice);
    const taxRate = Number(product.taxRate);
    const deal =
      product.dealQuantity && product.dealPrice != null
        ? { dealQuantity: product.dealQuantity, dealPriceCents: toCents(product.dealPrice) }
        : null;
    const priced = priceLineWithDeal(unitPriceCents, quantity, taxRate, deal);
    lines.push({
      kind: 'product',
      product,
      quantity,
      unitPriceCents,
      taxRate,
      dealDescription: describeDeal(deal, priced.dealGroups),
      subtotalCents: priced.subtotalCents,
      taxCents: priced.taxCents,
      totalCents: priced.totalCents,
    });
  }

  if (insufficientStock.length > 0) {
    throw AppError.conflict('Not enough stock for one or more items', { insufficientStock });
  }

  return lines;
}

/** Quick-key sale lines (e.g. "Lotto Sold $20") — no product, no stock, priced by the key/department. */
async function priceQuickKeyLines(quickKeyItems) {
  if (quickKeyItems.length === 0) return [];

  const quickKeyIds = [...new Set(quickKeyItems.map((i) => i.quickKeyId))];
  const quickKeys = await prisma.quickKey.findMany({
    where: { id: { in: quickKeyIds } },
    include: { department: true },
  });
  const byId = new Map(quickKeys.map((k) => [k.id, k]));

  const missing = quickKeyIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw AppError.badRequest('One or more quick keys no longer exist', { quickKeyIds: missing });
  }

  // Departments only say "taxable or not"; the rate itself is the store-wide HST in settings.
  const setting = await prisma.storeSetting.findFirst();
  const storeTaxRate = Number(setting?.defaultTaxRate ?? 0);

  const lines = [];
  for (const item of quickKeyItems) {
    const key = byId.get(item.quickKeyId);
    if (!key.active) {
      throw AppError.badRequest(`"${key.label}" is no longer active`);
    }
    if (key.action !== 'SALE_LINE') {
      throw AppError.badRequest(
        `"${key.label}" is a till payout, not a sale item — record it as a till transaction instead`
      );
    }

    let amountCents;
    if (key.fixedAmount != null) {
      amountCents = toCents(key.fixedAmount);
    } else if (typeof item.amount === 'number') {
      amountCents = toCents(item.amount);
    } else {
      throw AppError.badRequest(`"${key.label}" needs an amount`);
    }

    const taxRate = key.department.taxable ? storeTaxRate : 0;
    const taxCents = Math.round(amountCents * taxRate);

    lines.push({
      kind: 'quickKey',
      quickKey: key,
      department: key.department,
      quantity: 1,
      unitPriceCents: amountCents,
      taxRate,
      dealDescription: null,
      subtotalCents: amountCents,
      taxCents,
      totalCents: amountCents + taxCents,
    });
  }

  return lines;
}

async function list({ from, to, cashierId, status, page, pageSize }) {
  const where = {
    ...(cashierId ? { cashierId } : {}),
    ...(status ? { status } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lt: new Date(to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await prisma.$transaction([
    prisma.sale.findMany({
      where,
      include: { cashier: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.sale.count({ where }),
  ]);

  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

async function getById(id) {
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      items: true,
      cashier: { select: { id: true, name: true } },
      customer: true,
    },
  });
  if (!sale) throw AppError.notFound('Sale not found');
  return sale;
}

/** Most recent sale rung up by this cashier — for the POS's "reprint last receipt" action. */
async function getLastForCashier(cashierId) {
  const sale = await prisma.sale.findFirst({
    where: { cashierId },
    include: { items: true, cashier: { select: { id: true, name: true } }, customer: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!sale) throw AppError.notFound('No sales yet on this shift');
  return sale;
}

/** Voiding restores stock via the same StockMovement audit trail, tagged RETURN, so the ledger stays honest. */
async function voidSale(id, reason, userId) {
  const sale = await getById(id);
  if (sale.status !== 'COMPLETED') {
    throw AppError.conflict(`Sale is already ${sale.status.toLowerCase()}`);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.sale.update({
      where: { id },
      data: { status: 'VOIDED', voidReason: reason },
    });

    for (const item of sale.items) {
      if (!item.productId) continue; // quick-key lines have no stock to restore
      await tx.product.update({
        where: { id: item.productId },
        data: { quantityOnHand: { increment: item.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          type: 'RETURN',
          quantityChange: Number(item.quantity),
          userId,
          saleId: id,
          note: `Void: ${reason}`,
        },
      });
    }

    return updated;
  });
}

module.exports = { createSale, list, getById, getLastForCashier, voidSale };
