const { Router } = require('express');
const controller = require('../controllers/department.controller');
const requireAuth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { departmentSchema, departmentUpdateSchema } = require('../validation/department.schemas');

const router = Router();

router.use(requireAuth);

router.get('/', controller.list);

router.post('/', requireRole('ADMIN', 'MANAGER'), validate(departmentSchema), controller.create);
router.patch('/:id', requireRole('ADMIN', 'MANAGER'), validate(departmentUpdateSchema), controller.update);
router.delete('/:id', requireRole('ADMIN', 'MANAGER'), controller.remove);

module.exports = router;
