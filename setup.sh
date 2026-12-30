#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then echo "已有 .env，未覆盖。"; exit 1; fi
if [ "$#" -lt 1 ]; then echo "用法  sh setup.sh lab.example.org [proxy]"; exit 1; fi
if command -v node >/dev/null 2>&1 && node -e 'process.exit(Number(process.versions.node.split(".")[0])>=18 ? 0 : 1)'; then
  exec node scripts/setup.mjs "$@"
fi
# A loaded application image can generate configuration without fetching Node.
image="${LAB_IMAGE:-fermentation-notes:5.12.0}"
if ! docker image inspect "$image" >/dev/null 2>&1; then image=node:24-bookworm-slim; fi
exec docker run --rm --network none --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work --entrypoint node "$image" scripts/setup.mjs "$@"
