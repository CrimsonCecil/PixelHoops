set -e
cd "$(dirname "$0")"
for p in "$@"; do
  n=$(ls f/$p*.png|wc -l)
  ffmpeg -nostdin -y -loglevel error -framerate 30 -i "f/$p%03d.png" -vf "fps=300/$n,scale=226:-2,tile=5x2" -frames:v 1 "$p.jpg"
done
