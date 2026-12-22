FROM node:26.15.1-trixie-slim@sha256:93330489917cc57bb5e8a42bed374e39b892d93bb7b8389b61e2a139f434016c AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir -p /empty && touch /empty/.volume

FROM cgr.dev/chainguard/glibc-dynamic@sha256:b5a44dcc898ff8303843118ace1c0ff7be53b260915e3fae8a38112528de4c22 AS libraries
FROM cgr.dev/chainguard/wolfi-base@sha256:08fde33c72c0d405d41a7176291e445d12572ce9adc8fe494aa0be6e92f826a5 AS assemble
# Keep the signed package database with the libraries. Only the build stage has apk.
COPY --from=libraries / /rootfs/
RUN apk --root=/rootfs --keys-dir=/etc/apk/keys --repositories-file=/etc/apk/repositories \
    --no-cache --no-scripts add libatomic=16.2.0-r5

FROM scratch AS node-only
# Retain catalog restrictions alongside the GLIBC-SA-2026-0035 backport.
ENV LANG=C LC_ALL=C NLSPATH=/dev/null
# Avoid retaining unused pthread stacks and loading application-supplied native code.
ENV GLIBC_TUNABLES=glibc.pthread.stack_cache_size=0 \
    NODE_OPTIONS="--no-addons --no-experimental-ffi --disable-sigusr1 --no-global-search-paths"
COPY --from=assemble /rootfs/ /
COPY --from=deps /usr/local/bin/node /nodejs/bin/node
COPY --from=deps /usr/local/LICENSE /nodejs/LICENSE
ENTRYPOINT ["/nodejs/bin/node"]
USER 65532:65532
RUN --network=none ["/nodejs/bin/node", "--version"]

FROM node-only AS sandbox
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/package.json ./
COPY --from=deps --chown=65532:65532 /empty /vault
COPY --from=deps --chown=65532:65532 /empty /unlock
COPY --from=deps --chown=65532:65532 /empty /state
COPY --from=deps --chown=65532:65532 /empty /seller-state
COPY --from=deps --chown=65532:65532 /empty /tls
COPY --from=deps --chown=65532:65532 /empty /trust
COPY --from=deps --chown=65532:65532 /empty /rpc
COPY --from=deps --chown=65532:65532 /empty /witness
COPY --from=deps --chown=65532:65532 /empty /facilitator
COPY --from=deps --chown=65532:65532 /empty /seller

FROM sandbox AS bootstrap
COPY dist/packages/wallet/index.js ./keystore.js
COPY infra/containers/bootstrap.mjs infra/containers/dev-key.mjs ./
CMD ["bootstrap.mjs"]

FROM sandbox AS runtime
COPY dist ./dist
COPY config/*.testnet.json ./config/
COPY migrations/ ./migrations/
CMD ["dist/apps/payment-service/src/main.js","status"]
