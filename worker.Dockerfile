FROM node:22-bookworm-slim
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@12.23.0 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/worker/package.json apps/worker/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/agent/package.json packages/agent/package.json
RUN pnpm install --frozen-lockfile --filter worker...
COPY packages/shared packages/shared
COPY packages/agent packages/agent
COPY apps/worker apps/worker
COPY convex convex
ENV NODE_ENV=production
EXPOSE 8787
CMD ["pnpm", "--filter", "worker", "start"]
