#!/usr/bin/env bash
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo '请提供项目测试结果里的 T6-3V3回放.webm 文件路径' >&2
  exit 1
fi
if [[ ! "$1" -ef "$dir/T6-3V3回放.webm" ]]; then
  cp "$1" "$dir/T6-3V3回放.webm"
fi
git show 37270c019fa7d766b16ef8809edda1748fec53bf:t3-intro-voice-sync.mp4 > "$dir/t3-intro-voice-sync.mp4"
git show 4dc486872a0c12aec69703bbd90192c58bd6dc85:assets/opening.mp4 > "$dir/original.mp4"
node "$dir/shoot.cjs"
node "$dir/cards.cjs"
bash "$dir/stock.sh"
node "$dir/mix.cjs"
node "$dir/assemble.cjs"
