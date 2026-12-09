#!/usr/bin/env bash
# Banco isolado para os testes E2E (não toca no banco de desenvolvimento).
# Usa os dados fictícios de demonstração, que não dependem de download.
set -euo pipefail
cd "$(dirname "$0")/../.."
export WRANGLER_SEND_METRICS=false
ESTADO=.wrangler/e2e
rm -rf "$ESTADO"
[ -f .dev.vars ] || cp .dev.vars.example .dev.vars
pnpm -s demo:generate >/dev/null
pnpm -s demo:seed >/dev/null
pnpm -s exec wrangler d1 migrations apply DB --local --persist-to "$ESTADO" >/dev/null
pnpm -s exec wrangler d1 execute DB --local --persist-to "$ESTADO" --file scripts/demo/out/seed.sql >/dev/null
echo "Banco E2E pronto em $ESTADO"
