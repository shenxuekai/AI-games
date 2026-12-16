FROM node:24-bookworm-slim AS dependencies
WORKDIR /app

ARG NPM_REGISTRY=https://registry.npmjs.org
ENV NEXT_TELEMETRY_DISABLED=1 \
    NPM_CONFIG_REGISTRY=${NPM_REGISTRY} \
    NPM_CONFIG_REPLACE_REGISTRY_HOST=always

COPY package.json package-lock.json ./
COPY youcuo-web/package.json youcuo-web/package-lock.json ./youcuo-web/
RUN --mount=type=cache,id=youzuoji-npm-v1,target=/root/.npm,sharing=locked \
    npm ci --prefer-offline --no-audit --no-fund --no-update-notifier \
    && npm --prefix youcuo-web ci --prefer-offline --no-audit --no-fund --no-update-notifier

FROM dependencies AS build
COPY src ./src
COPY examples ./examples
COPY youcuo-web/src ./youcuo-web/src
COPY youcuo-web/public ./youcuo-web/public
COPY youcuo-web/next.config.ts youcuo-web/tsconfig.json ./youcuo-web/
RUN --mount=type=cache,id=youzuoji-npm-v1,target=/root/.npm,sharing=locked \
    --mount=type=cache,id=youzuoji-next-webpack-v1,target=/app/youcuo-web/.next/cache/webpack \
    npm run build \
    && npm prune --omit=dev --offline --no-audit --no-fund \
    && npm --prefix youcuo-web prune --omit=dev --offline --no-audit --no-fund
RUN rm -rf /app/youcuo-web/.next/cache

FROM node:24-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    AIGAMES_DATA_DIR=/var/lib/youzuoji \
    AIGAMES_FRONTEND_BIND_HOST=0.0.0.0 \
    AIGAMES_FRONTEND_BIND_PORT=4323 \
    AIGAMES_GAME_BIND_HOST=0.0.0.0 \
    AIGAMES_GAME_BIND_PORT=4322

RUN install -d -o node -g node -m 0750 /var/lib/youzuoji
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src/server/*.mjs ./src/server/
COPY --from=build /app/src/shared/*.mjs ./src/shared/
COPY --from=build /app/examples/collection/ ./examples/collection/
COPY --from=build /app/examples/season/ ./examples/season/
COPY --from=build /app/examples/originals/ ./examples/originals/
COPY --from=build /app/youcuo-web/package.json /app/youcuo-web/next.config.ts ./youcuo-web/
COPY --from=build /app/youcuo-web/node_modules ./youcuo-web/node_modules
COPY --from=build /app/youcuo-web/public ./youcuo-web/public
COPY --from=build --chown=node:node /app/youcuo-web/.next ./youcuo-web/.next
COPY scripts ./scripts

USER node
EXPOSE 4323 4322
CMD ["node", "scripts/serve.mjs", "start"]
