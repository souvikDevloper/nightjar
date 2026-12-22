#!/usr/bin/env bash
# Runs a shift and starts it again when the process dies, until the shift itself says it is over.
# Each start carries on from the log and the checkpoints. usage: scripts/keep-going.sh [--files a,b]
cd "$(dirname "$0")/.." || exit 1

for start in $(seq 1 20); do
  npm run --silent night -- "$@"
  code=$?
  # 0: the shift is over. 130: a person pressed Ctrl+C twice.
  if [[ $code -eq 0 || $code -eq 130 ]]; then
    exit "$code"
  fi
  echo "$(date -u +%FT%TZ) start $start ended with code $code; starting again in 60 s"
  sleep 60
done

echo "Gave up after 20 starts" >&2
exit 1
