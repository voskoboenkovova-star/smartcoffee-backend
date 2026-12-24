const fs = require('fs');
const path = require('path');
const { pool } = require('../db/pool');

const PICKUP_WINDOW_MS = 15 * 60 * 1000;
const EARLY_READY_BUFFER_MS = 3 * 60 * 1000;
const ORDERS_FILE = path.join(__dirname, '../data/orders.json');

const normalizeStatus = (status) => {
  if (status === 'Готово' || status === 'done' || status === 'ready') return 'ready';
  if (status === 'completed') return 'completed';
  return 'pending';
};

const rowToOrder = (row) => {
  const payload = row.payload || {};
  return {
    ...payload,
    id: row.id,
    status: row.status,
    orderType: row.order_type,
    scheduledFor: row.scheduled_for ? new Date(row.scheduled_for).toISOString() : null,
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    timerExpireAt: row.timer_expire_at ? new Date(row.timer_expire_at).toISOString() : null,
    extendedCount: Number(row.extended_count || 0),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : payload.createdAt,
  };
};

async function importLegacyOrdersIfEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM orders');
  if (rows[0].cnt > 0 || !fs.existsSync(ORDERS_FILE)) return;

  try {
    const raw = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
    const list = Array.isArray(raw.orders) ? raw.orders : [];
    for (const item of [...list].reverse()) {
      const payload = { ...item };
      delete payload.id;
      await pool.query(
        `INSERT INTO orders (payload, status, order_type, scheduled_for, completed_at, timer_expire_at, extended_count, created_at)
         VALUES ($1::jsonb, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()))`,
        [
          JSON.stringify(payload),
          normalizeStatus(item.status),
          item.orderType === 'scheduled' ? 'scheduled' : 'now',
          item.scheduledFor || null,
          item.completedAt || null,
          item.timerExpireAt || null,
          Number(item.extendedCount || 0),
          item.createdAt || null,
        ]
      );
    }
  } catch {
    // игнорируем повреждённый legacy-файл
  }
}

const getAllOrders = async () => {
  const { rows } = await pool.query('SELECT * FROM orders ORDER BY id DESC');
  return rows.map(rowToOrder);
};

const createNewOrder = async (orderData, io) => {
  const clientName = (orderData.customerName || orderData.userName || '').trim();
  if (!clientName) {
    throw new Error("Ім'я замовника обов'язкове");
  }

  if (!Array.isArray(orderData.items) || orderData.items.length === 0) {
    throw new Error('Замовлення повинно містити хоча б один товар');
  }

  const calculatedTotal =
    orderData.totalPrice ??
    orderData.totalAmount ??
    orderData.items.reduce(
      (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
      0
    );

  const isScheduled =
    orderData.orderType === 'scheduled' && Boolean(orderData.scheduledFor);

  const payload = {
    userId: orderData.userId ?? null,
    customerName: clientName,
    userName: clientName,
    items: orderData.items,
    totalPrice: calculatedTotal,
    totalAmount: calculatedTotal,
    orderType: isScheduled ? 'scheduled' : 'now',
    scheduledFor: isScheduled ? orderData.scheduledFor : null,
    pickUpTime: isScheduled ? orderData.scheduledFor : 'На зараз',
    paymentMethod: orderData.paymentMethod || 'card',
    comment: orderData.comment || '',
    status: 'pending',
    statusText: 'Прийнято',
    createdAt: new Date().toISOString(),
    createdAtTimestamp: Date.now(),
    completedAt: null,
    timerExpireAt: null,
    extendedCount: 0,
  };

  const { rows } = await pool.query(
    `INSERT INTO orders (payload, status, order_type, scheduled_for)
     VALUES ($1::jsonb, 'pending', $2, $3)
     RETURNING *`,
    [JSON.stringify(payload), isScheduled ? 'scheduled' : 'now', isScheduled ? orderData.scheduledFor : null]
  );

  const newOrder = rowToOrder(rows[0]);

  if (io) {
    io.emit('new_order_to_kds', newOrder);
    io.emit('order_created', newOrder);
  }

  return newOrder;
};

const updateStatus = async (orderId, rawStatus, providedCompletedAt, io) => {
  const { rows } = await pool.query('SELECT * FROM orders WHERE id = $1', [Number(orderId)]);
  if (rows.length === 0) {
    throw new Error('Замовлення не знайдено');
  }

  const current = rowToOrder(rows[0]);
  const status = normalizeStatus(rawStatus);

  if (
    (status === 'ready' || status === 'completed') &&
    current.orderType === 'scheduled' &&
    current.scheduledFor
  ) {
    const scheduledMs = new Date(current.scheduledFor).getTime();
    if (!Number.isNaN(scheduledMs)) {
      const earliestReadyMs = scheduledMs - EARLY_READY_BUFFER_MS;
      const now = Date.now();
      if (now < earliestReadyMs) {
        const diffMins = Math.ceil((earliestReadyMs - now) / 60000);
        throw new Error(
          `Зарано позначати як готове: для відкладеного замовлення це можна зробити не раніше ніж за 3 хв до запланованого часу (через ~${diffMins} хв).`
        );
      }
    }
  }

  let completedAt = current.completedAt;
  let timerExpireAt = current.timerExpireAt;
  let statusText = 'Прийнято';

  if (status === 'ready') {
    completedAt = providedCompletedAt || new Date().toISOString();
    timerExpireAt = new Date(new Date(completedAt).getTime() + PICKUP_WINDOW_MS).toISOString();
    statusText = 'Готово';
  } else if (status === 'completed') {
    statusText = 'Завершено';
  }

  const updatedPayload = { ...current.payload, status, statusText, completedAt, timerExpireAt };

  const { rows: updatedRows } = await pool.query(
    `UPDATE orders
     SET status = $1,
         completed_at = $2,
         timer_expire_at = $3,
         payload = $4::jsonb
     WHERE id = $5
     RETURNING *`,
    [status, completedAt, timerExpireAt, JSON.stringify(updatedPayload), Number(orderId)]
  );

  const order = rowToOrder(updatedRows[0]);

  if (io) {
    io.emit('order_status_changed', order);
    io.emit('update_order_status', order);
  }

  return order;
};

const extendOrderTimer = async (orderId, minutes = 5, io) => {
  const { rows } = await pool.query('SELECT * FROM orders WHERE id = $1', [Number(orderId)]);
  if (rows.length === 0) {
    throw new Error('Замовлення не знайдено');
  }

  const current = rowToOrder(rows[0]);
  const baseTime = current.timerExpireAt
    ? Math.max(new Date(current.timerExpireAt).getTime(), Date.now())
    : Date.now() + PICKUP_WINDOW_MS;

  const newExpireAt = new Date(baseTime + minutes * 60 * 1000).toISOString();
  const nextExtendedCount = (current.extendedCount || 0) + 1;

  const { rows: updatedRows } = await pool.query(
    `UPDATE orders
     SET timer_expire_at = $1,
         extended_count = $2,
         payload = jsonb_set(
           jsonb_set(payload, '{timerExpireAt}', to_jsonb($1::text)),
           '{extendedCount}',
           to_jsonb($2::int)
         )
     WHERE id = $3
     RETURNING *`,
    [newExpireAt, nextExtendedCount, Number(orderId)]
  );

  const order = rowToOrder(updatedRows[0]);

  if (io) {
    io.emit('order_timer_extended', order);
    io.emit('order_status_changed', order);
  }

  return order;
};

module.exports = {
  importLegacyOrdersIfEmpty,
  getAllOrders,
  createNewOrder,
  updateStatus,
  extendOrderTimer,
};
