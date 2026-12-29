#!/bin/bash
set -euo pipefail
for failure in 1 0; do
    SIMCTL_CHILD_FAIL_OPEN="$failure" "$(dirname "$0")/scene.sh" "${1:-booted}" Recovery recovery standalone/ios/tests/trap/Recovery.h standalone/ios/tests/trap/Recovery.swift
done
