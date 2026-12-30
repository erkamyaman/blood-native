#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/.blood-native"
cp -R blood/native "$work/.blood-native/"
cp -R standalone/unlock/src "$work/"
cd "$work"
echo 'Workspace { members: ["src", ".blood-native/native"], toolchain: "0.0.26" }' > workspace.blood
blood test app
