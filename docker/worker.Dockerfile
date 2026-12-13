FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/db/package.json packages/db/tsconfig.json ./packages/db/
COPY packages/agent/package.json packages/agent/tsconfig.json ./packages/agent/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/
RUN pnpm install --filter @resolveai/worker... --frozen-lockfile=false

COPY packages/shared/src ./packages/shared/src
COPY packages/db/src ./packages/db/src
COPY packages/agent/src ./packages/agent/src
COPY apps/worker/src ./apps/worker/src

RUN pnpm --filter @resolveai/shared build && \
    pnpm --filter @resolveai/db build && \
    pnpm --filter @resolveai/agent build && \
    pnpm --filter @resolveai/worker build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/packages/db ./packages/db
COPY --from=build /app/packages/agent ./packages/agent
COPY --from=build /app/apps/worker ./apps/worker

CMD ["node", "apps/worker/dist/index.js"]
