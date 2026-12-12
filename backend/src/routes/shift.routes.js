const { Router } = require('express');
const controller = require('../controllers/shift.controller');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  openShiftSchema,
  closeShiftSchema,
  listShiftsQuerySchema,
} = require('../validation/shift.schemas');

const router = Router();

router.use(requireAuth);

// Every role runs their own till; the service enforces "own shift only" for cashiers.
router.post('/', validate(openShiftSchema), controller.open);
router.get('/current', controller.current); // must stay above /:id
router.get('/', validate(listShiftsQuerySchema, 'query'), controller.list);
router.get('/:id', controller.getById);
router.post('/:id/close', validate(closeShiftSchema), controller.close);

module.exports = router;
