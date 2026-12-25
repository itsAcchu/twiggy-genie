#!/bin/sh
# Dependencies are installed at Docker image build time. Do not call pnpm run
# at runtime: pnpm may initiate another install in the read-only build store.
set -eu
cd "$(dirname "$0")/.."
./node_modules/.bin/prisma migrate deploy --schema packages/database/prisma/schema.prisma
if [ "${SEED_ON_START:-0}" = 1 ]; then
  node --import tsx packages/database/seed.ts
fi
exec node dist/apps/backend/src/main.js
