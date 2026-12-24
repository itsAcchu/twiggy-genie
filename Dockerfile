FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY packages/database/prisma packages/database/prisma
RUN --mount=type=cache,id=twiggy-pnpm-store,target=/root/.local/share/pnpm/store,sharing=locked pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm db:generate && pnpm build:api && pnpm build:web
FROM node:24-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@11.25.0
COPY --from=build --chown=node:node /app /app
ENV NODE_ENV=production PORT=3001
USER node
EXPOSE 3001
CMD ["sh","-c","pnpm db:migrate && if [ \"${SEED_ON_START:-0}\" = 1 ]; then pnpm db:seed; fi && node dist/apps/backend/src/main.js"]

# Git is needed for publication-guard tests only, not production.
FROM runtime AS evaluation
USER root
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
USER node
FROM runtime AS production
