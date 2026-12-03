#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

VERSION="$(node -e 'const c=require("./src-tauri/tauri.conf.json"); console.log(c.version)')"
APP_PATH="$ROOT_DIR/src-tauri/target/release/bundle/macos/Momaid.app"
DMG_DIR="$ROOT_DIR/src-tauri/target/release/bundle/dmg"
DMG_PATH="$DMG_DIR/Momaid_${VERSION}_aarch64.dmg"
ZIP_PATH="$DMG_DIR/Momaid_${VERSION}_aarch64.zip"

echo "==> [1/4] Building Momaid.app v${VERSION}..."
npm run tauri build -- --bundles app

if [[ ! -d "$APP_PATH" ]]; then
  echo "ERROR: Momaid.app not found at $APP_PATH" >&2
  exit 1
fi

echo "==> [2/4] Applying ad-hoc deep code signature & verifying bundle..."
codesign --force --deep --sign - "$APP_PATH"
codesign --verify --deep --strict --verbose=2 "$APP_PATH"
codesign -dv --verbose=2 "$APP_PATH" 2>&1 | grep -E "Identifier=|Signature=|Info\.plist=|Sealed Resources=" || true

echo "==> [3/4] Creating signed DMG and ZIP from signed Momaid.app..."
mkdir -p "$DMG_DIR"
STAGE_DIR="$(mktemp -d /tmp/momaid-dmg-stage.XXXXXX)"
trap 'rm -rf "$STAGE_DIR"' EXIT
rsync -a "$APP_PATH" "$STAGE_DIR/"
ln -s /Applications "$STAGE_DIR/Applications"

rm -f "$DMG_PATH" "$ZIP_PATH"
hdiutil create \
  -volname "Momaid" \
  -srcfolder "$STAGE_DIR" \
  -ov \
  -format UDZO \
  -imagekey zlib-level=9 \
  "$DMG_PATH"
codesign --force --sign - "$DMG_PATH" 2>/dev/null || true

ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "$ZIP_PATH"

echo "==> [4/4] Verifying unpacked ZIP signature..."
VERIFY_DIR="$(mktemp -d /tmp/momaid-zip-verify.XXXXXX)"
trap 'rm -rf "$STAGE_DIR" "$VERIFY_DIR"' EXIT
ditto -x -k "$ZIP_PATH" "$VERIFY_DIR"
codesign --verify --deep --strict --verbose=2 "$VERIFY_DIR/Momaid.app"

echo "==> Done:"
stat -f "%N %z bytes" "$DMG_PATH" "$ZIP_PATH"
