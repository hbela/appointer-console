# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

RUN corepack enable
WORKDIR /app

# Manifests first so dependency installation caches independently of source.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc turbo.json ./
COPY packages/typescript-config/package.json ./packages/typescript-config/
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY apps/api ./apps/api

# @appointer/shared must be compiled to dist — the API imports it as a real
# package at runtime, not as TypeScript source.
RUN pnpm --filter @appointer/shared build \
 && pnpm --filter @appointer/api exec prisma generate \
 && pnpm --filter @appointer/api exec tsc

# Drop dev dependencies from the layer we copy forward.
RUN pnpm prune --prod

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner

RUN apk add --no-cache tini
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma

# Run as the unprivileged user that ships with the image.
USER node

EXPOSE 3001

# Schema is synced at boot, matching the companion repo's deployment.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["sh", "-c", "cd /app/apps/api && node ../../node_modules/prisma/build/index.js db push --skip-generate && node dist/index.js"]
