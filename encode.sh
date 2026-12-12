set -e
dst="$TMPPH/opening.mp4"
cd "$TMPPH"
ffmpeg -y -v error -framerate 30 -i film/spin-%03d.png -framerate 30 -i film/lob-%03d.png -framerate 30 -i film/slam-%03d.png -ss 23 -i original.mp4 -f s16le -ar 48000 -ac 2 -i opening.pcm -filter_complex '[0:v][1:v][2:v]concat=n=3:v=1:a=0,scale=960:540:flags=neighbor:out_color_matrix=bt709,setsar=1,format=yuv420p,fps=30[v];[3:v]scale=960:540:flags=lanczos,setsar=1,format=yuv420p,fps=30[t];[v][t]concat=n=2:v=1:a=0[out];[4:a]volume=4.8dB,alimiter=limit=.87:attack=4:release=70:level=0:latency=1[a]' -map '[out]' -map '[a]' -t 13 -fps_mode cfr -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -g 60 -c:a aac -b:a 160k -movflags +faststart "$dst"
ffprobe -loglevel error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,nb_frames "$dst"
ffmpeg -loglevel error -y -i "$dst" -vf 'fps=1,scale=282:-2,tile=4x4' -frames:v 1 sample.jpg
