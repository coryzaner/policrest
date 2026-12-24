#!/usr/bin/env bash
# Publish the image ghcr.io/<GITHUB_OWNER>/policrest-azure.
# Tags the full 40-character git SHA and latest. Reads the token from GHCR_TOKEN only.
# The workflow sets GHCR_TOKEN from GITHUB_TOKEN, GHCR_IMAGE from github.repository, and GHCR_SHA from github.sha.
# Does not accept the token as an argument, and does not print it.
set -euo pipefail

if [[ -z "${GHCR_TOKEN:-}" ]]; then
  echo "GHCR_TOKEN is required. The publish workflow sets it from GITHUB_TOKEN. Do not pass a token as an argument." >&2
  exit 1
fi

if [[ -z "${GHCR_IMAGE:-}" || -z "${GHCR_USERNAME:-}" ]]; then
  echo "GHCR_IMAGE and GHCR_USERNAME are required. The publish workflow sets them from the repository and actor." >&2
  exit 1
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

image="${GHCR_IMAGE}"
username="${GHCR_USERNAME}"
sha="${GHCR_SHA:-$(git rev-parse HEAD)}"
if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Refusing to tag '${sha}'. The image tag must be the full 40-character git SHA." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "warning: working tree is dirty. The SHA tag will not match every file in this image." >&2
fi

echo "Publishing ${image}:${sha} and ${image}:latest"
echo "$GHCR_TOKEN" | DOCKER_BUILDKIT=1 docker login ghcr.io --username "$username" --password-stdin >/dev/null
DOCKER_BUILDKIT=1 docker build --tag "${image}:${sha}" --tag "${image}:latest" "$root"
docker push "${image}:${sha}"
docker push "${image}:latest"
docker logout ghcr.io >/dev/null || true
echo "Published ${image}:${sha} and ${image}:latest"
