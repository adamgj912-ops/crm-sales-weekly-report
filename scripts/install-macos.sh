#!/bin/sh
# Download locations from citrolabs/ego-lite aa6659cf86bb3e0e16625baa1d5785bbad0e38f5.
set -eu
PATH=/usr/bin:/bin:/usr/sbin:/sbin
export PATH
fail() { printf '%s\n' "$*" >&2; exit 1; }
[ "$(uname -s)" = Darwin ] || fail 'macOS required'
case "$#" in
    0) mode=install ;;
    1) case "$1" in
           --check) mode=check ;;
           --verify-download) mode=verify ;;
           *) fail 'Expected --check or --verify-download' ;;
       esac ;;
    *) fail 'No arguments expected' ;;
esac
verify_app() {
    [ -d "$1" ] && [ ! -L "$1" ] || fail 'Expected an application bundle'
    codesign --verify --deep --strict -R='anchor apple generic and identifier "com.citrolabs.ego.lite" and certificate leaf[subject.OU] = "JGQLC6YQYJ"' "$1"
    spctl --assess --type execute "$1"
}
for base in /Applications "$HOME/Applications"; do
    if [ "$mode" = verify ]; then break; fi
    app="$base/ego lite.app"
    if [ -e "$app" ] || [ -L "$app" ]; then
        verify_app "$app"
        printf 'Verified existing app: %s\n' "$app"
        if [ "$mode" = install ]; then open "$app"; fi
        exit 0
    fi
done
[ "$mode" != check ] || fail 'ego lite not installed'
case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64
        if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then arch=arm64; fi ;;
    *) fail 'Unsupported Mac architecture' ;;
esac
base=/Applications
if [ "$mode" = verify ]; then
    base=${TMPDIR:-/tmp}
elif [ ! -w "$base" ]; then
    base="$HOME/Applications"
    mkdir -p "$base"
fi
app="$base/ego lite.app"
work=$(mktemp -d "$base/.crm-ego.XXXXXXXX")
mount="$work/mount"
cleanup() {
    if [ -d "$mount" ]; then
        hdiutil detach "$mount" -quiet || fail "Could not detach image. Check mount before cleanup: $work"
    fi
    rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
curl --proto '=https' --proto-redir '=https' --fail --show-error --location --retry 2 \
    --connect-timeout 20 --max-time 600 -o "$work/ego.dmg" \
    "https://cdn.ego.app/setup/macos/$arch/egolite-fHoqgZ74bOEM.dmg"
hdiutil attach "$work/ego.dmg" -readonly -nobrowse -mountpoint "$mount"
source="$mount/ego lite.app"
[ -d "$source" ] && [ ! -L "$source" ] || fail 'Unexpected disk image layout'
# Do not copy Finder resource forks from the image. Preserve quarantine and
# verify the complete staged bundle before it is moved or launched.
ditto --norsrc --qtn "$source" "$work/ego lite.app"
verify_app "$work/ego lite.app"
if [ "$mode" = verify ]; then
    printf 'Verified downloaded and staged app. No installation performed.\n'
    exit 0
fi
[ ! -e "$app" ] && [ ! -L "$app" ] || fail 'Target already exists'
mv -n "$work/ego lite.app" "$app"
[ ! -e "$work/ego lite.app" ] || fail 'Unable to move staged application'
open "$app"
printf 'Complete onboarding, then check ego-browser.\n'
