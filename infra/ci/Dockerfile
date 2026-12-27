ARG VERIFY_BASE=debian
FROM node:26.15.1-trixie@sha256:649bf8f021a612ea9e7f65ca019962367d0da8a51eda87f42ea53ccd2f280a5f AS debian
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS alpine
RUN apk add --no-cache openssl=3.5.10-r0

# Fetch decoded bytes explicitly. Keep the reviewed digest and the independent
# comparison against the header from the pinned Debian package.
FROM debian AS gcc-header
RUN curl --fail --silent --show-error --compressed --retry 3 --max-time 60 \
    https://raw.githubusercontent.com/gcc-mirror/gcc/feac724ca2f7ec4f085dd51aed941c6afe723b4e/libstdc%2B%2B-v3/include/std/bitset \
    --output /upstream-bitset && \
    echo '0495549e35f370a9a9f9fa55884d80fff3c077c0ba8cdc9e134bda1da91adc94  /upstream-bitset' > /header.sha256 && sha256sum --check /header.sha256

# CI only, linux/amd64. Checksums from Debian's signed forky package index.
# Extract the development header separately. It must never be installed over Node.
FROM debian:forky-slim@sha256:6bd3e4bd2fb4da3eb182c2771284c8435312ca9c723ac0890c722337115ed7b3 AS forky-packages
ADD --checksum=sha256:5139e17be9694984ca6732cdf189948ceddaeac7fc9d39178dfbf2da08cc9f90 https://snapshot.debian.org/file/59d4b923761f75e49a1e1e505513f4ecfaa0727b /atomic.deb
ADD --checksum=sha256:6231c5b07ee41f5b71f0bd34f114d5d88f592a4bbf71fda1780f9fc4a0844ae4 https://snapshot.debian.org/file/b9d5e3532a37b09e8d66522b2822c06bb2315202 /openssl.deb
ADD --checksum=sha256:3132be6d65f6620926eff8a1e0b2e0b4c1d8e824880c4a5bd97f09d501001fef https://snapshot.debian.org/file/d5be3529c751d33505ca3e25d28fc058c2c65cbb /headers.deb
COPY --from=gcc-header /upstream-bitset /upstream-bitset
RUN --network=none test "$(dpkg-deb -f /headers.deb Version)" = 16.2.0-8 && \
    dpkg-deb -x /headers.deb /headers && cmp /upstream-bitset /headers/usr/include/c++/16/bitset && \
    dpkg -i /atomic.deb /openssl.deb

FROM forky-packages AS forky
COPY --from=debian /usr/local/ /usr/local/
RUN --network=none useradd -m -u 1000 -U node && \
    for pkg in libgcc-s1 libstdc++6 libatomic1; do \
      test "$(dpkg-query -W -f='${source:Package}=${Version}' "$pkg")" = gcc-16=16.2.0-8 || exit 1; \
    done && test "$(dpkg-query -W -f='${Version}' libc6)" = 2.43-9 && \
    node -e "const r = process.report.getReport(), assert = require('node:assert/strict'); \
      assert.equal(r.header.glibcVersionRuntime, '2.43'); \
      for (const lib of ['libatomic.so.1', 'libgcc_s.so.1', 'libstdc++.so.6']) \
        assert(r.sharedObjects.includes('/usr/lib/x86_64-linux-gnu/' + lib), lib); \
      console.log(r.sharedObjects)"

FROM ${VERIFY_BASE}
ENV CI=true EXECUTION_MODE=dry-run ENABLE_MAINNET=false ENABLE_LIVE_TESTNET_TESTS=false ENABLE_EXTERNAL_LLM=false \
    NPM_CONFIG_IGNORE_SCRIPTS=true NPM_CONFIG_CACHE=/tmp/npm
WORKDIR /app
RUN chown node:node /app
USER 1000:1000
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
