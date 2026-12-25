#!/bin/sh
# Run inside the disposable evaluation container only; no host port required.
set -eu
: "${DATABASE_URL:?Missing disposable database URL}"
[ "${NODE_ENV:-}" = test ] && [ "${DATABASE_URL#*@postgres:5432/twiggy_eval}" != "$DATABASE_URL" ] || {
  echo "Use docker compose -f compose.eval.yaml run --rm --build app sh scripts/verify-release.sh" >&2
  exit 1
}
export GENIE_AGENT_MODE=offline GROQ_API_KEY= INWORLD_API_KEY= WEATHER_ENABLED=0 GENIE_TTS_ENABLED=0
export TEST_BASE_URL=http://127.0.0.1:3001 EVAL_BASE_URL=http://127.0.0.1:3001 RELEASE_BASE_URL=http://127.0.0.1:3001
pnpm validate:data
pnpm db:migrate
pnpm db:seed
node dist/apps/backend/src/main.js &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
ready=0
for i in $(seq 1 60); do
  if node -e "fetch(process.env.TEST_BASE_URL+'/health/ready').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"; then ready=1; break; fi
  sleep 1
done
[ "$ready" = 1 ] || { echo "Evaluation server not ready" >&2; exit 1; }
pnpm test
pnpm eval:commerce
pnpm eval:intelligence
pnpm eval:expanded
CHECK_CHECKOUT=1 pnpm check:release
echo "Offline release gates completed. Live provider and public HTTPS verification are separate."
