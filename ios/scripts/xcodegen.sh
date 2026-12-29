#!/usr/bin/env bash
# Rebuilds Smpl.xcodeproj from project.yml on Linux. Needs Docker, not a Mac.
# Run it after adding, moving or deleting a Swift file. The first run builds
# XcodeGen (a few minutes) and keeps it in ~/.cache/smpl-ios.
set -euo pipefail

version=2.44.1
ios="$(cd "$(dirname "$0")/.." && pwd)"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/smpl-ios/xcodegen-$version"
in_swift() { docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e USER=smpl -v "$cache:/x" "$@"; }

if [ ! -x "$cache/.build/release/xcodegen" ]; then
  rm -rf "$cache"
  mkdir -p "$(dirname "$cache")"
  git clone --quiet --depth 1 --branch "$version" https://github.com/yonaskolb/XcodeGen.git "$cache"
  in_swift -w /x swift:6.0 swift build -c release --product xcodegen
fi
# XcodeGen looks for its default build settings next to itself.
ln -sfn /x/SettingPresets "$cache/.build/release/SettingPresets"
in_swift -v "$ios:/ios" -w /ios swift:6.0 /x/.build/release/xcodegen generate
