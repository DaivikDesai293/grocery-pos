const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');

const include = { department: { select: { id: true, name: true, taxable: true } } };

/** The POS previews tax client-side, so hand it the effective rate: store-wide HST if the department is taxable, else 0. */
async function storeTaxRate() {
  const setting = await prisma.storeSetting.findFirst();
  return Number(setting?.defaultTaxRate ?? 0);
}

function withTaxRate(key, rate) {
  return { ...key, department: { ...key.department, taxRate: key.department.taxable ? rate : 0 } };
}

async function list({ includeInactive = false } = {}) {
  const [keys, rate] = await Promise.all([
    prisma.quickKey.findMany({
      where: includeInactive ? {} : { active: true },
      include,
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    }),
    storeTaxRate(),
  ]);
  return keys.map((k) => withTaxRate(k, rate));
}

async function assertDepartment(departmentId) {
  const dept = await prisma.department.findUnique({ where: { id: departmentId } });
  if (!dept) throw AppError.badRequest('That department does not exist');
  if (!dept.active) throw AppError.badRequest('That department is inactive');
}

async function create(data) {
  await assertDepartment(data.departmentId);
  return withTaxRate(await prisma.quickKey.create({ data, include }), await storeTaxRate());
}

async function update(id, data) {
  if (data.departmentId) await assertDepartment(data.departmentId);
  try {
    return withTaxRate(await prisma.quickKey.update({ where: { id }, data, include }), await storeTaxRate());
  } catch (err) {
    if (err && err.code === 'P2025') throw AppError.notFound('Quick key not found');
    throw err;
  }
}

/** Sales never point at a quick key (they snapshot the label and department), so deleting is always safe. */
async function remove(id) {
  try {
    await prisma.quickKey.delete({ where: { id } });
  } catch (err) {
    if (err && err.code === 'P2025') throw AppError.notFound('Quick key not found');
    throw err;
  }
}

module.exports = { list, create, update, remove };
