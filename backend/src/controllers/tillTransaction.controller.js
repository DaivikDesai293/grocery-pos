const service = require('../services/tillTransaction.service');
const asyncHandler = require('../utils/asyncHandler');

const create = asyncHandler(async (req, res) => res.status(201).json(await service.create(req.body, req.user)));

const list = asyncHandler(async (req, res) =>
  res.json(await service.listForShift(req.query.shiftId, req.user))
);

module.exports = { create, list };
