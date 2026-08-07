import cors from 'cors';
import express from 'express';
import { subscriptionRepo } from './db.js';
import { newsRouter } from './routes/news.js';
import { pushRouter } from './routes/push.js';

export function createApp() {
  const app = express();

  // Las dos webapps se sirven desde puertos distintos, así que en desarrollo son
  // orígenes distintos. En Docker cada Nginx hace de proxy a /api y comparten origen.
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime(), subscribers: subscriptionRepo.count() });
  });

  app.use('/api/news', newsRouter);
  app.use('/api/push', pushRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada.' });
  });

  return app;
}
