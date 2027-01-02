#!/bin/bash
set -eu
cd /tmp/relay
ffmpeg -loglevel error -y -ss "${1:-0}" -i phone.mov -ss "${2:-0}" -i watch.mov -i matte0.png -i matte1.png -i matte2.png -filter_complex "
[0:v]setpts=PTS-STARTPTS,fps=30,scale=492:1068:flags=lanczos,setsar=1,pad=1200:1200:72:66[phone];
[1:v]setpts=PTS-STARTPTS,fps=30,scale=374:446,setsar=1[watch];
[phone][watch]overlay=700:388:shortest=1,split=3[b0][b1][b2];
[2:v]scale=1200:1200[m0];[3:v]scale=1200:1200[m1];[4:v]scale=1200:1200[m2];
[b0][m0]overlay[o];[b1][m1]overlay[w];[b2][m2]overlay[p];
[o][w]overlay=enable='between(t,1.6,4.4)+between(t,7.6,10.4)'[k];
[k][p]overlay=enable='between(t,4.6,7.4)+between(t,10.6,13.5)',format=yuv420p[out]" -map '[out]' -t 13.5 -an -c:v libx264 -threads 5 -preset veryfast -crf 16 -movflags +faststart "$HOME/Desktop/Orbit-Relay.mp4"
