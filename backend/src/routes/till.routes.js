const { Router } = require('express');
const controller = require('../controllers/tillTransaction.controller');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  tillTransactionSchema,
  listTillTransactionsQuerySchema,
} = require('../validation/shift.schemas');

const router = Router();

router.use(requireAuth);

// Payout quick keys are open to cashiers; manual paid-in/out is manager-only (enforced in the service).
router.post('/', validate(tillTransactionSchema), controller.create);
router.get('/', validate(listTillTransactionsQuerySchema, 'query'), controller.list);

module.exports = router;
