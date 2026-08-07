import type { NewsItem } from '../types';

interface Props {
  news: NewsItem[];
  pending: Set<string>;
  editingId: string | null;
  onEdit: (item: NewsItem) => void;
  onRemove: (id: string) => void;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export function NewsAdminList({ news, pending, editingId, onEdit, onRemove }: Props) {
  if (news.length === 0) {
    return <p className="empty">Todavía no has publicado ninguna noticia.</p>;
  }

  return (
    <ul className="news">
      {news.map((item) => (
        <li key={item.id} className={`news__item ${editingId === item.id ? 'news__item--editing' : ''}`}>
          <div className="news__head news__head--static">
            <div className="news__meta">
              <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
              {pending.has(item.id) && (
                <span className="news__badge" title="Aún no ha llegado al servidor">
                  sin publicar
                </span>
              )}
            </div>
            <h3 className="news__title">{item.title}</h3>
            <p className="news__summary">{item.summary}</p>
          </div>

          <div className="news__actions">
            <button type="button" className="ghost" onClick={() => onEdit(item)}>
              Editar
            </button>
            <button type="button" className="ghost danger" onClick={() => onRemove(item.id)}>
              Borrar
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
