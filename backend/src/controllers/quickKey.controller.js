const service = require('../services/quickKey.service');
const asyncHandler = require('../utils/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const includeInactive = req.user.role !== 'CASHIER' && req.query.includeInactive === 'true';
  res.json(await service.list({ includeInactive }));
});

const create = asyncHandler(async (req, res) => res.status(201).json(await service.create(req.body)));

const update = asyncHandler(async (req, res) => res.json(await service.update(req.params.id, req.body)));

const remove = asyncHandler(async (req, res) => {
  await service.remove(req.params.id);
  res.status(204).end();
});

module.exports = { list, create, update, remove };
