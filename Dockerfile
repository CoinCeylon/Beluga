# One image runs both the web app and the simulator (see compose.yaml and docs/HOSTING.md).
FROM node:22-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# Dependencies first, so a code change does not reinstall them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/chain/package.json packages/chain/
COPY packages/sim/package.json packages/sim/
COPY contracts/midnight/package.json contracts/midnight/
# Only what the app and the simulator need (the Midnight deploy tools stay on the laptop).
RUN pnpm install --frozen-lockfile --filter "@beluga/web..." --filter "@beluga/sim..."

COPY . .
# next build opens the database; keep that copy out of the real data volume.
RUN BELUGA_DATA=/tmp/build-data pnpm build && rm -rf /tmp/build-data

ENV NODE_ENV=production \
    BELUGA_DATA=/data \
    SIM_DATA=/sim-data \
    PORT=3000
EXPOSE 3000
CMD ["sh", "deploy/start.sh"]
