#!/usr/bin/env bash
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
git show 4dc486872a0c12aec69703bbd90192c58bd6dc85:assets/opening.mp4 > "$dir/original.mp4"
node "$dir/shoot.cjs"
node "$dir/cards.cjs"
node "$dir/five.cjs"
ffmpeg -nostdin -v error -y -ss 24.3 -i "$dir/original.mp4" -vf 'scale=960:540:flags=neighbor,fps=30' -frames:v 39 -start_number 0 "$dir/f/logo%03d.png"
node "$dir/mix.cjs"
node "$dir/assemble.cjs"
node "$dir/gallery.cjs"
