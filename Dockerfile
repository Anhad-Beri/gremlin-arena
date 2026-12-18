FROM node:22-bookworm-slim
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/worker/package.json apps/worker/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile --filter worker...
COPY packages/shared packages/shared
COPY apps/worker apps/worker
COPY convex convex
ENV NODE_ENV=production
EXPOSE 8787
CMD ["pnpm", "--filter", "worker", "start"]
