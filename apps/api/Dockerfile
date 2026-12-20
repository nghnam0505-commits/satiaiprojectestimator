# Build từ thư mục gốc repo: docker build -f apps/api/Dockerfile .
# Dùng bản bookworm đầy đủ vì Prisma cần thư viện OpenSSL (bản -slim không có)
FROM node:22-bookworm
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
# Sprint 9 – công cụ sao lưu: pg_dump/pg_restore CÙNG phiên bản 16 với máy chủ PostgreSQL (kho PGDG; Debian bookworm chỉ có bản 15)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-client-16 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/calculation-engine/package.json packages/calculation-engine/
RUN pnpm install --frozen-lockfile --filter "@sati/api..." --filter "sati-ai-project-estimator"
COPY prisma ./prisma
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm exec prisma generate && pnpm build:packages && pnpm --filter @sati/api run build
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=4000 STORAGE_ROOT=/data/storage BACKUP_ROOT=/data/backups
EXPOSE 4000
# Áp dụng migration + seed dữ liệu nền (idempotent) rồi khởi động API
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && pnpm exec tsx prisma/seed/seed.ts && node apps/api/dist/main.js"]
