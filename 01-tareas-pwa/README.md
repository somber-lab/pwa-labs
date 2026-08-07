# Tareas PWA — ejemplo para entender las Progressive Web Apps

Una lista de tareas mínima, montada para **ver funcionando** las cuatro cosas que
diferencian a una PWA de una web normal:

1. **Se instala** en el sistema como una app, con su icono y su ventana propia.
2. **Abre sin conexión**, porque un service worker guarda la app en caché.
3. **Acepta escrituras sin red**: las tareas creadas offline se guardan en una cola
   y se envían solas al recuperar la conexión.
4. **Recibe notificaciones push** enviadas por el servidor, aunque la pestaña esté cerrada.

Stack: React + Vite + TypeScript en el frontend, Node + Express + TypeScript en el backend,
todo en dos contenedores Docker.

---

## Arranque rápido

```bash
cd backend && npm install && npm run generate-vapid   # una sola vez
cp .env.example .env                                  # y pega ahí las dos claves
docker compose up --build
```

Puedes saltarte los dos primeros pasos, pero entonces el backend genera claves VAPID
nuevas en cada arranque y las suscripciones push existentes dejan de entregar. Ver
[Web Push](#web-push-quién-habla-con-quién).

Abre **http://localhost:8081**.

> `localhost` cuenta como *contexto seguro*, así que el service worker y las notificaciones
> funcionan sin HTTPS. En un dominio real sí haría falta certificado.
>
> Si el puerto 8081 te está ocupado, cámbialo en `docker compose.yml` (`8081:80`).

Para parar todo: `docker compose down`.

## Desarrollo sin Docker

```bash
# terminal 1
cd backend && npm install && npm run dev      # http://localhost:3000

# terminal 2
cd frontend && npm install && npm run dev     # http://localhost:5173
```

Vite hace de proxy de `/api` hacia el 3000. El service worker también está activo en
desarrollo (`devOptions.enabled`), así que se puede depurar el comportamiento offline.

## Probar desde el móvil (Android, por cable)

Por la IP de red (`http://192.168.x.x:8081`) la app carga, pero **no funciona nada de lo
interesante**: sin HTTPS no hay contexto seguro, y sin contexto seguro el navegador desactiva el
service worker, la instalación y las notificaciones. La forma más limpia de evitarlo, sin
certificados ni túneles a internet, es el reenvío de puertos por USB de `adb`.

**Preparar el teléfono**, una sola vez:

1. Ajustes → Información del teléfono → tocar 7 veces **Número de compilación**.
2. Ajustes → Opciones de desarrollador → activar **Depuración por USB**.
3. Conectar el cable y elegir el modo **Transferencia de archivos**, no «Solo carga»: en modo carga
   la depuración no se expone.
4. Aceptar en el móvil el diálogo *«¿Permitir depuración USB?»* marcando «Permitir siempre».

**Montar el túnel:**

```bash
adb devices              # debe listar el móvil como "device", no "unauthorized"
adb reverse tcp:8081 tcp:8081
```

Y abrir en el móvil **http://localhost:8081**.

El comando se lee de izquierda a derecha, del móvil al PC: *«en el **móvil**, escucha en el puerto
8081 y manda por el cable todo lo que llegue al puerto 8081 del **PC**»*. El primer puerto es el del
teléfono, el segundo el del ordenador; no tienen por qué coincidir. No lo confundas con
`adb forward`, que hace justo lo contrario.

La clave está en que el navegador del móvil ve la URL como `http://localhost`, y los navegadores
tratan `localhost` como **contexto seguro por definición**: el tráfico nunca sale del dispositivo,
así que no hay a quién proteger. Eso da service worker, instalación y push sin un solo certificado.

**Comandos útiles:**

```bash
adb reverse --list              # túneles activos
adb reverse --remove tcp:8081   # quitar uno
adb reverse --remove-all        # quitar todos
adb shell "curl -s -o /dev/null -w '%{http_code}' http://localhost:8081/api/health"   # comprobar desde el móvil
```

**Dos avisos:**

- El túnel **no sobrevive** a desconectar el cable, a reiniciar el móvil ni a que se reinicie el
  demonio de adb. Hay que volver a ejecutar `adb reverse`. Los contenedores de Docker sí pueden
  reiniciarse sin afectarlo.
- **El modo avión no corta este túnel**, porque va por USB. Para probar el comportamiento sin
  conexión de verdad hay que parar los contenedores desde el PC (`docker compose stop`), no poner el
  móvil en modo avión.

---

## Qué probar, paso a paso

### 1. Instalar la app
En Chrome o Edge aparece un icono de instalación en la barra de direcciones, y la propia
app muestra un banner «Puedes instalar esta app». Al instalarla se abre en ventana propia,
sin barra del navegador. En iOS es *Compartir → Añadir a pantalla de inicio* (Safari no
implementa el evento `beforeinstallprompt`).

Si el botón no aparece, mira **DevTools → Application → Manifest**: ahí se ve si falta algo.

### 2. Abrir sin conexión
Crea un par de tareas. Luego **DevTools → Application → Service Workers → marca *Offline***
y recarga. La app carga igual: el HTML, el JS y el CSS salen del precaché, y la lista de
tareas de la última respuesta guardada de `/api/tasks`.

> Ojo con el modo *Offline* del panel **Network**: ese solo corta la red de la página, no la
> del service worker, y las peticiones que salen del SW siguen llegando. Para una prueba
> honesta, usa el *Offline* del panel **Application** o simplemente para el backend:
> `docker compose stop backend`.

### 3. Escribir sin conexión
Con el backend parado, crea una tarea. Aparece en la lista con la etiqueta **«pendiente»** y
la cabecera muestra «1 cambio pendiente». La tarea está en IndexedDB, no en el servidor.

Levanta el backend (`docker compose start backend`) y recarga: la cola se vacía, la etiqueta
desaparece y `curl http://localhost:3000/api/tasks` muestra la tarea **una sola vez**.

### 4. Notificaciones push
Pulsa **Activar notificaciones** y acepta el permiso del navegador. Después, en cualquier
tarea, pulsa **Recordar en 10s** y cierra la pestaña. La notificación llega igualmente:
la envía el servidor y el navegador despierta al service worker para mostrarla.
El botón **Enviar prueba** hace lo mismo sin esperar.

### 5. Actualización de versión
Cambia cualquier texto de `frontend/src/App.tsx`, reconstruye con
`docker compose up --build -d frontend` y recarga. Sale el aviso *«Hay una versión nueva»*.
El service worker nuevo espera a que aceptes en vez de activarse solo, para no cortar lo que
estés haciendo.

### 6. Persistencia
`docker compose down && docker compose up` deja la lista vacía: el backend guarda todo en
memoria a propósito, para que el ejemplo no dependa de ninguna base de datos.

---

## Cómo funciona cada pieza

### El manifest hace la app instalable
`frontend/vite.config.ts` declara el `manifest` (nombre, `display: standalone`, colores e
iconos). El navegador solo ofrece instalar si el manifest es válido, hay un service worker
registrado y el origen es seguro.

Los iconos se generan por código con `frontend/scripts/make-icons.mjs`, que escribe los PNG
a mano con `zlib`, sin dependencias de imagen. Solo hay que reejecutarlo (`npm run icons`)
si cambia el diseño.

### El service worker hace la app offline
`frontend/src/sw.ts` es un service worker escrito a mano (por eso la config usa
`strategies: 'injectManifest'` y no el service worker autogenerado: necesitamos los eventos
`push`, `notificationclick` y `sync`). Hace cuatro cosas:

| Parte | Para qué |
|---|---|
| `precacheAndRoute(self.__WB_MANIFEST)` | guarda el JS/CSS/HTML del build; es lo que permite abrir sin red |
| `NetworkFirst` sobre `/api/tasks` | intenta la red y, si no hay, devuelve la última lista guardada |
| `push` + `notificationclick` | muestra la notificación y enfoca la app al pulsarla |
| `sync` (tag `outbox`) | Background Sync: vacía la cola al volver la conexión, incluso con la app cerrada |

### IndexedDB hace la app usable sin red
`frontend/src/db.ts` guarda dos almacenes:

- `tasks`: la copia local de la lista. **La UI siempre pinta desde aquí**, nunca directamente
  desde la respuesta del servidor. Por eso escribir se siente instantáneo, haya red o no.
- `outbox`: las peticiones HTTP pendientes de enviar, en orden.

`frontend/src/outbox.ts` las reproduce. Ese módulo lo importan **la página y el service
worker**, para que la lógica exista una sola vez; por eso ahí solo se usan `fetch` e
IndexedDB, que están disponibles en los dos contextos.

### La idempotencia evita duplicados
El **id de cada tarea lo genera el cliente** (`crypto.randomUUID`), no el servidor. Así
`POST /api/tasks` con un id que ya existe devuelve la tarea tal cual en vez de crear otra,
y reintentar una operación encolada es inofensivo. `DELETE` de un id inexistente responde
204 por el mismo motivo. Sin esto, cada reconexión duplicaría tareas.

### Web Push: quién habla con quién
1. El backend tiene un par de claves **VAPID**. La pública se la pide el navegador
   (`GET /api/push/public-key`).
2. El navegador se suscribe con esa clave y devuelve un `endpoint` del servicio de push de
   su fabricante (Google, Mozilla, Apple). La app lo registra en el backend.
3. Cuando el servidor quiere notificar, firma el mensaje con la clave privada y lo manda a
   ese endpoint. El servicio de push despierta al navegador, y el navegador al service worker.

El servidor **nunca habla directamente con el dispositivo**: siempre pasa por el servicio de
push del navegador. Por eso hacen falta las claves VAPID, que son lo que identifica al
servidor como emisor legítimo.

Hay dos cosas que se pierden al reiniciar el backend, y se resuelven de forma distinta:

- **Las claves VAPID.** Si no las defines en el `.env`, se genera un par nuevo en cada
  arranque y las suscripciones existentes quedan huérfanas: el navegador sigue creyendo que
  está suscrito, pero el servidor firma con otra identidad y el push no llega, **sin ningún
  error visible**. Por eso conviene fijarlas desde el principio.
- **La lista de suscripciones**, que vive en memoria como todo lo demás. Aquí no hace falta
  base de datos: la app reenvía su suscripción al servidor **cada vez que arranca**
  (`PushPanel.tsx`), así que se recupera sola. Es lo que hacen las PWA reales, porque la
  fuente de verdad es la suscripción que guarda el navegador, no la copia del servidor.

### Nginx y el error clásico al desplegar
`frontend/nginx.conf` sirve el build y hace de proxy de `/api` al contenedor del backend, así
que app y API comparten origen (sin CORS). Y sobre todo manda `Cache-Control: no-store` para
`sw.js` e `index.html`: **si el navegador cachea el service worker, la app se queda congelada
en una versión antigua y no hay forma de actualizarla**. Los assets con hash en el nombre sí
se cachean para siempre.

---

## API

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/health` | estado del servicio |
| `GET` | `/api/tasks` | listar tareas |
| `POST` | `/api/tasks` | crear (idempotente por `id` del cliente) |
| `PATCH` | `/api/tasks/:id` | cambiar `title` o `done` |
| `DELETE` | `/api/tasks/:id` | borrar (204 aunque no exista) |
| `POST` | `/api/tasks/:id/remind` | programar push en `delaySeconds` |
| `GET` | `/api/push/public-key` | clave pública VAPID |
| `POST` | `/api/push/subscribe` | registrar suscripción |
| `POST` | `/api/push/unsubscribe` | dar de baja por `endpoint` |
| `POST` | `/api/push/test` | notificación de prueba |

## Estructura

```
backend/src/     app.ts · index.ts · store.ts (memoria) · push.ts (VAPID) · routes/
frontend/src/    sw.ts (service worker) · db.ts (IndexedDB) · outbox.ts (cola)
                 push.ts (suscripción) · hooks/ · components/
frontend/nginx.conf   proxy /api + reglas de caché
docker-compose.yml    backend:3000 · frontend:8081
```

## Compatibilidad

| Función | Chrome / Edge | Firefox | Safari |
|---|---|---|---|
| Instalación con `beforeinstallprompt` | sí | no (instalación manual) | no (Añadir a pantalla de inicio) |
| Service worker y caché offline | sí | sí | sí |
| Web Push | sí | sí | sí (macOS 13+ / iOS 16.4+, solo si la app está instalada) |
| Background Sync | sí | no | no |

Donde no hay Background Sync, la cola se vacía igual: la app la reproduce al recibir el
evento `online`. Lo único que se pierde es la sincronización con la pestaña cerrada.
