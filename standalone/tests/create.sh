#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
"$root/standalone/plasma" create firstapp
"$root/standalone/plasma" create --minimal leanapp
"$root/standalone/plasma" kits leanapp | grep -Fx 'Included kits  none'
"$root/standalone/plasma" kits firstapp | grep -Fx 'Excluded kits  none'
test -f firstapp/src/main.blood
test "$(cat firstapp/plasma.json)" = "{}"
test -f firstapp/src/package.blood
BLOOD_APP="$tmp/firstapp"
source "$root/standalone/identity.sh"
test "$android_id" = dev.bloodnative.plasma.firstapp
test "$ios_id" = "$android_id"
test "$scheme" = plasmafirstapp
rm firstapp/plasma.json
mkdir firstapp/plasma.json
if (source "$root/standalone/identity.sh") 2>/dev/null; then exit 1; fi
rmdir firstapp/plasma.json
ln -s missing firstapp/plasma.json
if (source "$root/standalone/identity.sh") 2>/dev/null; then exit 1; fi
rm firstapp/plasma.json
echo existing > firstapp/src/main.blood
for name in firstapp 'first app' 123 ../outside 'bad&name'; do
  if "$root/standalone/plasma" create "$name" 2>/dev/null; then exit 1; fi
done
test "$(cat firstapp/src/main.blood)" = existing
echo 'bad&name' > firstapp/plasma.name
if (source "$root/standalone/identity.sh") 2>/dev/null; then exit 1; fi
BLOOD_APP="$root/examples/tour"
source "$root/standalone/identity.sh"
test "$android_id" = dev.bloodnative.tour
test "$ios_id" = dev.bloodnative.tour.standalone
test "$scheme" = bloodtour
mkdir -p "$tmp/standalone/ios"
cp "$root"/standalone/{build,run} "$tmp/standalone/"
printf '%s\n' '#!/bin/bash' 'exit 0' > "$tmp/standalone/ios/run.sh"
chmod +x "$tmp/standalone/ios/run.sh"
for entry in build run; do
  if "$tmp/standalone/$entry" ios "$tmp/not-an-app" 2>/dev/null; then exit 1; fi
done
echo "Passed creation, validation, app identity and Tour defaults"
mkdir -p "$tmp/standalone/android"
cp "$root/standalone/"{plasma,identity.sh,record,prepare.sh} "$tmp/standalone/"
mkdir -p "$tmp/blood" "$tmp/examples/tour"
cp -R "$root/standalone/"{recording,layout,host} "$tmp/standalone/"
cp -R "$root/blood/native" "$tmp/blood/"
mkdir -p "$tmp/examples/counter"
cp -R "$root/examples/counter/src" "$tmp/examples/counter/"
cd "$tmp"
if standalone/plasma record android examples/counter screen/count physical-device 2>/dev/null; then exit 1; fi
if standalone/plasma record ios examples/counter 'bad"path' booted 2>/dev/null; then exit 1; fi
export BLOOD_APP="$PWD/examples/counter"
source standalone/identity.sh
test "$ios_id" = "$android_id"
test "$ios_id" != dev.bloodnative.tour
test "$scheme" != bloodtour
first="$ios_id"
first_scheme="$scheme"
(
  BLOOD_APP="$tmp/firstapp"
  echo "local${first#dev.bloodnative.local.app}" > "$BLOOD_APP/plasma.name"
  source standalone/identity.sh
  test "$scheme" != "$first_scheme"
)
mkdir -p "$tmp/another/counter"
ln -s "$BLOOD_APP" "$tmp/alias"
(
  BLOOD_APP="$tmp/alias"
  source standalone/identity.sh
  test "$ios_id" = "$first"
  test "$scheme" = "$first_scheme"
  BLOOD_APP="$tmp/another/counter"
  source standalone/identity.sh
  test "$ios_id" != "$first"
  test "$scheme" != "$first_scheme"
)
export PLASMA_TRACE_PATH=screen/count
source standalone/identity.sh
counter="$ios_id"
(
  BLOOD_APP="$PWD/examples/tour"
  source standalone/identity.sh
  test "$counter" != "$ios_id"
)
for folder in standalone android; do
  work="$PWD/.build/$folder-record/project"
  standalone/prepare.sh "$work"
  grep -q 'screen/count' "$work/.blood-native/native/debug_trace.blood"
  grep -q 'v.record_interactions()' "$work/.blood-native/host/host.blood"
  diff -r "$BLOOD_APP/src" "$work/src"
  work="$PWD/.build/$folder/project"
  standalone/prepare.sh "$work"
  test ! -e "$work/.blood-native/native/debug_trace.blood"
  cmp standalone/host/host.blood "$work/.blood-native/host/host.blood"
done
echo 'Passed recorder isolation and clean normal builds'
