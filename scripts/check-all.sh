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
PY=services/document-processor/.venv/bin/python
DP_PID=""
if [ -x "$PY" ] && [ -z "${DOCUMENT_PROCESSOR_URL_TEST:-}" ]; then
  # Chạy document-processor tạm thời để kiểm thử luồng import Excel end-to-end
  (cd services/document-processor && exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 18765 >/tmp/sati-dp-test.log 2>&1) &
  DP_PID=$!
  trap '[ -n "$DP_PID" ] && kill "$DP_PID" 2>/dev/null || true' EXIT
  for _ in $(seq 1 30); do curl -sf http://127.0.0.1:18765/health >/dev/null && break; sleep 0.5; done
  export DOCUMENT_PROCESSOR_URL_TEST=http://127.0.0.1:18765
fi
pnpm test:e2e

echo "== Document processor (Python) =="
if [ -x "$PY" ]; then
  (cd services/document-processor && .venv/bin/ruff check app tests && .venv/bin/python -m pytest -q)
else
  echo "Bỏ qua: chưa tạo venv (xem docs/INSTALLATION_GUIDE.md)"
fi

echo "== HOÀN TẤT: mọi kiểm tra đều đạt =="
