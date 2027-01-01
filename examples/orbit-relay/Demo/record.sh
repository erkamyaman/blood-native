#!/bin/bash
set -eu
cd /tmp/relay
PData=$(cat phone-path)
WData=$(cat watch-path)
emit() { echo "$2" > "$1/Documents/relay-action"; }
emit "$PData" 2
sleep 2
xcrun simctl io "$P" recordVideo --force --codec=h264 --mask=black phone.mov >p.capture 2>&1 & p=$!
xcrun simctl io "$W" recordVideo --force --codec=h264 --mask=black watch.mov >w.capture 2>&1 & w=$!
trap 'kill -INT "$p" "$w" 2>/dev/null || true' EXIT
for n in {1..80}; do
    if grep -qi "recording" p.capture && grep -qi "recording" w.capture; then break; fi
    sleep .2
done
date +%T
sleep 2
emit "$WData" 10
sleep 3
emit "$PData" 6
sleep 3
emit "$WData" 11
sleep 3
emit "$PData" 2
sleep 3
kill -INT "$p" "$w"
wait "$p" || true
wait "$w" || true
trap - EXIT
tail -3 p.capture; tail -3 w.capture
