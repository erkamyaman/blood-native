#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  ios) out=.build/standalone/device ;;
  ios-sim) out=.build/standalone ;;
  android) out=.build/android ;;
  *) echo 'Expected ios, ios-sim or android' >&2; exit 2 ;;
esac
standalone/plasma build --compact "$1" standalone/widget
(cd "$out/project" && blood test app)
if [ "$1" = android ]; then
  python3 - "$out/Tour.apk" <<'PY'
import sys
from zipfile import ZipFile
with ZipFile(sys.argv[1]) as apk:
    assert {'res/layout/plasma_widget.xml', 'res/xml/plasma_widget.xml'} <= set(apk.namelist())
    assert b'Ldev/bloodnative/tour/PlasmaWidget;' in apk.read('classes.dex')
PY
else
  app="$out/Tour.app"
  widget="$app/PlugIns/PlasmaWidget.appex/PlasmaWidget"
  symbols=$(xcrun nm "$widget")
  grep -Eq ' U _NSExtensionMain$' <<< "$symbols"
  grep -Eq ' T _main$' <<< "$symbols"
  if [ "$1" = ios-sim ]; then codesign --verify --deep "$app"; fi
fi
