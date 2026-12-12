set -e
cd "$(dirname "$0")"
for spec in 'curry 12.24' 'james 15.31'; do
  set -- $spec
  ffmpeg -nostdin -v error -y -ss "$2" -i t3-intro-voice-sync.mp4 -vf 'crop=944:530:8:62,setpts=(PTS-STARTPTS)*1.088,fps=30,scale=960:540:flags=neighbor' -frames:v 75 -start_number 0 "f/$1%03d.png"
done
ffmpeg -nostdin -v error -y -ss 4.58 -i T6-3V3回放.webm -vf 'crop=1024:576:94:42,setpts=PTS-STARTPTS,fps=30,scale=960:540' -frames:v 113 -start_number 0 'f/team%03d.png'
ffmpeg -nostdin -v error -y -ss 23 -i original.mp4 -vf 'scale=960:540:flags=lanczos' -frames:v 90 -start_number 0 'f/logo%03d.png'
