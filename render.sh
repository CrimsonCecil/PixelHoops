#!/usr/bin/env bash
set -euo pipefail
export TMPPH="$(cd "$(dirname "$0")" && pwd)"
test -f qa/t3-alley-palm.cjs || { echo '从球员重塑版本的 PixelHoops 根目录运行'; exit 1; }
mkdir -p "$TMPPH/film"
git show 4dc486872a0c12aec69703bbd90192c58bd6dc85:assets/opening.mp4 > "$TMPPH/original.mp4"
node "$TMPPH/film.cjs" edit
node "$TMPPH/mix.cjs"
bash "$TMPPH/encode.sh"
cp "$TMPPH/film/spin-000.png" "$TMPPH/opening-cover.png"
