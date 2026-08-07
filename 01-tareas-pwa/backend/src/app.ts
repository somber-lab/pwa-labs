import cors from 'cors';
import express from 'express';
import { pushRouter } from './routes/push.js';
import { tasksRouter } from './routes/tasks.js';

export function createApp() {
  const app = express();

  // En Docker, Nginx sirve el frontend y hace de proxy a /api: mismo origen, sin CORS.
  // CORS solo hace falta en desarrollo local si se ataca al backend desde otro puerto.
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.use('/api/tasks', tasksRouter);
  app.use('/api/push', pushRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada.' });
  });

  return app;
}
