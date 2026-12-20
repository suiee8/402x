#!/usr/bin/env bash
set -euo pipefail
tools="${RUNNER_TEMP:?}/tools"
mkdir -m 700 "$tools"
fetch() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 120 --retry 2 -o "$tools/$1" "https://github.com/$2"
  printf '%s  %s\n' "$3" "$tools/$1" | sha256sum -c -
}
fetch osv google/osv-scanner/releases/download/v2.8.0/osv-scanner_linux_amd64 8ef2f8645e489d8801cfa658c6e7baca2a51e8972170a09e80bedd4ccb768494
fetch hadolint hadolint/hadolint/releases/download/v2.17.0/hadolint-linux-x86_64 f6b18723466c74b16396a3d9a7018a7822592978a7246ddb6f4e2de1357706b3
fetch zizmor.tgz zizmorcore/zizmor/releases/download/v1.33.1/zizmor-x86_64-unknown-linux-gnu.tar.gz 3e6a301c7a820a2501915f5a9de8c0486da82bdec7965f068477538a98743d43
fetch trivy.tgz aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6
tar -xzf "$tools/zizmor.tgz" -C "$tools" zizmor
tar -xzf "$tools/trivy.tgz" -C "$tools" trivy
chmod 700 "$tools/osv" "$tools/hadolint"
"$tools/zizmor" --offline .github/workflows
"$tools/osv" scan source --lockfile package-lock.json
"$tools/hadolint" infra/ci/Dockerfile infra/ci/Alpine.Dockerfile infra/containers/Dockerfile
node scripts/semgrep.mjs
