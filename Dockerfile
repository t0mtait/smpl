# Build stage
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV BUILD_STANDALONE=1
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
# The standalone server binds to $HOSTNAME, which Docker sets to the container
# id. Bind every interface.
ENV HOSTNAME=0.0.0.0

# The official node image already ships a `node` user at uid/gid 1000. Using
# it means a host bind mount owned by the host user (tom = 1000) is writable
# without chowning inside the container.
RUN mkdir -p /app/data/uploads && chown -R node:node /app/data

# Install su-exec for safe step-down from root to node user
RUN apk add --no-cache su-exec

# node:sqlite is a built-in module in Node 22 — no native compile needed.
COPY --from=builder --chown=node:node /app/public ./public
# The schema is read from disk at runtime, so it must ship with the app.
COPY --from=builder --chown=node:node /app/lib/schema.sql ./lib/schema.sql
# The seed script ships too, so a fresh container can be populated with
# sample data:  docker exec smpl node scripts/seed.mjs
COPY --from=builder --chown=node:node /app/scripts/seed.mjs ./scripts/seed.mjs
COPY --from=builder --chown=node:node /app/scripts/backup-db.mjs ./scripts/backup-db.mjs
COPY --from=builder --chown=node:node /app/scripts/restore-db.mjs ./scripts/restore-db.mjs
# Removes the test-fixture accounts the import suite used to leave behind.
COPY --from=builder --chown=node:node /app/scripts/cleanup-fixture-users.mjs ./scripts/cleanup-fixture-users.mjs
# The StuffDB importer ships with the app so a container can import a
# workbook without reaching back to the host checkout. It loads the same
# TypeScript modules the server uses, so those files ship alongside it.
COPY --from=builder --chown=node:node /app/scripts/import-stuffdb.mjs ./scripts/import-stuffdb.mjs
COPY --from=builder --chown=node:node /app/scripts/xlsx.mjs ./scripts/xlsx.mjs
COPY --from=builder --chown=node:node /app/lib/db.ts ./lib/db.ts
COPY --from=builder --chown=node:node /app/lib/db ./lib/db
COPY --from=builder --chown=node:node /app/lib/domain.ts ./lib/domain.ts
COPY --from=builder --chown=node:node /app/lib/validation.ts ./lib/validation.ts
COPY --from=builder --chown=node:node /app/lib/dates.ts ./lib/dates.ts
COPY --from=builder --chown=node:node /app/lib/billing.ts ./lib/billing.ts
COPY --from=builder --chown=node:node /app/lib/restore.ts ./lib/restore.ts
COPY --from=builder --chown=node:node /app/lib/export-format.ts ./lib/export-format.ts
COPY --from=builder --chown=node:node /app/lib/format.ts ./lib/format.ts
COPY --from=builder --chown=node:node /app/lib/storage.ts ./lib/storage.ts
COPY --from=builder --chown=node:node /app/lib/bucket-config.ts ./lib/bucket-config.ts
COPY --from=builder --chown=node:node /app/lib/photo-names.ts ./lib/photo-names.ts
COPY --from=builder --chown=node:node /app/lib/category-icons.ts ./lib/category-icons.ts
COPY --from=builder --chown=node:node /app/lib/background-removal.ts ./lib/background-removal.ts
COPY --from=builder --chown=node:node /app/scripts/remove-white-backgrounds.mjs ./scripts/remove-white-backgrounds.mjs
COPY --from=builder --chown=node:node /app/scripts/restore-drill.mjs ./scripts/restore-drill.mjs
COPY --from=builder --chown=node:node /app/scripts/restore-photos.mjs ./scripts/restore-photos.mjs
COPY --from=builder --chown=node:node /app/scripts/bucket-store.mjs ./scripts/bucket-store.mjs
COPY --from=builder --chown=node:node /app/lib/backup.ts ./lib/backup.ts
COPY --from=builder --chown=node:node /app/lib/stuffdb-map.ts ./lib/stuffdb-map.ts
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# The SQLite file and uploaded photos live in /app/data.
# In Railway/production, mount a persistent volume at /app/data.
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
