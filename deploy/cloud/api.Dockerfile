FROM node:24.23.0-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable \
  && apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/library-control-plane/package.json packages/library-control-plane/package.json
COPY packages/copilot-control-plane/package.json packages/copilot-control-plane/package.json
COPY prisma prisma

RUN pnpm install --frozen-lockfile

COPY apps/api apps/api
COPY packages/shared packages/shared
COPY packages/library-control-plane packages/library-control-plane
COPY packages/copilot-control-plane packages/copilot-control-plane
COPY AGM_LIBRARY/REGISTRY/canonical-sources.json AGM_LIBRARY/REGISTRY/canonical-sources.json
COPY AGM_LIBRARY/VIEWS/routing-toll.view.json AGM_LIBRARY/VIEWS/routing-toll.view.json
COPY AGM_LIBRARY/VIEWS/legislation-safety.view.json AGM_LIBRARY/VIEWS/legislation-safety.view.json

RUN pnpm exec prisma generate
RUN pnpm --filter @agm/shared build
RUN pnpm --filter @agm/library-control-plane build
RUN pnpm --filter @agm/copilot-control-plane build
RUN pnpm --filter @agm/api build

FROM node:24.23.0-bookworm-slim AS runtime

ARG AGM_BUILD_SHA=unknown
ARG AGM_BUILD_ID=local
ARG AGM_BUILD_TIME=
ENV AGM_BUILD_SHA=$AGM_BUILD_SHA
ENV AGM_BUILD_ID=$AGM_BUILD_ID
ENV AGM_BUILD_TIME=$AGM_BUILD_TIME
ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable \
  && apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=build /app /app
COPY --chown=node:node deploy/production/dsar-foundation/verify-foundation.mjs /app/apps/api/dsar-foundation/verify-foundation.mjs

RUN node --check /app/apps/api/dsar-foundation/verify-foundation.mjs

USER node

EXPOSE 3000

CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node apps/api/dist/main.js"]
