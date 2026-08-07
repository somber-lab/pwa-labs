import { useState, type FormEvent } from 'react';

interface Props {
  onAdd: (title: string) => Promise<void>;
}

export function TaskForm({ onAdd }: Props) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = title.trim();
    if (!value || busy) return;

    setBusy(true);
    setTitle(''); // se limpia ya: la escritura es local y no puede fallar
    try {
      await onAdd(value);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="task-form" onSubmit={submit}>
      <input
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Nueva tarea (prueba también sin conexión)"
        maxLength={200}
        aria-label="Título de la tarea"
      />
      <button type="submit" disabled={!title.trim() || busy}>
        Añadir
      </button>
    </form>
  );
}
