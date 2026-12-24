#!/usr/bin/env bash
# Checks the published website from the outside:
#   bash app/scripts/check-live-site.sh https://litsync.club
set -uo pipefail
SITE="${1:-https://litsync.club}"
FAILED=0
check() { # description, expected text, actual text
  if [[ "$3" == *"$2"* ]]; then echo "    ok    $1"; else echo "    FAIL  $1 (expected \"$2\", got \"$3\")"; FAILED=1; fi
}
status() { curl -sS -o /dev/null -m 20 --retry 3 -w '%{http_code}' "${SITE}$1"; }
header() { curl -sS -o /dev/null -m 20 --retry 3 -D - "${SITE}$1" | tr -d '\r' | grep -i "^$2:" | head -n 1; }

HOME_HTML="$(curl -sS -m 20 --retry 3 "${SITE}/")"
SCRIPT="$(printf '%s' "${HOME_HTML}" | grep -o '/assets/index[^"]*\.js' | head -n 1)"
check "home page loads" "200" "$(status /)"
check "home page is always fresh" "no-cache" "$(header / cache-control)"
check "app files load" "200" "$(status "${SCRIPT:-/assets/none.js}")"
check "missing app files are reported as missing" "404" "$(status /assets/not-a-real-file.js)"
check "link preview" "og:image" "${HOME_HTML}"
check "invitation preview" "invited to a book club" "$(curl -sS -m 20 --retry 3 "${SITE}/join")"
check "preview picture" "200" "$(status /share/invitation.png)"
check "home-screen icon" "200" "$(status /icons/apple-touch-icon.png)"
check "Google sign-in page" "200" "$(status /__/auth/handler)"
exit "${FAILED}"
