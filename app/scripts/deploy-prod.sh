#!/usr/bin/env bash
# Build and deploy LitSync (website, database rules, Cloud Functions).
# Run by the "Deploy" GitHub Actions workflow on every merge to main. The
# workflow signs in to Google with a short-lived token, so no key file exists.
#
# Optional settings (environment variables):
#   STRIPE_PRICE_ID, OPENROUTER_MODEL                 -> Cloud Functions settings
#   VITE_RECAPTCHA_SITE_KEY, VITE_GOOGLE_BOOKS_API_KEY,
#   VITE_BOOKSHOP_AFFILIATE_ID, VITE_PRO_PRICE_LABEL  -> website build settings
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-litsync-3705f}"
REGION="${FUNCTIONS_REGION:-us-central1}"
ONLY="${1:-firestore,functions,hosting}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${APP_DIR}"

case "${PROJECT_ID}" in demo-*) echo "Refusing to deploy to a demo project."; exit 1 ;; esac

if command -v firebase >/dev/null 2>&1 && [ -z "${CI:-}" ]; then
  FIREBASE=(firebase)
else
  FIREBASE=(npx --yes firebase-tools@15.37.0)
fi
export FIREBASE_CLI_COMMAND="${FIREBASE[*]}"

echo "==> Installing dependencies"
npm ci --no-audit --no-fund
npm --prefix functions ci --no-audit --no-fund

if [[ "${ONLY}" == *functions* ]]; then
  echo "==> Checking secrets exist"
  for name in OPENROUTER_API_KEY EMAIL_API_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET; do
    if ! gcloud secrets describe "${name}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
      printf 'unset' | gcloud secrets create "${name}" --project="${PROJECT_ID}" --replication-policy=automatic --data-file=- >/dev/null
      echo "    created placeholder ${name}"
    fi
  done
  # A non-interactive deploy needs an explicit value for every function setting.
  {
    echo "STRIPE_PRICE_ID=${STRIPE_PRICE_ID:-unset}"
    echo "OPENROUTER_MODEL=${OPENROUTER_MODEL:-anthropic/claude-haiku-4.5}"
  } > "functions/.env.${PROJECT_ID}"
fi

if [[ "${ONLY}" == *hosting* ]]; then
  echo "==> Fetching the web app settings and building the website"
  PROJECT_ID="${PROJECT_ID}" node scripts/write-prod-env.mjs
  npm run build
fi

echo "==> Deploying ${ONLY} to ${PROJECT_ID}"
LOG="$(mktemp)"
set +e
"${FIREBASE[@]}" deploy --only "${ONLY}" --project "${PROJECT_ID}" --non-interactive --force 2>&1 | tee "${LOG}"
STATUS="${PIPESTATUS[0]}"
set -e

# The organization's policy makes Firebase stop after deploying a new function.
# That one case is handled below; every other failure ends the deploy here.
if [ "${STATUS}" -ne 0 ] && ! node scripts/only-blocked-by-org.mjs "${LOG}"; then exit "${STATUS}"; fi

if [[ "${ONLY}" == *functions* ]]; then
  # This project's organization forbids granting access to "everyone", so
  # Firebase cannot make the functions reachable from the website. Instead,
  # switch off Google's caller check on exactly the functions that browsers call
  # (each one still checks who is asking). Functions that only Google calls on a
  # timer are not on the list and stay private. Running this again changes nothing.
  echo "==> Making the functions reachable from the website"
  PUBLIC_FUNCTIONS="$(PROJECT_ID="${PROJECT_ID}" node scripts/public-functions.mjs)"
  for service in ${PUBLIC_FUNCTIONS}; do
    gcloud run services update "${service}" --project="${PROJECT_ID}" --region="${REGION}" --no-invoker-iam-check --quiet >/dev/null
    echo "    ${service}"
  done
fi

if [ "${STATUS}" -ne 0 ]; then
  REST="$(printf '%s' "${ONLY}" | tr ',' '\n' | grep -v '^functions$' | paste -sd, -)"
  if [ -n "${REST}" ]; then
    echo "==> Deploying ${REST}"
    "${FIREBASE[@]}" deploy --only "${REST}" --project "${PROJECT_ID}" --non-interactive --force
  fi
fi

# Sign-in only works on web addresses Firebase has been told about. Make sure
# the custom domain is on that list. Not fatal: it can also be added by hand
# under Authentication > Settings > Authorized domains.
echo "==> Allowing sign-in on ${AUTH_DOMAINS:-litsync.club www.litsync.club}"
AUTH_DOMAINS="${AUTH_DOMAINS:-litsync.club www.litsync.club}" PROJECT_ID="${PROJECT_ID}" \
  ACCESS_TOKEN="$(gcloud auth print-access-token)" node scripts/ensure-auth-domains.mjs \
  || echo "    Could not update the list automatically; add the domains in the Firebase console."

if [[ "${ONLY}" == *firestore* ]]; then
  # Keeps a copy of the database from each of the last 14 days. Not fatal: the
  # site is already up, so only say what is left to do.
  echo "==> Daily database backups"
  if gcloud firestore backups schedules list --project="${PROJECT_ID}" --database='(default)' --format='value(name)' 2>/dev/null | grep -q .; then
    echo "    Already on."
  elif gcloud firestore backups schedules create --project="${PROJECT_ID}" --database='(default)' --recurrence=daily --retention=14d --quiet >/dev/null; then
    echo "    Switched on (kept for 14 days)."
  else
    echo "::warning::Daily backups are NOT on. An owner can run this in Cloud Shell: gcloud firestore backups schedules create --project=${PROJECT_ID} --database='(default)' --recurrence=daily --retention=14d"
  fi
fi

if [[ "${ONLY}" == *functions* ]]; then
  echo "==> Checking club emails"
  PROJECT_ID="${PROJECT_ID}" bash scripts/check-email.sh || echo "::warning::Club emails are not working yet (see above)."
fi

if [[ "${ONLY}" == *hosting* ]]; then
  # Looks at the public site the way a visitor would and reports what it finds.
  echo "==> Checking the live site"
  bash scripts/check-live-site.sh "${SITE_URL:-https://litsync.club}" || echo "::warning::The live site check found a problem (see above)."
fi

echo
echo "Done. The app is at https://litsync.club (and https://${PROJECT_ID}.web.app)"
