FROM node:26.15.1-trixie-slim@sha256:93330489917cc57bb5e8a42bed374e39b892d93bb7b8389b61e2a139f434016c AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir -p /empty && touch /empty/.volume

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661 AS sandbox
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/package.json ./
COPY --from=deps --chown=65532:65532 /empty /vault
COPY --from=deps --chown=65532:65532 /empty /state
COPY --from=deps --chown=65532:65532 /empty /seller-state
COPY --from=deps --chown=65532:65532 /empty /tls
COPY --from=deps --chown=65532:65532 /empty /trust
COPY --from=deps --chown=65532:65532 /empty /rpc
COPY --from=deps --chown=65532:65532 /empty /facilitator
COPY --from=deps --chown=65532:65532 /empty /seller
USER 65532:65532

FROM sandbox AS bootstrap
COPY infra/containers/bootstrap.mjs infra/containers/dev-key.mjs ./
CMD ["bootstrap.mjs"]

FROM sandbox AS runtime
COPY dist ./dist
COPY config/*.testnet.json ./config/
COPY migrations/ ./migrations/
CMD ["dist/apps/payment-service/src/main.js","status"]
