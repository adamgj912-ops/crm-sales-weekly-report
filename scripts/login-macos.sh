#!/bin/sh
# Open only the fixed CRM home in an ordinary ego window, outside TaskSpace.
set -eu
PATH=/usr/bin:/bin:/usr/sbin:/sbin
export PATH
[ "$#" -eq 1 ] || exit 2
case "$#:$1" in
    1:--open|1:--check) ;;
    *) exit 2 ;;
esac
for base in /Applications "$HOME/Applications"; do
    app="$base/ego lite.app"
    bin="$app/Contents/MacOS/ego lite"
    [ -x "$bin" ] || continue
    [ ! -L "$app" ] && [ ! -L "$bin" ] || exit 1
    codesign --verify --strict -R='anchor apple generic and identifier "com.citrolabs.ego.lite" and certificate leaf[subject.OU] = "JGQLC6YQYJ"' "$app"
    if [ "$1" = --check ]; then
        printf 'Verified ego application. No window requested.\n'
        exit 0
    fi
    # ego is already running the task. Forward a new-window request to it.
    "$bin" --new-window 'https://crm.wpglb.com/' >/dev/null 2>&1
    open -a "$app"
    printf 'CRM_WINDOW_REQUESTED\n'
    exit 0
done
printf 'EGO_APP_NOT_FOUND\n' >&2
exit 1
