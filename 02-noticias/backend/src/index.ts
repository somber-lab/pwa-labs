import { createApp } from './app.js';
import { closeDb } from './db.js';

const port = Number(process.env.PORT ?? 3100);

const server = createApp().listen(port, () => {
  console.log(`[backend] Escuchando en http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`[backend] ${signal} recibido, cerrando.`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  });
}
