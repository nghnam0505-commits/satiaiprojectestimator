#!/usr/bin/env sh
# Tạo bản sao lưu (database + file) – chạy được khi ứng dụng đang hoạt động.
#   ./scripts/backup.sh "ghi chú"            (cài đặt trực tiếp, đã build API)
#   ./scripts/backup.sh --docker "ghi chú"   (chạy bằng Docker Compose)
set -eu
cd "$(dirname "$0")/.."
if [ "${1:-}" = "--docker" ]; then
  shift
  exec docker compose exec api node apps/api/dist/backup/cli.js backup --note "${1:-Sao lưu thủ công}"
fi
exec node apps/api/dist/backup/cli.js backup --note "${1:-Sao lưu thủ công}"
