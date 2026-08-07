interface Props {
  online: boolean;
  queued: number;
}

export function StatusBar({ online, queued }: Props) {
  return (
    <div className={`status ${online ? 'status--online' : 'status--offline'}`}>
      <span className="status__dot" aria-hidden="true" />
      <span>{online ? 'Conectado' : 'Sin conexión'}</span>
      {queued > 0 && (
        <span className="status__queue" title="Operaciones guardadas que se enviarán al recuperar la red">
          {queued} {queued === 1 ? 'cambio pendiente' : 'cambios pendientes'}
        </span>
      )}
    </div>
  );
}
