#!/bin/bash
set -e
cd /tmp/relay
xcrun simctl io "$P" screenshot phone.png 2>/dev/null &
xcrun simctl io "$W" screenshot watch.png 2>/dev/null &
wait
ffmpeg -loglevel error -y -i phone.png -i watch.png -i matte0.png -filter_complex '[0]scale=492:1068,pad=1200:1200:72:66[ph];[ph][1]overlay=700:388[k];[2]scale=1200:1200[m];[k][m]overlay,scale=700:700' -frames:v 1 check.png
