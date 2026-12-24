const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');

const logger = require('./logger');
const { initDatabase } = require('./db/pool');
const { authRouter, seedDefaultStaff } = require('./routes/authRoutes');
const { importLegacyOrdersIfEmpty } = require('./services/orderService');
const menuRoutes = require('./routes/menuRoutes');
const orderRoutes = require('./routes/orderRoutes');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

app.set('io', io);
app.set('socketio', io);

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Логування кожного вхідного запиту (без PII, паролів і токенів)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info('http_request', {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
      ip: req.ip,
    });
  });
  next();
});

app.use((req, res, next) => {
  req.io = io;
  next();
});

// API Routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/menu', menuRoutes);
app.use('/api/v1/orders', orderRoutes);

// Роздача статичних файлів з папки public
app.use(express.static(path.join(__dirname, '../public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Централізований обробник помилок (після всіх роутів)
app.use((err, req, res, next) => {
  logger.error('unhandled_error', {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    message: err.message,
    stack: err.stack,
  });

  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: 'Internal Server Error' });
});

io.on('connection', (socket) => {
  logger.info('socket_connected', { socketId: socket.id });

  socket.on('disconnect', () => {
    logger.info('socket_disconnected', { socketId: socket.id });
  });
});

const PORT = process.env.PORT || 5000;

(async () => {
  try {
    await initDatabase();
    await seedDefaultStaff();
    await importLegacyOrdersIfEmpty();

    server.listen(PORT, () => {
      logger.info('server_started', { port: PORT, url: `http://localhost:${PORT}` });
    });
  } catch (err) {
    logger.error('server_init_failed', { message: err.message, stack: err.stack });
    process.exit(1);
  }
})();
