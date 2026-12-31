#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  android) out=.build/android ;;
  ios-sim) out=.build/standalone ;;
  ios) out=.build/standalone/device ;;
  *) echo 'Expected android, ios-sim or ios' >&2; exit 2 ;;
esac
standalone/plasma build --compact "$1" standalone/nearby
(cd "$out/project" && blood test app)
if [ "$1" = android ]; then
  python3 - "$out/Tour.apk" <<'PY'
from zipfile import ZipFile
import sys
with ZipFile(sys.argv[1]) as apk:
    dex = apk.read('classes.dex')
    for name in ('BluetoothLE','TagReader'):
        assert f'Ldev/bloodnative/tour/{name};'.encode() in dex
PY
elif [ "$1" = ios ]; then
  python3 - "$out/identifier.plist" <<'PY'
from pathlib import Path
import plistlib
import sys
assert plistlib.loads(Path(sys.argv[1]).read_bytes())['com.apple.developer.nfc.readersession.formats'] == ['TAG']
PY
  links=$(xcrun otool -L "$out/Tour.app/Tour")
  grep -q CoreNFC <<< "$links"
  grep -q CoreBluetooth <<< "$links"
else
  codesign --verify "$out/Tour.app"
fi
