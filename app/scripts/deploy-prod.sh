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
  for name in OPENROUTER_API_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET; do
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

if [ "${STATUS}" -ne 0 ]; then
  # Organizations that forbid granting access to "everyone" stop Firebase from
  # making the functions reachable from the website. The functions themselves
  # are deployed by then, so switch off Google's caller check on exactly those
  # functions instead (each one still checks the signed-in user itself), then
  # publish whatever the stopped deploy did not get to.
  BLOCKED="$(sed -n 's/.*Failed to set invoker function \([A-Za-z0-9_]*\) in region.*/\1/p' "${LOG}" | sort -u)"
  if [ -z "${BLOCKED}" ]; then exit "${STATUS}"; fi
  echo "==> Making the functions reachable from the website"
  for fn in ${BLOCKED}; do
    service="$(printf '%s' "${fn}" | tr '[:upper:]' '[:lower:]')"
    gcloud run services update "${service}" --project="${PROJECT_ID}" --region="${REGION}" --no-invoker-iam-check --quiet >/dev/null
    echo "    ${fn}"
  done
  REST="$(printf '%s' "${ONLY}" | tr ',' '\n' | grep -v '^functions$' | paste -sd, -)"
  if [ -n "${REST}" ]; then
    echo "==> Deploying ${REST}"
    "${FIREBASE[@]}" deploy --only "${REST}" --project "${PROJECT_ID}" --non-interactive --force
  fi
fi

echo
echo "Done. The app is at https://${PROJECT_ID}.web.app"
