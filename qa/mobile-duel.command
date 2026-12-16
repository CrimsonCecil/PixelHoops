#!/bin/zsh
# 从 Finder 双击即可启动，仅使用本机临时数据库。
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}/.."
export PORT="${PORT:-8191}" HOST=0.0.0.0 STATIC_DIR="$PWD" DB_FILE=:memory:
iface=$(route -n get default 2>/dev/null | awk '/interface:/ {print $2}') || true
ip=$(ipconfig getifaddr "${iface:-en0}" 2>/dev/null || ipconfig getifaddr en0 2>/dev/null || echo 127.0.0.1)
url="http://$ip:$PORT/"
if curl --silent --max-time 1 "http://127.0.0.1:$PORT/" | grep -q 'mobile-duel.css'; then
  echo "试玩已启动。手机连接同一 Wi-Fi 后打开 $url"
  open "$url"
  exit 0
fi
if ! node -e 'const [a,b] = process.versions.node.split(".").map(Number); process.exit(a>22 || a===22 && b>=13 ? 0 : 1)' 2>/dev/null; then
  echo '需要 Node.js 22.13 或更高版本。'
  exit 1
fi
if [[ ! -d tencent/node_modules/ws ]]; then
  npm ci --prefix tencent --no-audit --no-fund
fi
# 仅限本机试玩，镜头管理凭据和手机版预设单独放在静态站点之外。
camera_dir="$HOME/Library/Application Support/PixelHoops/mobile-1v1"
mkdir -p -m 700 "$camera_dir"
if [[ ! -s "$camera_dir/key" ]]; then
  (umask 077; openssl rand -hex 24 > "$camera_dir/key")
fi
export PH_MOBILE_CAMERA_TOKEN="$(cat "$camera_dir/key")"
export PH_MOBILE_CAMERA_FILE="$camera_dir/default.json"
echo "Pixel Hoops · 1V1"
echo "手机连接同一 Wi-Fi 后打开 $url"
echo "按 Control + C 停止本次服务。"
if [[ "${PH_NO_OPEN:-0}" != 1 ]]; then
  (sleep 1; open "$url") &
fi
exec node tencent/server.mjs
