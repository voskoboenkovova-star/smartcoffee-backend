const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { requireAuth, requireRole } = require('../middleware/authMiddleware');
const {
  validateCreateOrder,
  validateUpdateStatus,
  validateExtendTimer,
} = require('../validators/orderValidator');

// GET /api/v1/orders — Отримання списку замовлень
router.get('/', orderController.getOrders);

// POST /api/v1/orders — Створення замовлення (з перевіркою за схемою Joi)
router.post('/', validateCreateOrder, orderController.createOrder);

// PATCH /api/v1/orders/:id/status — Зміна статусу замовлення (лише персонал з JWT)
router.patch(
  '/:id/status',
  requireAuth,
  requireRole('barista', 'admin'),
  validateUpdateStatus,
  orderController.updateOrderStatus
);

// POST /api/v1/orders/:id/extend — Продовження таймера замовлення (+5 хв)
router.post('/:id/extend', validateExtendTimer, orderController.extendTimer);

module.exports = router;
