#!/usr/bin/env bash
set -euo pipefail

BLOOD_ONLY=false
if (( $# == 1 )) && [[ "$1" == "--blood-only" ]]; then
  BLOOD_ONLY=true
elif (( $# != 0 )); then
  printf 'Usage: %s [--blood-only]\n' "$0" >&2
  exit 2
fi

REPO_ROOT="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
export BLOOD_TOOLCHAIN="${BLOOD_TOOLCHAIN:-0.0.28}"

if [[ -n "${HOME:-}" && -d "$HOME/.blood/bin" ]]; then
  export PATH="$HOME/.blood/bin:$PATH"
fi

resolve_blood() {
  local candidate=""
  if [[ -n "${BLOOD:-}" ]]; then
    candidate="$BLOOD"
  elif command -v node >/dev/null 2>&1; then
    candidate="$(node --input-type=module -e '
      import { pathToFileURL } from "node:url";
      const mod = await import(pathToFileURL(process.argv[1]).href);
      console.log(mod.findBlood());
    ' "$REPO_ROOT/packages/blood-native/tools/toolchain.mjs" 2>/dev/null || true)"
  fi

  if [[ -z "${BLOOD:-}" && ( ! -f "$candidate" || ! -x "$candidate" ) ]]; then
    candidate="$(command -v blood || true)"
    if [[ -n "${HOME:-}" && ( ! -f "$candidate" || ! -x "$candidate" ) ]]; then
      for candidate in "$HOME/.blood/bin/blood" "$HOME/.local/bin/blood"; do
        if [[ -f "$candidate" && -x "$candidate" ]]; then break; fi
      done
    fi
  fi

  if [[ -z "$candidate" || ! -f "$candidate" || ! -x "$candidate" ]]; then
    echo "error: Blood executable not found (set BLOOD or install Blood on PATH)" >&2
    exit 1
  fi

  if [[ "$candidate" != /* ]]; then
    candidate="$(CDPATH= cd -- "$(dirname -- "$candidate")" && pwd)/$(basename -- "$candidate")"
  fi

  printf '%s\n' "$candidate"
}

BLOOD_BIN="$(resolve_blood)"
export BLOOD="$BLOOD_BIN"

echo "==> blood --version ($BLOOD_BIN)"
"$BLOOD_BIN" --version

echo "==> blood/ check"
(cd "$REPO_ROOT/blood" && "$BLOOD_BIN" check)

echo "==> blood/ lint"
(cd "$REPO_ROOT/blood" && "$BLOOD_BIN" lint)

echo "==> blood/ test"
(cd "$REPO_ROOT/blood" && "$BLOOD_BIN" test)

echo "==> blood/ test --release --guard"
(cd "$REPO_ROOT/blood" && "$BLOOD_BIN" test --release --guard)

echo "==> blood/ test --asan"
(cd "$REPO_ROOT/blood" && "$BLOOD_BIN" test --asan)

if [[ "$BLOOD_ONLY" == "false" ]]; then
  echo "==> TypeScript check"
  (cd "$REPO_ROOT" && npm run check)

  echo "==> Host tests"
  (cd "$REPO_ROOT" && npm run test:host)

  echo "==> Example workspace tests"
  (cd "$REPO_ROOT" && npm run test:examples)

  echo "==> Docs examples check"
  (cd "$REPO_ROOT" && npm run test:docs)
fi

echo "==> verify.sh passed"
