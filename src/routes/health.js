import express from 'express';

export const healthRouter = express.Router();

/**
 * GET /api/health
 * Basic health check
 */
healthRouter.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'appt-setter-backend',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    requestId: req.id,
  });
});

/**
 * GET /api/health/live
 * Kubernetes-style liveness probe
 */
healthRouter.get('/live', (req, res) => {
  res.status(200).send('alive');
});

/**
 * GET /api/health/ready
 * Kubernetes-style readiness probe
 */
healthRouter.get('/ready', (req, res) => {
  // Check dependencies here if needed
  res.status(200).json({
    ready: true,
  });
});
