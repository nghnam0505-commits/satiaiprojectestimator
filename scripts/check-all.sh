#!/usr/bin/env bash
# Chạy toàn bộ kiểm tra chất lượng: lint, typecheck, unit test, integration test, test Python.
# Yêu cầu: đã cài đặt (pnpm install), PostgreSQL đang chạy, .env có DATABASE_URL_TEST.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Build packages dùng chung =="
pnpm build:packages
pnpm exec prisma generate >/dev/null

echo "== Lint =="
pnpm -r run lint

echo "== Typecheck =="
pnpm -r run typecheck

echo "== Unit test (TypeScript) =="
pnpm -r run test

echo "== Integration test API (PostgreSQL thật, database kiểm thử riêng) =="
pnpm test:e2e

echo "== Document processor (Python) =="
PY=services/document-processor/.venv/bin/python
if [ -x "$PY" ]; then
  (cd services/document-processor && .venv/bin/ruff check app tests && .venv/bin/python -m pytest -q)
else
  echo "Bỏ qua: chưa tạo venv (xem docs/INSTALLATION_GUIDE.md)"
fi

echo "== HOÀN TẤT: mọi kiểm tra đều đạt =="
