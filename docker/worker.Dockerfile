FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable

FROM base AS build
COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/
RUN pnpm install --filter @resolveai/worker... --frozen-lockfile=false

COPY packages/shared/src ./packages/shared/src
COPY apps/worker/src ./apps/worker/src

RUN pnpm --filter @resolveai/shared build && \
    pnpm --filter @resolveai/worker build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/worker ./apps/worker

CMD ["node", "apps/worker/dist/index.js"]
