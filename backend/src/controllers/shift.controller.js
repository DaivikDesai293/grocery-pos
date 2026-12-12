const service = require('../services/shift.service');
const asyncHandler = require('../utils/asyncHandler');

const open = asyncHandler(async (req, res) => res.status(201).json(await service.open(req.user, req.body)));

// null (no open shift) is a normal answer, not an error — the POS uses it to show "Open shift".
const current = asyncHandler(async (req, res) => res.json({ shift: await service.current(req.user.id) }));

const list = asyncHandler(async (req, res) => {
  const query = req.user.role === 'CASHIER' ? { ...req.query, cashierId: req.user.id } : req.query;
  res.json(await service.list(query));
});

const getById = asyncHandler(async (req, res) => res.json(await service.getById(req.params.id, req.user)));

const close = asyncHandler(async (req, res) =>
  res.json(await service.close(req.params.id, req.body, req.user))
);

module.exports = { open, current, list, getById, close };
