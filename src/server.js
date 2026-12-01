import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import pino from 'pino';
import { fileURLToPath } from 'url';
import path from 'path';

// Routes
import { chatRouter } from './routes/chat.js';
import { crmRouter } from './routes/crm.js';
import { healthRouter } from './routes/health.js';

// Utils
import { errorHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const logger = pino({
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true,
    },
  },
});

const app = express();
const PORT = process.env.PORT || 3000;

// === MIDDLEWARE ===
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000', 'http://localhost:3001', 'https://mnlakehomesandcabins.com', 'https://appt-setter.vercel.app'],
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Add request ID to all logs
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || uuidv4();
  res.setHeader('x-request-id', req.id);
  
  logger.info({
    type: 'http_request',
    method: req.method,
    path: req.path,
    id: req.id,
  });
  
  next();
});

// === ROUTES ===
app.use('/api/health', healthRouter);
app.use('/api/chat', chatRouter);
app.use('/api/crm', crmRouter);

// === 404 Handler ===
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path,
    method: req.method,
    id: req.id,
  });
});

// === ERROR HANDLER ===
app.use(errorHandler);

// === START SERVER ===
app.listen(PORT, () => {
  logger.info(`🚀 Appt Setter Backend running on port ${PORT}`);
  logger.info(`📡 API endpoints:`);
  logger.info(`  - POST /api/chat (lead qualification)`);
  logger.info(`  - POST /api/crm/hubspot/sync (HubSpot integration)`);
  logger.info(`  - GET /api/health (health check)`);
});

export default app;
