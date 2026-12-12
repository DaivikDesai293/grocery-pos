const prisma = require('../lib/prisma');
const AppError = require('../utils/AppError');

function rethrowUnique(err) {
  if (err && err.code === 'P2002') throw AppError.conflict('A department with that name already exists');
  throw err;
}

async function list({ includeInactive = false } = {}) {
  return prisma.department.findMany({
    where: includeInactive ? {} : { active: true },
    orderBy: { name: 'asc' },
  });
}

async function create(data) {
  try {
    return await prisma.department.create({ data });
  } catch (err) {
    return rethrowUnique(err);
  }
}

async function update(id, data) {
  try {
    return await prisma.department.update({ where: { id }, data });
  } catch (err) {
    if (err && err.code === 'P2025') throw AppError.notFound('Department not found');
    return rethrowUnique(err);
  }
}

/** Departments that were ever used on a sale or till entry are deactivated, never deleted, so history stays intact. */
async function remove(id) {
  const dept = await prisma.department.findUnique({ where: { id } });
  if (!dept) throw AppError.notFound('Department not found');

  const [keys, items, tills] = await Promise.all([
    prisma.quickKey.count({ where: { departmentId: id } }),
    prisma.saleItem.count({ where: { departmentId: id } }),
    prisma.tillTransaction.count({ where: { departmentId: id } }),
  ]);
  if (keys + items + tills > 0) {
    throw AppError.conflict(
      'This department is in use (quick keys or past sales). Deactivate it instead so old receipts stay intact.'
    );
  }
  await prisma.department.delete({ where: { id } });
}

module.exports = { list, create, update, remove };
