#!/usr/bin/env bash
# Everything about the iPhone app that can be checked without a Mac. Free: uses no Revyl minutes.
# Needs Docker and `npm ci`. Runs the core tests, the API client against a
# local smpl server with throwaway data, and a syntax check of every Swift file.
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE=swift:6.0
DATA=$(mktemp -d)
PORT=$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')

# No real credential reaches the test server, even if .env.local has one.
BLANK=(STRIPE_SECRET_KEY NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET
  R2_ENDPOINT R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET R2_PUBLIC_URL BACKUP_S3_BUCKET
  S3_ENDPOINT S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY S3_BUCKET S3_PUBLIC_URL
  RESEND_API_KEY EMAIL_WEBHOOK_URL CRON_SECRET OPENVERSE_CLIENT_ID OPENVERSE_CLIENT_SECRET)
(cd .. && exec setsid env "${BLANK[@]/%/=}" SMPL_DATA_DIR="$DATA" DECLUTTER_DATA_DIR="$DATA" NEXT_TELEMETRY_DISABLED=1 \
  node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p "$PORT") >"$DATA/server.log" 2>&1 &
SERVER=$!
HAD_AGENTS=$([ -e ../AGENTS.md ] && echo yes || true)
cleanup() {
  kill -- "-$SERVER" 2>/dev/null || true # the whole group: next starts a child
  wait "$SERVER" 2>/dev/null || true
  rm -rf "$DATA"
  # `next dev` writes this file when an agent runs it.
  [ -n "$HAD_AGENTS" ] || rm -f ../AGENTS.md
}
trap cleanup EXIT

swift_box() { docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e SMPL_TEST_SERVER="http://127.0.0.1:$PORT" -v "$PWD:/w" -w /w "$IMAGE" "$@"; }

echo "Checking PrivacyInfo.xcprivacy"
python3 -c '
import plistlib
with open("Smpl/PrivacyInfo.xcprivacy", "rb") as f:
    p = plistlib.load(f)
assert p.get("NSPrivacyTracking") is False, "NSPrivacyTracking must be false"
assert p.get("NSPrivacyAccessedAPITypes"), "NSPrivacyAccessedAPITypes missing"
assert p.get("NSPrivacyCollectedDataTypes"), "NSPrivacyCollectedDataTypes missing"
'

echo "Checking Swift syntax"
swift_box bash -c 'swiftc -frontend -parse $(find Core UI Smpl Share Widget Tests -name "*.swift")'

echo "Starting a local smpl server"
for _ in $(seq 120); do
  curl -fsS "http://127.0.0.1:$PORT/api/auth/session" >/dev/null 2>&1 && break
  kill -0 "$SERVER" 2>/dev/null || { cat "$DATA/server.log"; exit 1; }
  sleep 0.5
done

echo "Running the core and API tests"
swift_box swift test 2>&1 | grep -vE "^\[|started at|passed \(" || { tail -40 "$DATA/server.log"; exit 1; }
echo "Passed. The screens still need a Mac build: see DEVELOPMENT.md."
