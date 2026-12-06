FROM node:24.23.0-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/library-control-plane/package.json packages/library-control-plane/package.json
COPY apps/web/package.json apps/web/package.json

RUN pnpm install --frozen-lockfile

COPY config/operations-health.json config/operations-health.json
COPY packages/shared packages/shared
COPY packages/library-control-plane packages/library-control-plane
COPY apps/web apps/web

# The production API contract is a public, non-secret build-time endpoint.
# Keep the ignored local env file reproducible inside the isolated image build.
RUN printf 'VITE_AGM_API_BASE_URL=https://api.agmcockpit.com/api/v1\n' > apps/web/.env.production

ARG AGM_BUILD_SHA=unknown
ARG AGM_BUILD_ID=
ARG AGM_BUILD_TIME=
ENV AGM_BUILD_SHA=$AGM_BUILD_SHA AGM_BUILD_ID=$AGM_BUILD_ID AGM_BUILD_TIME=$AGM_BUILD_TIME

RUN pnpm --filter @agm/shared build
RUN pnpm --filter @agm/library-control-plane build
RUN pnpm --filter @agm/web build

FROM node:24.23.0-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /srv

COPY --from=build /app/apps/web/dist /srv/agm-web
COPY deploy/production/serve-static.mjs /srv/serve-static.mjs

USER node
EXPOSE 4173

CMD ["node", "/srv/serve-static.mjs"]
