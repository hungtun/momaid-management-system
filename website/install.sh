#!/bin/bash
# Momaid one-line installer for macOS (Apple Silicon)
#
#   curl -fsSL https://momaid.vercel.app/install.sh | bash

set -euo pipefail

MANIFEST_URL="https://momaid.vercel.app/latest.json"
RELEASE_PREFIX="https://github.com/hungtun/momaid-management-system/releases/download/"

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

main() {
  [ "$(uname -s)" = "Darwin" ] || fail "Bộ cài này chỉ dành cho macOS."
  [ "$(uname -m)" = "arm64" ] || fail "Momaid hiện hỗ trợ máy Mac Apple Silicon (M1 trở lên)."

  say "Đang kiểm tra phiên bản Momaid mới nhất..."
  local manifest url
  manifest="$(curl -fsSL "$MANIFEST_URL")" || fail "Không kết nối được tới $MANIFEST_URL"
  url="$(printf '%s' "$manifest" | grep -o '"browser_download_url": *"[^"]*_aarch64\.dmg"' | head -n 1 | sed -E 's/.*"(https:[^"]+)"$/\1/')"
  case "$url" in
    "$RELEASE_PREFIX"*.dmg) ;;
    *) fail "Đường dẫn tải về trong manifest không hợp lệ: ${url:-<empty>}" ;;
  esac
  local version
  version="$(printf '%s' "$manifest" | grep -o '"tag_name": *"[^"]*"' | head -n 1 | sed -E 's/.*"(v[^"]+)"$/\1/')"

  local work mount
  work="$(mktemp -d "${TMPDIR:-/tmp}/momaid-install.XXXXXX")"
  mount="$work/mnt"
  mkdir -p "$mount"
  trap 'hdiutil detach -force "'"$mount"'" >/dev/null 2>&1 || true; rm -rf "'"$work"'"' EXIT

  say "Đang tải Momaid ${version:-} ..."
  curl -fL --progress-bar --retry 2 --connect-timeout 20 -o "$work/Momaid.dmg" "$url" \
    || fail "Tải về thất bại. Vui lòng kiểm tra kết nối mạng."

  say "Đang giải nén ứng dụng..."
  hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mount" "$work/Momaid.dmg" >/dev/null 2>&1 \
    || fail "Không thể mở file ảnh đĩa DMG."
  local src
  src="$(find "$mount" -maxdepth 1 -name '*.app' -print -quit)"
  [ -n "$src" ] || fail "Không tìm thấy Momaid.app bên trong DMG."

  local dest_dir="${MOMAID_INSTALL_DIR:-/Applications}"
  if [ -z "${MOMAID_INSTALL_DIR:-}" ] && [ ! -w "$dest_dir" ]; then
    dest_dir="$HOME/Applications"
  fi
  mkdir -p "$dest_dir"
  local dest="$dest_dir/Momaid.app"

  if [ -z "${MOMAID_INSTALL_DIR:-}" ] && pgrep -x Momaid >/dev/null 2>&1; then
    say "Đang đóng Momaid đang chạy..."
    osascript -e 'tell application "Momaid" to quit' >/dev/null 2>&1 || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      pgrep -x Momaid >/dev/null 2>&1 || break
      sleep 0.5
    done
  fi

  say "Đang cài đặt vào $dest_dir ..."
  rm -rf "$dest"
  ditto "$src" "$dest" || fail "Không thể chép Momaid vào $dest_dir"
  xattr -dr com.apple.quarantine "$dest" 2>/dev/null || true

  say "Momaid ${version:-} đã được cài đặt vào $dest_dir"
  if [ -z "${MOMAID_NO_OPEN:-}" ]; then
    open "$dest" || true
  fi
}

main "$@"
