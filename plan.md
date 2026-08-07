# Prompt: sistema de noticias con dos PWA sobre Azure

> **Cómo usar este documento.** Está escrito para pegarlo entero como prompt inicial en un
> workspace vacío. Es autocontenido: no depende de ningún código previo. Las decisiones técnicas
> ya están tomadas — no hace falta volver a debatirlas, solo ejecutarlas. La sección
> **Trampas conocidas** es la parte más valiosa: son fallos ya sufridos y resueltos en un
> prototipo anterior, y evitarlos de entrada ahorra días.

---

## 1. Qué hay que construir

Un sistema de noticias partido en dos aplicaciones web que comparten un backend:

- **Administración** — publicar, editar y borrar noticias. PWA instalable, permite redactar sin
  conexión y publica sola al recuperar la red.
- **Lector** — solo lectura. PWA instalable, funciona sin conexión, y **recibe una notificación del
  sistema cuando se publica o se edita una noticia**, aunque esté cerrada. Si está abierta, la lista
  se actualiza en vivo sin recargar.
- **Backend** — API REST con persistencia real, envío de notificaciones y difusión de eventos en
  tiempo real.

El recorrido que define el proyecto: *publico en la primera → aparece en la segunda → suena el
móvil*.

## 2. Stack

| Capa | Tecnología | Servicio Azure |
|---|---|---|
| Las dos webapps | React + Vite + TypeScript, `vite-plugin-pwa` en modo `injectManifest` | 2 × **Azure Static Web Apps** |
| Backend | Node 22 + TypeScript + Express, contenedor Docker | **Azure Container Apps** |
| Base de datos | Azure SQL (driver `mssql`) | **Azure SQL Database**, capa *serverless* con auto-pausa |
| Notificaciones | `web-push` propio con claves VAPID | — (secretos en **Key Vault**) |
| Tiempo real | WebSocket gestionado | **Azure Web PubSub**, modo serverless |
| Imágenes | — | **Azure Container Registry** |
| Telemetría | — | **Application Insights** |
| Infraestructura | **Bicep** | — |
| CI/CD | **GitHub Actions** | — |

Alternativas descartadas, para no reabrirlas: Cosmos DB serverless sería válido si se prefiere
NoSQL; Azure Notification Hubs solo compensa al repartir a cientos de miles de suscriptores o al
tener también apps nativas; SignalR Service hace lo mismo que Web PubSub pero encaja mejor con
backends .NET.

## 3. Estructura del repositorio

```
/
├── infra/                    Bicep: main.bicep + módulos por servicio
├── backend/                  API en contenedor
│   ├── Dockerfile
│   └── src/
│       ├── index.ts app.ts
│       ├── db/               conexión, esquema y repositorios
│       ├── push.ts           VAPID y envío
│       ├── realtime.ts       publicación en Web PubSub
│       └── routes/           news.ts, push.ts, realtime.ts
├── admin/                    PWA de administración
├── reader/                   PWA de lectura
├── .github/workflows/        despliegue de infra, backend y las dos webapps
├── docker-compose.yml        entorno local completo
└── README.md
```

Cada webapp es un proyecto Vite independiente con su propio `package.json`. No montar monorepo con
workspaces compartidos: la duplicación real entre ambas es pequeña y la independencia simplifica
tanto el build de cada Static Web App como el despliegue por separado.

## 4. Modelo de datos

```sql
CREATE TABLE news (
  id            NVARCHAR(100)  PRIMARY KEY,   -- lo genera el CLIENTE
  title         NVARCHAR(200)  NOT NULL,
  summary       NVARCHAR(400)  NOT NULL,
  body          NVARCHAR(MAX)  NOT NULL,
  published_at  DATETIME2      NOT NULL,
  updated_at    DATETIME2      NOT NULL
);
CREATE INDEX idx_news_published ON news (published_at DESC);

CREATE TABLE subscriptions (
  endpoint    NVARCHAR(500) PRIMARY KEY,
  p256dh      NVARCHAR(200) NOT NULL,
  auth        NVARCHAR(100) NOT NULL,
  created_at  DATETIME2     NOT NULL
);
```

El esquema se crea con un script idempotente al arrancar el backend. No hace falta framework de
migraciones para dos tablas.

## 5. Contrato de la API

| Método | Ruta | Comportamiento |
|---|---|---|
| `GET` | `/api/health` | estado, versión y número de suscriptores |
| `GET` | `/api/news` | listado, de la más reciente a la más antigua |
| `GET` | `/api/news/:id` | una noticia |
| `POST` | `/api/news` | publicar. **Idempotente por `id`.** Notifica y difunde *solo si inserta* |
| `PATCH` | `/api/news/:id` | editar. Notifica y difunde *solo si el contenido cambia* |
| `DELETE` | `/api/news/:id` | borrar. **204 aunque no exista.** Difunde, no notifica |
| `GET` | `/api/push/public-key` | clave pública VAPID |
| `POST` | `/api/push/subscribe` | alta de suscripción (idempotente por `endpoint`) |
| `POST` | `/api/push/unsubscribe` | baja por `endpoint` |
| `POST` | `/api/realtime/negotiate` | devuelve la URL con token de acceso a Web PubSub |

Validación: `title` y `body` obligatorios y no vacíos; `summary` opcional, se deriva del cuerpo si
falta. Recortar a los límites de columna en el servidor, nunca confiar en el cliente.

## 6. Requisitos de las PWA

**Comunes a las dos**

- Manifest con `name`, `short_name`, `display: standalone`, `scope` y `start_url` en `/`, e iconos
  de 192 y 512 px más uno `maskable`. Sin esto no aparece la opción de instalar.
- Service worker propio (`injectManifest`, no `generateSW`): hacen falta manejadores de eventos que
  el autogenerado no permite escribir.
- Precaché del *app shell* para abrir sin conexión.
- `NetworkFirst` sobre `GET /api/news`, para que al abrir sin red se vea la última copia.
- `registerType: 'prompt'`: la versión nueva espera y se avisa al usuario, en vez de activarse sola
  a mitad de uso.
- Indicador de estado de conexión en la cabecera.

**Solo administración**

- IndexedDB con dos almacenes: copia local de las noticias y **cola de salida** (`outbox`) con las
  peticiones HTTP pendientes.
- Toda mutación: escribir primero en IndexedDB, encolar la petición, intentar enviarla. **La UI
  siempre pinta desde IndexedDB**, nunca desde la respuesta HTTP. Así escribir es instantáneo haya
  red o no.
- Las noticias sin enviar se marcan visualmente («sin publicar») y se cuentan en la cabecera.
- Reproducción de la cola al recuperar la conexión (evento `online`) y con **Background Sync** desde
  el service worker, para que se publique aunque la app esté cerrada.
- La lógica de vaciado de la cola debe vivir en **un único módulo importado por la página y por el
  service worker**. Ahí solo `fetch` e IndexedDB, nada de DOM ni React.

**Solo lector**

- Caché local de las noticias en IndexedDB y registro de qué ids se han visto ya, para marcar las
  nuevas.
- Suscripción a Web Push con un panel para activar y desactivar.
- Conexión a Web PubSub para la actualización en vivo.
- Refresco también al volver a la pestaña y al recuperar la conexión.

## 7. Notificaciones y tiempo real: dos mecanismos separados

Esta separación es deliberada y es el motivo principal de meter Web PubSub.

| | Para qué | Depende de |
|---|---|---|
| **Web Push** | avisar a quien **no** está mirando la app | permiso de notificaciones |
| **Web PubSub** | actualizar lo que el usuario **sí** está mirando | nada |

En el prototipo anterior la actualización en vivo iba montada sobre el evento `push`, y eso la
dejaba sin funcionar para quien rechazara las notificaciones. Aquí van por caminos distintos.

**Flujo al publicar:**

1. El backend inserta la fila.
2. Publica un evento en Web PubSub (`{type: 'news-published', id}`) → los lectores abiertos recargan
   la lista al instante.
3. Envía el push a todas las suscripciones → los lectores cerrados reciben la notificación.

El service worker del lector maneja `push` mostrando la notificación, y `notificationclick`
enfocando la pestaña existente o abriendo una nueva.

**Textos de las notificaciones:** «Noticia nueva» al publicar, «Noticia actualizada» al editar.
Ambas con el mismo `tag` (`news-<id>`), para que el navegador **sustituya** el aviso anterior de esa
misma noticia en lugar de apilar otro.

**Autenticación de Web PubSub:** el cliente nunca lleva la cadena de conexión. Pide una URL firmada
a `/api/realtime/negotiate` y se conecta con ese token temporal, a un *hub* con un solo grupo de
difusión. El backend publica con Managed Identity.

## 8. Infraestructura (Bicep)

Recursos a desplegar, todos parametrizados por entorno:

- Resource Group, Log Analytics + Application Insights.
- Azure Container Registry.
- Container Apps Environment + Container App para el backend (escala a cero, mínimo 0 réplicas,
  ingress externo con HTTPS gestionado).
- Azure SQL Server + Database en capa *serverless* con auto-pausa a los 60 minutos.
- Azure Web PubSub, SKU Free para empezar.
- Key Vault con `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`.
- 2 × Static Web Apps, una por webapp.
- **Managed Identity** para el Container App, con acceso a Key Vault, a SQL (autenticación de Entra,
  sin contraseñas en cadenas de conexión) y a Web PubSub.

Las claves VAPID se generan **una vez** y se guardan en Key Vault. Nunca en la imagen, nunca en el
repositorio, y nunca regenerándolas en cada despliegue (ver trampas).

## 9. Entorno local

`docker-compose.yml` debe levantar el sistema completo sin tocar Azure:

- SQL Server en contenedor (`mcr.microsoft.com/mssql/server`) o Azure SQL Edge.
- El backend con las variables apuntando a ese SQL.
- Las dos webapps servidas por Vite con proxy de `/api`.

Para Web PubSub no hay emulador cómodo: el backend debe detectar que no está configurado y caer a
una difusión en proceso vía SSE, con la misma forma de evento. El cliente no debería notar la
diferencia más allá del transporte.

## 10. Trampas conocidas

Todas estas ya se han sufrido. Resolverlas de entrada.

**1. La caché se come al service worker.** `sw.js` e `index.html` deben servirse con
`Cache-Control: no-store`. Configúralo en `staticwebapp.config.json` y en cualquier CDN o Front Door
que pongas delante. Si el navegador cachea un `sw.js` viejo, la app se congela en una versión
antigua y no hay forma de actualizarla desde el servidor.

**2. El id lo genera el cliente, no el servidor.** Con `crypto.randomUUID()` en el navegador, un
`INSERT ... WHERE NOT EXISTS` hace que reenviar una publicación encolada no duplique la noticia
**ni vuelva a notificar**. Es imprescindible: la página y el Background Sync pueden vaciar la cola a
la vez y mandar la misma petición dos veces en paralelo. Ya ocurrió.

**3. Un `UPDATE` informa de fila afectada aunque escriba lo mismo.** Para la edición, el truco del
id no basta. Hay que **comparar el contenido antes y después** y notificar solo si algo cambió de
verdad. Si no, un `PATCH` reintentado suena dos veces en el móvil de todos los lectores.

**4. No existe el push silencioso.** El permiso se concede con `userVisibleOnly: true`, así que todo
push obliga a mostrar una notificación. No se puede usar el push solo para refrescar datos. De ahí
Web PubSub.

**5. Rotar las claves VAPID invalida las suscripciones en silencio.** El navegador sigue creyendo
que está suscrito, el servidor firma con otra identidad, y el envío falla con **403** que nadie ve.
Dos medidas: fijar las claves en Key Vault desde el primer día, y que **el cliente compare la
`applicationServerKey` de su suscripción con la del servidor al arrancar**, dándose de baja y
volviéndose a suscribir si no coinciden.

**6. El cliente debe reenviar su suscripción en cada arranque.** La fuente de verdad es la
suscripción que guarda el navegador, no la copia del servidor. Reenviarla al abrir la app hace el
sistema inmune a que la base de datos se restaure, se migre o se vacíe.

**7. Limpiar suscripciones muertas.** Ante un **404** o **410** del servicio de push, borrar la fila:
el navegador ya no la acepta. Ante un **403**, también: se creó con otras claves y no funcionará
nunca.

**8. `addEventListener('online', refresh)` le pasa el `Event` como primer argumento.** Si esa función
tiene parámetros opcionales, recibirá un objeto truthy donde esperaba un booleano. Envolver siempre:
`() => void refresh()`. Este fallo hizo que la primera reconexión marcara todas las noticias como
leídas.

**9. En la primera visita, nada es «nuevo».** Quien acaba de instalar la app no se ha perdido
ninguna noticia. Marcar todo como visto tras la primera descarga, y decidirlo **antes** de
descargar, no comparando contra una caché todavía vacía.

**10. Nada de estado en memoria en el backend.** Container Apps escala y reinicia. Suscripciones,
noticias y cualquier tarea programada van a la base de datos. Un `setTimeout` no sobrevive a un
reinicio ni lo ve la otra réplica.

**11. Azure SQL serverless tarda en despertar.** Tras la auto-pausa, la primera consulta puede tardar
medio minuto. Hace falta reintento con espera creciente en la conexión y que el *health check* no
mate el contenedor mientras tanto.

**12. Nunca SQLite sobre Azure Files.** Es la tentación obvia para no cambiar de base de datos, y el
bloqueo de ficheros sobre SMB corrompe el fichero o cuelga el proceso.

**13. Dos subdominios son dos orígenes.** Cada webapp tendrá su propio service worker y sus propias
suscripciones, que es lo deseable aquí. Si se opta por un único dominio con rutas, hay que ajustar
el `scope` de cada service worker para que no se pisen.

**14. Límites de plataforma.** Background Sync solo existe en Chromium. En iOS el push exige iOS 16.4
o superior **y que la app esté añadida a la pantalla de inicio**. En escritorio, el navegador debe
estar abierto —aunque sea minimizado— para recibir notificaciones.

## 11. Criterios de aceptación

Verificar uno por uno, en un navegador real, no solo con tests:

1. **Instalable**: las dos apps ofrecen instalación y el panel *Application → Manifest* no muestra
   errores.
2. **Lectura sin conexión**: con el backend parado, el lector arranca y muestra las últimas noticias.
3. **Publicación sin conexión**: con el backend parado, administración acepta una noticia, la marca
   «sin publicar» y sube el contador. Al volver la red se publica sola.
4. **Sin duplicados**: tras esa reconexión, la noticia aparece **una sola vez** en la base de datos, y
   los logs muestran **un solo** envío de notificación.
5. **Edición idempotente**: el mismo `PATCH` enviado dos veces notifica una sola vez.
6. **En vivo**: con el lector abierto y **sin conceder notificaciones**, publicar desde
   administración actualiza su lista en menos de dos segundos.
7. **Con la app cerrada**: cerrada la app del lector en el móvil, publicar hace llegar la
   notificación; al tocarla se abre la app.
8. **Actualización de versión**: un despliegue nuevo muestra el aviso de versión y se aplica al
   aceptarlo.
9. **Persistencia**: recrear los contenedores no pierde ni noticias ni suscripciones.

## 12. Fuera de alcance

Sin autenticación ni control de acceso: cualquiera con la URL de administración puede publicar. Si
se necesita, lo natural es **Entra ID vía la autenticación integrada de Static Web Apps**, sin
programar login. Tampoco entran categorías, imágenes adjuntas, borradores, programación de
publicación ni notificaciones segmentadas por temas.

## 13. Coste esperado

Entre **0 y 15 €/mes** con tráfico de pruebas. Static Web Apps tiene capa gratuita con dominio
propio y TLS; Container Apps incluye una cuota mensual de cómputo y escala a cero; Web PubSub tiene
capa gratuita. El gasto real es la base de datos, y Azure SQL serverless con auto-pausa lo reduce a
poco más que el almacenamiento cuando no se usa.
