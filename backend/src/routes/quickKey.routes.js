const { Router } = require('express');
const controller = require('../controllers/quickKey.controller');
const requireAuth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { quickKeySchema, quickKeyUpdateSchema } = require('../validation/department.schemas');

const router = Router();

router.use(requireAuth);

// Cashiers need the key list to draw the POS buttons; only managers configure them.
router.get('/', controller.list);

router.post('/', requireRole('ADMIN', 'MANAGER'), validate(quickKeySchema), controller.create);
router.patch('/:id', requireRole('ADMIN', 'MANAGER'), validate(quickKeyUpdateSchema), controller.update);
router.delete('/:id', requireRole('ADMIN', 'MANAGER'), controller.remove);

module.exports = router;
