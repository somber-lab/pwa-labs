import { useState } from 'react';
import type { NewsItem } from '../types';

interface Props {
  news: NewsItem[];
  unseen: Set<string>;
  onRead: (ids: string[]) => void;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export function NewsList({ news, unseen, onRead }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  if (news.length === 0) {
    return (
      <p className="empty">
        Todavía no hay noticias. Publica una desde la app de administración y aparecerá aquí sola.
      </p>
    );
  }

  const toggle = (item: NewsItem) => {
    const next = open === item.id ? null : item.id;
    setOpen(next);
    if (next) onRead([item.id]);
  };

  return (
    <ul className="news">
      {news.map((item) => (
        <li key={item.id} className={`news__item ${unseen.has(item.id) ? 'news__item--new' : ''}`}>
          <button type="button" className="news__head" onClick={() => toggle(item)} aria-expanded={open === item.id}>
            <div className="news__meta">
              <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
              {unseen.has(item.id) && <span className="news__badge">nueva</span>}
            </div>
            <h2 className="news__title">{item.title}</h2>
            <p className="news__summary">{item.summary}</p>
          </button>

          {open === item.id && <div className="news__body">{item.body}</div>}
        </li>
      ))}
    </ul>
  );
}
