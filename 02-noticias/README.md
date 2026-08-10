# Noticias — dos PWA y un backend

Un sistema de noticias partido en dos aplicaciones que comparten servidor:

- **Administración** (`admin/`) — publica, edita y borra noticias. Se puede redactar sin conexión.
- **Lector** (`reader/`) — solo lee. Funciona sin conexión y **recibe una notificación cuando se
  publica algo nuevo**, aunque esté cerrado.
- **Backend** (`backend/`) — API REST con persistencia en **SQLite** sobre un volumen de Docker.

Al publicar una noticia en la primera, aparece en la segunda y salta la notificación. Ese es el
recorrido que demuestra el proyecto.

Stack: React + Vite + TypeScript en las dos webapps, Node + Express + TypeScript en el backend,
tres contenedores Docker.

---

## Arranque

```bash
cd backend && npm install && npm run generate-vapid   # una sola vez
cp .env.example .env                                  # y pega ahí las dos claves
docker compose up --build
```

| Aplicación | URL |
|---|---|
| Administración | http://localhost:19082 |
| Lector | http://localhost:19083 |
| API (solo para inspeccionar con curl) | http://localhost:3100 |

`localhost` cuenta como contexto seguro, así que el service worker y las notificaciones funcionan
sin HTTPS.

**Genera las claves VAPID antes de nada.** Si las dejas vacías, el backend crea un par nuevo en
cada arranque; las suscripciones siguen guardadas en SQLite pero dejan de servir, y el push falla
sin ningún error visible. Es el fallo más desagradable de depurar de todo esto.

## Probar desde el móvil (Android, por cable)

Por la IP de red no sirve: sin HTTPS no hay contexto seguro, y sin él el navegador desactiva el
service worker, la instalación y las notificaciones. Con `adb` se resuelve sin certificados.

Requisitos en el teléfono, una sola vez: activar **Opciones de desarrollador** (7 toques en
*Número de compilación*), activar **Depuración por USB**, conectar el cable en modo **Transferencia
de archivos** —no «Solo carga»— y aceptar el diálogo de autorización.

```bash
adb devices                        # debe listar el móvil como "device"
adb reverse tcp:19082 tcp:19082    # administración
adb reverse tcp:19083 tcp:19083    # lector
```

Y en el móvil, **http://localhost:19082** y **http://localhost:19083**. Se lee del móvil al PC: *«en el
teléfono escucha en este puerto y manda por el cable lo que llegue al mismo puerto del PC»*. Como el
navegador ve `localhost`, lo trata como contexto seguro y todo funciona.

```bash
adb reverse --list              # túneles activos
adb reverse --remove-all        # quitarlos
```

**Los dos túneles son imprescindibles.** Si abres una de las apps por la IP de red, esa quedará sin
service worker: en el lector eso significa **sin suscripción push y sin notificaciones**; en
administración, sin instalación y sin cola offline. Comprueba en los logs de Nginx desde qué origen
entra el móvil si algo no funciona.

**El túnel no sobrevive** a desconectar el cable ni a reiniciar el móvil; hay que volver a
ejecutarlo. Y **el modo avión no lo corta**, porque va por USB: para probar sin conexión de verdad,
para los contenedores desde el PC.

## Desplegar en otra máquina, detrás de un proxy inverso

Las imágenes se publican solas en GitHub Packages cada vez que cambia algo de `02-noticias/`.
Son **públicas**: no hace falta `docker login`.

```
ghcr.io/somber-lab/pwa-labs/noticias-backend:latest
ghcr.io/somber-lab/pwa-labs/noticias-admin:latest
ghcr.io/somber-lab/pwa-labs/noticias-reader:latest
```

En la máquina de destino solo hacen falta dos ficheros: `docker-compose.ghcr.yml` y un `.env`.

```bash
curl -O https://raw.githubusercontent.com/somber-lab/pwa-labs/main/02-noticias/docker-compose.ghcr.yml

# Generar claves VAPID propias para ese entorno. No reutilices las de otro:
docker run --rm node:22-alpine sh -c \
  "npm i -s web-push >/dev/null 2>&1 && node -e \"const k=require('web-push').generateVAPIDKeys();\
   console.log('VAPID_PUBLIC_KEY='+k.publicKey);console.log('VAPID_PRIVATE_KEY='+k.privateKey)\"" > .env
echo "VAPID_SUBJECT=mailto:tu@dominio.com" >> .env

docker compose -f docker-compose.ghcr.yml pull
docker compose -f docker-compose.ghcr.yml up -d
```

El backend **no se expone al host**: cada webapp lo alcanza por la red interna de Docker a través de
su propio Nginx. Las dos webapps publican 19082 y 19083 en el host (configurables con `ADMIN_PORT` y
`READER_PORT`), sin TLS: quien publica hacia fuera con certificado es el proxy inverso. Si el proxy
corre en el propio host, ata los puertos a la loopback (`- '127.0.0.1:19082:80'`) y no quedarán
visibles ni dentro de la LAN.

### Si tu proxy inverso corre en un contenedor

Entonces `127.0.0.1` no le sirve: desde dentro de su contenedor, esa dirección es él mismo. Puede
llegar por la IP del host, pero eso obliga a publicar los puertos en todas las interfaces. Más limpio
es unirlos por una red de Docker compartida y olvidarse de los puertos del host:

```yaml
# en docker-compose.ghcr.yml: quitar los `ports` de admin y reader, y añadir
networks:
  default:
  proxy:
    external: true      # la red donde ya vive tu proxy
```

Con `proxy` añadida a `admin` y `reader`, el proxy los alcanza por nombre de servicio
(`http://noticias-admin:80` y `http://noticias-reader:80`) sin abrir un solo puerto en el host.

### Lo que tiene que cumplir el proxy

**Certificado válido en los dos dominios.** Sin HTTPS de verdad no hay contexto seguro, y sin él el
navegador desactiva el service worker, la instalación y las notificaciones. Un certificado
autofirmado no vale: el registro del service worker falla.

**No cachear `sw.js` ni `index.html`.** El Nginx interno ya manda `no-store`, pero si tu proxy tiene
caché propia y la ignora, la app se queda congelada en una versión antigua sin forma de actualizarla.
Es el error clásico, y ahora hay dos capas donde puede pasar.

**Un dominio por app.** Por ejemplo `noticias.tudominio.com` para el lector y
`admin-noticias.tudominio.com` para administración. Cada uno pasa entero al contenedor
correspondiente, `/api` incluido: no separes la API en otro dominio, porque las apps la llaman con
rutas relativas y perderías el mismo origen.

Son dos orígenes distintos, así que tendrán service workers y suscripciones push independientes.
Aquí eso es lo correcto: solo el lector se suscribe.

## Desarrollo sin Docker

```bash
cd backend && npm run dev    # :3100
cd admin   && npm run dev    # :5175
cd reader  && npm run dev    # :5174
```

Cada Vite hace de proxy de `/api` al 3100.

---

## El recorrido completo, paso a paso

1. Abre el **lector** y pulsa *Activar notificaciones*. El navegador crea una suscripción con la
   clave VAPID pública del servidor y la app la registra en `POST /api/push/subscribe`. Se guarda
   en la tabla `subscriptions` de SQLite.
2. En **administración**, escribe una noticia y pulsa *Publicar*. La app le pone un `id` con
   `crypto.randomUUID()`, la guarda en su IndexedDB y encola la petición.
3. El backend recibe `POST /api/news`, inserta la fila y —**solo si la ha insertado de verdad**—
   manda un push a todas las suscripciones.
4. El servicio de push del navegador despierta al service worker del lector. Este muestra la
   notificación y, de paso, avisa a las pestañas abiertas para que recarguen la lista.
5. Si no había ninguna pestaña abierta, no pasa nada: la notificación sale igual y los datos se
   piden al abrir la app.

## Qué probar

**Publicar y recibir.** Ten el lector abierto en una ventana y publica desde administración. La
noticia aparece en la lista marcada como «nueva» sin recargar nada, y llega la notificación.

**Con el lector cerrado.** Cierra la pestaña del lector del todo y publica. La notificación llega
igualmente; al pulsarla se abre la app. En un PC hace falta que el navegador siga abierto, aunque
sea minimizado; en Android funciona con la app cerrada porque el sistema despierta a Chrome.

**Leer sin conexión.** Con el lector abierto, para los contenedores (`docker compose stop`) y
recarga: las noticias siguen ahí, servidas por el service worker desde su caché.

**Publicar sin conexión.** Con el backend parado, escribe una noticia en administración. Queda
marcada como **«sin publicar»** y el contador de la cabecera sube. Levanta el backend y recarga:
se publica sola, una sola vez, y los lectores reciben su aviso entonces.

**Persistencia.** `docker compose down` y `docker compose up`: las noticias siguen ahí. Los
contenedores se destruyen, el volumen no. Para empezar de cero: `docker compose down -v`.

---

## Decisiones que merece la pena entender

### SQLite sin dependencias

`backend/src/db.ts` usa **`node:sqlite`**, el módulo que Node trae de serie desde la 22.5. No hay
que compilar nada nativo ni instalar ninguna librería. El precio es arrancar con
`--experimental-sqlite`, que verás en los `scripts` del `package.json` y en el `CMD` del Dockerfile.

La base de datos está en un volumen (`news-data:/data`). El Dockerfile crea `/data` y se lo asigna
al usuario `node` **antes** de declarar el volumen: Docker copia esos permisos al crear el volumen,
y sin ese paso el proceso arrancaría sin poder escribir.

### Cuándo se notifica

| Acción | ¿Notifica? | Texto |
|---|---|---|
| Publicar | sí, si la fila se inserta de verdad | «Noticia nueva» |
| Editar | sí, si el contenido cambia de verdad | «Noticia actualizada» |
| Borrar | no | — |

Las dos ediciones comparten el `tag` de la noticia, así que el navegador **sustituye** el aviso
anterior de esa misma noticia en lugar de apilar otro: corregirla tres veces deja un aviso, no tres.

No existe el push silencioso: el permiso se concede con `userVisibleOnly: true`, así que todo push
obliga a mostrar una notificación. No se puede usar solo para refrescar la lista sin molestar.

### El id lo genera el cliente, y por qué importa aquí más que nunca

`POST /api/news` usa `ON CONFLICT(id) DO NOTHING` y mira `changes` para saber si insertó algo.
Reenviar una publicación encolada no crea una noticia duplicada **ni vuelve a notificar a los
lectores**. Sin esto, una reconexión con dos reintentos en vuelo —la página y el Background Sync
pueden vaciar la cola a la vez— dispararía notificaciones repetidas de la misma noticia.

La edición necesita su propia protección, porque ahí el truco del `id` no sirve: un `UPDATE` de
SQLite informa de una fila afectada aunque escriba exactamente los mismos valores. Por eso
`newsRepo.update()` compara el contenido antes y después y devuelve `changed: false` cuando todo
queda igual. Un `PATCH` repetido responde 200 y no notifica a nadie.

### Cada app tiene el service worker que necesita

Los dos usan `strategies: 'injectManifest'`, porque el service worker autogenerado no permite
manejar eventos propios. Pero escuchan cosas distintas:

| | Administración | Lector |
|---|---|---|
| Precaché de la app | sí | sí |
| `NetworkFirst` sobre `/api/news` | sí | sí |
| `sync` (Background Sync) para vaciar la cola | **sí** | no escribe, no le hace falta |
| `push` + `notificationclick` | no | **sí** |

### La actualización en vivo va montada sobre el push

Cuando llega el push, el service worker del lector hace dos cosas antes de mostrar la notificación:
avisa por `postMessage` a las pestañas abiertas y luego llama a `showNotification`. Ese aviso es lo
que hace que la lista se actualice sola.

Como eso depende del permiso de notificaciones, hay una red de seguridad: si el permiso no está
concedido, el lector consulta el servidor cada 30 segundos mientras la pestaña esté visible. También
refresca al volver a la pestaña y al recuperar la conexión.

Un detalle que costó un fallo: los manejadores de eventos **no** pueden ser la función `refresh`
directamente, porque recibirían el `Event` como primer argumento y este es truthy — la primera
recarga habría marcado todas las noticias como leídas.

### Qué es «nuevo» para el lector

Se guarda en IndexedDB la lista de ids ya vistos. En la primera visita se marca todo como visto:
alguien que acaba de instalar la app no se ha perdido nada, y no tendría sentido enseñarle veinte
noticias en negrita.

---

## API

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/health` | estado y número de suscriptores |
| `GET` | `/api/news` | listar, de la más reciente a la más antigua |
| `GET` | `/api/news/:id` | una noticia |
| `POST` | `/api/news` | publicar (idempotente por `id`) **y notificar** |
| `PATCH` | `/api/news/:id` | editar `title`, `summary` o `body` **y notificar si algo cambia** |
| `DELETE` | `/api/news/:id` | borrar (204 aunque no exista) |
| `GET` | `/api/push/public-key` | clave pública VAPID |
| `POST` | `/api/push/subscribe` | registrar un lector |
| `POST` | `/api/push/unsubscribe` | dar de baja por `endpoint` |
| `POST` | `/api/push/test` | notificación de prueba |

## Estructura

```
backend/src/   db.ts (SQLite) · push.ts (VAPID) · routes/{news,push}.ts
admin/src/     sw.ts (Background Sync) · db.ts + outbox.ts (cola) · hooks/useAdminNews.ts
reader/src/    sw.ts (push) · db.ts (caché + vistos) · hooks/useNews.ts
docker-compose.yml   backend:3100 · admin:19082 · reader:19083 · volumen news-data
```

Los iconos de cada app se generan por código con `npm run icons` (`scripts/make-icons.mjs`), sin
dependencias de imagen: azul con líneas de periódico para el lector, ámbar con un signo más para
administración.
