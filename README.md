# Pruebas de PWA

Dos proyectos independientes para entender cómo funcionan las Progressive Web Apps, de menos a más.

## [`01-tareas-pwa/`](01-tareas-pwa/) — los fundamentos

Una lista de tareas en una sola PWA con su backend. Cubre lo básico: manifest e instalación,
service worker y caché offline, cola de escrituras sin conexión con Background Sync, aviso de
nueva versión y notificaciones Web Push.

Persistencia en memoria a propósito, para no distraer con una base de datos.
Dos contenedores. Frontend en el 8081.

## [`02-noticias/`](02-noticias/) — dos apps hablando entre sí

Un sistema de noticias partido en dos PWA: una para publicar y otra para leer. Al publicar en la
primera, la noticia aparece en la segunda y salta una notificación, aunque el lector esté cerrado.

Añade sobre lo anterior: **persistencia real en SQLite** sobre un volumen, **dos webapps con un
backend compartido**, y el push usado no solo para avisar sino para **disparar la actualización en
vivo** de la app que está abierta.

Tres contenedores. Administración en el 19082, lector en el 19083, API en el 3100.

---

Cada directorio tiene su propio README con el detalle, las pruebas paso a paso y las decisiones
técnicas. Empieza por el primero si nunca has tocado una PWA.
