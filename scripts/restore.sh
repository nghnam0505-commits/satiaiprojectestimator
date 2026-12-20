#!/usr/bin/env sh
# Phục hồi dữ liệu từ một bản sao lưu. THAY TOÀN BỘ dữ liệu hiện tại.
# Công cụ tự kiểm tra SHA-256 và tự sao lưu dữ liệu hiện tại trước khi ghi đè.
#   ./scripts/restore.sh                         → liệt kê các bản sao lưu
#   ./scripts/restore.sh <tên-bản-sao-lưu>       (cài đặt trực tiếp – hãy dừng API và web trước)
#   ./scripts/restore.sh --docker <tên>          (Docker Compose – tự dừng api/web, phục hồi, rồi khởi động lại)
set -eu
cd "$(dirname "$0")/.."
DOCKER=0
if [ "${1:-}" = "--docker" ]; then DOCKER=1; shift; fi
NAME="${1:-}"
if [ "$DOCKER" = 1 ]; then
  CLI="docker compose run --rm --no-deps api node apps/api/dist/backup/cli.js"
else
  CLI="node apps/api/dist/backup/cli.js"
fi
if [ -z "$NAME" ]; then
  $CLI list
  echo "Chọn một bản ở trên rồi chạy lại: $0 $( [ "$DOCKER" = 1 ] && echo '--docker ' )<tên-bản-sao-lưu>"
  exit 0
fi
$CLI verify "$NAME"
printf "Phục hồi %s sẽ THAY TOÀN BỘ dữ liệu hiện tại. Gõ PHUC HOI để xác nhận: " "$NAME"
read -r ANSWER
[ "$ANSWER" = "PHUC HOI" ] || { echo "Đã hủy."; exit 1; }
if [ "$DOCKER" = 1 ]; then
  docker compose stop web api
  docker compose up -d db
  $CLI restore "$NAME" --yes
  docker compose up -d api web
else
  $CLI restore "$NAME" --yes
  echo "Xong. Khởi động lại API và web."
fi
