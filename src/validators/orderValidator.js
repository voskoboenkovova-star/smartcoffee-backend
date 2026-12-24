const Joi = require('joi');

const createOrderSchema = Joi.object({
  id: Joi.alternatives().try(Joi.string(), Joi.number()).optional(),
  userId: Joi.alternatives().try(Joi.string(), Joi.number()).allow(null, '').optional(),
  customerName: Joi.string().trim().min(1).max(120).optional(),
  userName: Joi.string().trim().min(1).max(120).optional(),
  items: Joi.array()
    .items(
      Joi.object({
        id: Joi.alternatives().try(Joi.string(), Joi.number()).optional(),
        cartItemId: Joi.string().allow('', null).optional(),
        name: Joi.string().trim().min(1).required(),
        price: Joi.number().min(0).required(),
        quantity: Joi.number().integer().min(1).required(),
        size: Joi.string().allow('', null).optional(),
        milkName: Joi.string().allow('', null).optional(),
        isFreeBonus: Joi.boolean().optional(),
      })
    )
    .min(1)
    .required(),
  orderType: Joi.string().valid('now', 'scheduled').default('now'),
  scheduledFor: Joi.string().allow(null, '').optional(),
  pickUpTime: Joi.string().allow('', null).optional(),
  paymentMethod: Joi.string().valid('card', 'cash').default('card'),
  comment: Joi.string().allow('', null).max(500).optional(),
  totalPrice: Joi.number().min(0).optional(),
  totalAmount: Joi.number().min(0).optional(),
}).or('customerName', 'userName');

const updateStatusSchema = Joi.object({
  status: Joi.string().valid('pending', 'ready', 'completed', 'done', 'Готово').required(),
  completedAt: Joi.string().isoDate().allow(null).optional(),
});

const extendTimerSchema = Joi.object({
  minutes: Joi.number().integer().min(1).max(30).default(5),
});

const validateCreateOrder = (req, res, next) => {
  const { error, value } = createOrderSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    return res.status(400).json({
      success: false,
      error: `Помилка валідації: ${error.details.map((d) => d.message).join(', ')}`,
    });
  }

  req.body = value;
  return next();
};

const validateUpdateStatus = (req, res, next) => {
  const { error, value } = updateStatusSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    return res.status(400).json({
      success: false,
      error: `Помилка валідації статусу: ${error.details.map((d) => d.message).join(', ')}`,
    });
  }

  req.body = value;
  return next();
};

const validateExtendTimer = (req, res, next) => {
  const { error, value } = extendTimerSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    return res.status(400).json({
      success: false,
      error: `Помилка валідації таймера: ${error.details.map((d) => d.message).join(', ')}`,
    });
  }

  req.body = value;
  return next();
};

module.exports = {
  validateCreateOrder,
  validateUpdateStatus,
  validateExtendTimer,
};
