import { useEffect, useState, type FormEvent } from 'react';
import type { NewsItem } from '../types';

interface Draft {
  title: string;
  summary: string;
  body: string;
}

interface Props {
  editing: NewsItem | null;
  onSubmit: (draft: Draft) => Promise<void>;
  onCancel: () => void;
}

const EMPTY: Draft = { title: '', summary: '', body: '' };

export function NewsForm({ editing, onSubmit, onCancel }: Props) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(editing ? { title: editing.title, summary: editing.summary, body: editing.body } : EMPTY);
  }, [editing]);

  const valid = draft.title.trim().length > 0 && draft.body.trim().length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;

    setBusy(true);
    try {
      await onSubmit(draft);
      setDraft(EMPTY);
    } finally {
      setBusy(false);
    }
  };

  const update = (field: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((previous) => ({ ...previous, [field]: event.target.value }));

  return (
    <form className="editor" onSubmit={submit}>
      <h2>{editing ? 'Editar noticia' : 'Nueva noticia'}</h2>

      <label>
        Titular
        <input type="text" value={draft.title} onChange={update('title')} maxLength={160} required />
      </label>

      <label>
        Entradilla <span className="editor__hint">(opcional, se genera del cuerpo si la dejas vacía)</span>
        <input type="text" value={draft.summary} onChange={update('summary')} maxLength={300} />
      </label>

      <label>
        Cuerpo
        <textarea value={draft.body} onChange={update('body')} rows={6} maxLength={20000} required />
      </label>

      <div className="editor__actions">
        <button type="submit" disabled={!valid || busy}>
          {editing ? 'Guardar cambios' : 'Publicar'}
        </button>
        {editing && (
          <button type="button" className="ghost" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>

      {!editing && (
        <p className="editor__note">
          Puedes publicar sin conexión: la noticia se guarda y se envía sola al recuperar la red.
        </p>
      )}
    </form>
  );
}
