FROM node:22-bookworm-slim AS base

RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/package.json apps/api/package.json

RUN pnpm install --frozen-lockfile --filter @cadence/shared --filter @cadence/api

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN pnpm --filter @cadence/shared build && pnpm --filter @cadence/api build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
ENV DATABASE_URL=/app/data/cadence.db
ENV ENABLE_LOCAL_JOBSPY=false

VOLUME ["/app/data"]
EXPOSE 3001

CMD ["node", "apps/api/dist/index.js"]
