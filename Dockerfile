FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 LINGOS_STANDALONE=1
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/core/package.json packages/core/
# A new package that the server imports needs its package.json here and its source below.
# Only the server and the shared code. The mobile app is not part of this image.
RUN npm ci --ignore-scripts --no-audit --no-fund -w apps/web -w packages/core
COPY packages/core packages/core
COPY apps/web apps/web
RUN npm run build -w apps/web

FROM node:22-slim
WORKDIR /app
# LINGOS_REQUIRE_POSTGRES: without DATABASE_URL the health check fails. The container's own disk is not kept.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 LINGOS_REQUIRE_POSTGRES=1
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
