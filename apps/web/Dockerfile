# Build từ thư mục gốc repo: docker build -f apps/web/Dockerfile .
FROM node:22-bookworm-slim AS build
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/calculation-engine/package.json packages/calculation-engine/
RUN pnpm install --frozen-lockfile --filter "@sati/web..."
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm --filter @sati/shared-types run build
# URL API mà TRÌNH DUYỆT gọi tới (cổng API được publish ra máy host)
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
# Đường dẫn con khi chạy chung domain (VD: /du-toan). Trống = chạy ở gốc.
ARG NEXT_PUBLIC_BASE_PATH=
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @sati/web run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
