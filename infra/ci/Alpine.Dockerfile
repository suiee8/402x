# CI comparison only. No Compose service or operator command uses this image.
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && \
    apk --root=/rootfs --initdb --no-scripts --no-cache --keys-dir=/etc/apk/keys \
    --repositories-file=/etc/apk/repositories add \
    alpine-release=3.25.1-r0 alpine-keys=2.6-r0 ca-certificates-bundle=20261020-r0 \
    musl=1.2.6-r7 libatomic=15.2.0-r9 libgcc=15.2.0-r9 libstdc++=15.2.0-r9

FROM scratch
COPY --from=build /rootfs/ /
COPY --from=build /usr/local/bin/node /nodejs/bin/node
COPY --from=build /usr/local/LICENSE /nodejs/LICENSE
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY dist ./dist
COPY config/*.testnet.json ./config/
COPY migrations/ ./migrations/
USER 65532:65532
ENTRYPOINT ["/nodejs/bin/node"]
CMD ["--version"]
