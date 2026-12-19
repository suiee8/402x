ARG VERIFY_BASE=debian
FROM node:26.15.1-trixie@sha256:649bf8f021a612ea9e7f65ca019962367d0da8a51eda87f42ea53ccd2f280a5f AS debian
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS alpine
RUN apk add --no-cache openssl=3.5.10-r0

FROM ${VERIFY_BASE}
ENV CI=true EXECUTION_MODE=dry-run ENABLE_MAINNET=false ENABLE_LIVE_TESTNET_TESTS=false ENABLE_EXTERNAL_LLM=false \
    NPM_CONFIG_IGNORE_SCRIPTS=true NPM_CONFIG_CACHE=/tmp/npm
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json .npmrc .node-version ./
COPY --chown=node:node scripts/check-lock.mjs ./scripts/
RUN --network=none test "$(node --version)" = "v$(cat .node-version)" && \
    test "npm@$(npm --version)" = "$(node -p 'require("./package.json").packageManager')" && \
    node scripts/check-lock.mjs && openssl version
RUN npm ci --ignore-scripts --no-audit --no-fund && npm audit && npm audit signatures
COPY --chown=node:node . .
RUN --network=none test ! -e .env && test ! -e .git && test ! -e /vault && \
    mkdir -p node_modules/.vite node_modules/.vite-temp dist coverage artifacts
CMD ["sh", "-ec", "node infra/ci/isolation.mjs && npm run verify && npm run security:sbom"]
