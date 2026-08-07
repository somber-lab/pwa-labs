import { Router } from 'express';
import { newsRepo } from '../db.js';
import { notifyReaders } from '../push.js';

export const newsRouter = Router();

const LIMITS = { title: 160, summary: 300, body: 20000 };

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, max);
};

newsRouter.get('/', (_req, res) => {
  res.json(newsRepo.list());
});

newsRouter.get('/:id', (req, res) => {
  const item = newsRepo.get(req.params.id);
  if (!item) {
    res.status(404).json({ error: 'La noticia no existe.' });
    return;
  }
  res.json(item);
});

/**
 * Publicar. El id lo trae el cliente, así que reenviar esta petición desde la
 * cola offline del administrador no duplica la noticia ni vuelve a notificar:
 * el push solo sale cuando la fila se ha insertado de verdad.
 */
newsRouter.post('/', (req, res) => {
  const { id, title, summary, body, publishedAt } = req.body ?? {};

  if (typeof id !== 'string' || id.length === 0 || id.length > 100) {
    res.status(400).json({ error: 'Se requiere un `id` generado por el cliente.' });
    return;
  }

  const cleanTitle = text(title, LIMITS.title);
  const cleanBody = text(body, LIMITS.body);
  if (!cleanTitle || !cleanBody) {
    res.status(400).json({ error: 'Se requieren `title` y `body` no vacíos.' });
    return;
  }

  const { news, created } = newsRepo.create({
    id,
    title: cleanTitle,
    summary: text(summary, LIMITS.summary) ?? cleanBody.slice(0, 140),
    body: cleanBody,
    publishedAt: typeof publishedAt === 'string' ? publishedAt : new Date().toISOString(),
  });

  if (created) {
    void notifyReaders({
      title: 'Noticia nueva',
      body: news.title,
      url: `/?noticia=${news.id}`,
      tag: `news-${news.id}`,
      newsId: news.id,
    });
  }

  res.status(created ? 201 : 200).json(news);
});

/**
 * Editar. Notifica igual que el alta, pero solo si el contenido cambia de verdad:
 * así reenviar la petición desde la cola offline no vuelve a sonar en el móvil
 * de todos los lectores.
 *
 * Se reutiliza el `tag` de la noticia a propósito. El navegador sustituye la
 * notificación anterior de esa misma noticia en lugar de apilar otra, así que
 * editar tres veces deja un aviso, no tres.
 */
newsRouter.patch('/:id', (req, res) => {
  const { title, summary, body } = req.body ?? {};

  const result = newsRepo.update(req.params.id, {
    ...(title !== undefined ? { title: text(title, LIMITS.title) ?? undefined } : {}),
    ...(summary !== undefined ? { summary: text(summary, LIMITS.summary) ?? undefined } : {}),
    ...(body !== undefined ? { body: text(body, LIMITS.body) ?? undefined } : {}),
  });

  if (!result) {
    res.status(404).json({ error: 'La noticia no existe.' });
    return;
  }

  if (result.changed) {
    void notifyReaders({
      title: 'Noticia actualizada',
      body: result.news.title,
      url: `/?noticia=${result.news.id}`,
      tag: `news-${result.news.id}`,
      newsId: result.news.id,
    });
  }

  res.json(result.news);
});

/** 204 aunque no exista: la cola offline puede reintentar sin bloquearse. */
newsRouter.delete('/:id', (req, res) => {
  newsRepo.remove(req.params.id);
  res.status(204).end();
});
