FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN mkdir -p /empty && touch /empty/.volume && npm ci --omit=dev --ignore-scripts --no-audit --no-fund && \
    apk --root=/rootfs --initdb --no-scripts --no-cache --keys-dir=/etc/apk/keys \
    --repositories-file=/etc/apk/repositories add \
    alpine-release=3.25.1-r0 alpine-keys=2.6-r0 ca-certificates-bundle=20261020-r0 \
    musl=1.2.6-r9 libatomic=15.2.0-r9 libgcc=15.2.0-r9 libstdc++=15.2.0-r9

FROM scratch AS node-only
ENV LANG=C LC_ALL=C NLSPATH=/dev/null
ENV NODE_OPTIONS="--no-addons --no-experimental-ffi --disable-sigusr1 --no-global-search-paths"
COPY --from=deps /rootfs/ /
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
