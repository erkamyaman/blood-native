#!/bin/sh
set -eu
exec "$(dirname "$BLOOD_NATIVE_CLANG")/lld" -flavor wasm "$@"
