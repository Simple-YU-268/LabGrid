FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS editor
WORKDIR /build/office
COPY office/package*.json ./
RUN npm ci --no-fund --no-audit --ignore-scripts
COPY office/ ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
LABEL org.opencontainers.image.licenses="AGPL-3.0-only"
COPY LICENSE ./LICENSE
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts && npm cache clean --force \
 && mkdir -p /app/data && chown node:node /app/data && chmod 700 /app/data
COPY public/ ./public/
COPY --from=editor /build/public/univer/ ./public/univer/
COPY server/ ./server/
COPY docs/wiki/ ./docs/wiki/
COPY scripts/backup.mjs scripts/restore-db.mjs ./scripts/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/healthz').then(x=>process.exit(x.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/main.mjs"]
