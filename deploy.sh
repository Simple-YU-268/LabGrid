#!/bin/sh
# Run from an unpacked Docker bundle, or from a source checkout.
set -eu
cd "$(dirname "$0")"
if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  echo "用法  sh deploy.sh lab.example.org [proxy]  或  sh deploy.sh localhost" >&2
  exit 1
fi
domain=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')
mode=${2:-https}
case "$mode" in https|proxy) ;; *) echo '仅支持 https 或 proxy 模式' >&2; exit 1;; esac
case "$domain" in ''|*[!a-z0-9.-]*|.*|*..*|*.) echo '请输入不带协议和路径的独立域名。' >&2; exit 1;; esac
origin="https://$domain"
profile=https
if [ "$domain" = localhost ]; then
  origin=http://localhost:3000
  mode=proxy
fi
if [ "$mode" = proxy ]; then profile=''; fi
if [ -e .env ]; then
  if ! grep -Fqx "LAB_ORIGIN=$origin" .env || ! grep -Fqx "COMPOSE_PROFILES=$profile" .env; then
    echo '现有 .env 与请求的域名或代理模式不一致，未更改。请核对配置。' >&2
    exit 1
  fi
fi
docker compose version >/dev/null
set -- -f compose.yaml
if [ -f image.sha256 ]; then
  # This file is included only in the prebuilt single-architecture bundle.
  count=$(wc -l < image.sha256)
  [ "$count" -eq 1 ] && grep -Eq '^[a-f0-9]{64}  fermentation-notes-[0-9]+\.[0-9]+\.[0-9]+-(amd64|arm64)\.tar$' image.sha256 || { echo '校验文件格式错误。' >&2; exit 1; }
  archive=$(awk '{print $2}' image.sha256)
  arch=$(docker version --format '{{.Server.Arch}}')
  case "$archive" in *-"$arch".tar) ;; *) echo "请下载 $arch 架构的镜像包。" >&2; exit 1;; esac
  if command -v sha256sum >/dev/null 2>&1; then sha256sum -c image.sha256; else shasum -a 256 -c image.sha256; fi
  docker load -i "$archive"
  version=${archive#fermentation-notes-}
  version=${version%-$arch.tar}
  export LAB_IMAGE="fermentation-notes:$version"
  docker image inspect "$LAB_IMAGE" >/dev/null
  set -- "$@" -f compose.image.yaml
  build=--no-build
else
  if [ ! -f Dockerfile ]; then echo '请在完整的部署包内运行。' >&2; exit 1; fi
  build=--build
fi
if [ ! -f .env ]; then sh setup.sh "$domain" "$mode"; fi
if [ "$mode" = proxy ]; then set -- "$@" -f compose.proxy.yaml; fi
docker compose "$@" config --quiet
docker compose "$@" up -d "$build" --wait --wait-timeout 150
printf '应用已启动。\n站点 %s\n全新安装使用 admin / password，公网首次改密需 .env 中的 LAB_SETUP_CODE。已有账号使用原凭据。\n' "$origin"
if [ "$mode" = proxy ] && [ "$domain" != localhost ]; then echo '请将 HTTPS 反向代理指向 127.0.0.1:3000。'; fi
