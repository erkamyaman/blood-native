#!/bin/bash
set -eu
for action in 'phone 3 3' 'phone 6 6' 'watch 11 5' 'phone 2 2' 'watch 10 3' 'phone 6 6'; do
  set -- $action
  echo "$2" > "$(cat /tmp/relay/$1-path)/Documents/relay-action"
  sleep 1.6
  for side in phone watch; do
    for n in {1..90}; do
      file=$(find "$(cat /tmp/relay/$side-path)/Library/Preferences" -name '*OrbitRelay*.plist'|head -1)
      actual=$(plutil -extract world raw "$file" 2>/dev/null || true)
      if test "$actual" = "$3"; then break; fi
      sleep 0.25
    done
    echo "$1 $2 -> $side $actual (expected $3)"
    test "$actual" = "$3"
  done
done
