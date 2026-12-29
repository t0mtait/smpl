#!/usr/bin/env bash
# Puts the app on a Revyl cloud iPhone. SIMULATOR MINUTES ARE LIMITED: run
# scripts/check.sh and the iOS workflow first, plan what to look at, and
# always finish with `scripts/preview.sh stop`.
#
#   scripts/preview.sh status        minutes left, and what is running
#   scripts/preview.sh start [zip]   start with the CI build of this commit, or a given .app.zip
#   scripts/preview.sh stop          stop this folder's simulator and prove nothing is running
set -euo pipefail
cd "$(dirname "$0")/.."

app=0a55dfa1-317b-4954-bb23-87670035a38c
idle_seconds=300

status() {
  revyl billing status
  echo "Running simulators (must be [] when you are done):"
  revyl device list --json
}

case "${1:-}" in
  status) status ;;
  start)
    zip="${2:-}"
    if [ -z "$zip" ]; then
      commit=$(git rev-parse HEAD)
      run=$(gh run list --workflow ios.yml --commit "$commit" --status success --limit 1 --json databaseId --jq '.[0].databaseId // empty')
      [ -n "$run" ] || { echo "No green iOS build for $commit yet. Push it and wait for the iOS workflow."; exit 1; }
      folder=$(mktemp -d)
      trap 'rm -rf "$folder"' EXIT
      gh run download "$run" --name Smpl.app --dir "$folder"
      zip="$folder/Smpl.app.zip"
    fi
    revyl device start --platform ios --app "$app" --file "$zip" --timeout "$idle_seconds" --open=false
    echo "MINUTES ARE NOW BEING USED. Finish with: scripts/preview.sh stop"
    ;;
  stop)
    revyl device stop || true
    status
    ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
