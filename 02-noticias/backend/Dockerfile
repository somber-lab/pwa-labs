# --- build: compila TypeScript a JavaScript ---
FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# --- runtime ---
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV DB_PATH=/data/news.db

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

# El directorio debe existir y pertenecer a `node` ANTES de declarar el volumen:
# Docker copia estos permisos al crear el volumen. Sin esto, el volumen se crea
# como root y el proceso no puede escribir la base de datos.
RUN mkdir -p /data && chown -R node:node /data
VOLUME ["/data"]

USER node
EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3100/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# node:sqlite todavía necesita la bandera en Node 22.
CMD ["node", "--experimental-sqlite", "dist/index.js"]
