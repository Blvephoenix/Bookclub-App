#!/usr/bin/env bash
# Checks that club emails really work, without writing to any member: asks
# Resend to deliver one message from the LitSync address to Resend's own test
# inbox. Never prints the key. Run at the end of every deploy.
set -uo pipefail
PROJECT_ID="${PROJECT_ID:-litsync-3705f}"
REGION="${FUNCTIONS_REGION:-us-central1}"

KEY="$(gcloud secrets versions access latest --secret=EMAIL_API_KEY --project="${PROJECT_ID}" 2>/dev/null | tr -d '[:space:]')"
if [ -z "${KEY}" ] || [ "${KEY,,}" = "unset" ]; then
  echo "    Not set up yet: no email key is saved, so no emails are sent."
  exit 0
fi
if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::add-mask::${KEY}"; fi

LATEST="$(gcloud secrets versions list EMAIL_API_KEY --project="${PROJECT_ID}" --filter='state=ENABLED' --sort-by='~createTime' --limit=1 --format='value(name)' | sed 's#.*/##')"
USED="$(gcloud run services describe notifyclub --project="${PROJECT_ID}" --region="${REGION}" --format=json 2>/dev/null \
  | node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{const m=/"name":\s*"EMAIL_API_KEY",\s*"valueFrom":\s*\{\s*"secretKeyRef":\s*\{[^}]*"key":\s*"([^"]+)"/.exec(s);console.log(m?m[1]:"unknown")})')"
FAILED=0
if [ "${USED}" = "${LATEST}" ] || [ "${USED}" = "latest" ]; then echo "    ok    the app is using the saved key (version ${USED})"
else echo "    FAIL  the app is using key version ${USED}, but the newest is ${LATEST}"; FAILED=1; fi

BODY="$(mktemp)"
CODE="$(curl -sS -m 20 -o "${BODY}" -w '%{http_code}' -X POST https://api.resend.com/emails \
  -H 'Content-Type: application/json' -H "Idempotency-Key: litsync-setup-check-${LATEST}-$(date -u +%F)" \
  -d '{"from":"LitSync <notices@litsync.club>","to":["delivered@resend.dev"],"subject":"LitSync setup check","text":"This message only checks that LitSync can send email."}' \
  -K - <<< "header = \"Authorization: Bearer ${KEY}\"")"
if [ "${CODE}" = "200" ]; then
  echo "    ok    Resend accepted a message from notices@litsync.club"
else
  echo "    FAIL  Resend answered ${CODE}: $(head -c 300 "${BODY}")"
  FAILED=1
fi
rm -f "${BODY}"
exit "${FAILED}"
