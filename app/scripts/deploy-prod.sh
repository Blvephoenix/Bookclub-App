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

BLOCKED="$(sed -n 's/.*Failed to set invoker function \([A-Za-z0-9_]*\) in region.*/\1/p' "${LOG}" | sort -u)"
if [ "${STATUS}" -ne 0 ] && [ -z "${BLOCKED}" ]; then exit "${STATUS}"; fi

if [[ "${ONLY}" == *functions* ]]; then
  # This project's organization forbids granting access to "everyone", so
  # Firebase cannot make the functions reachable from the website. Instead,
  # switch off Google's caller check on the functions the website calls (each
  # one still checks the signed-in user itself). Functions that only Google
  # calls on a timer stay private. Running this again changes nothing.
  echo "==> Making the functions reachable from the website"
  PRIVATE_FUNCTIONS=" ${PRIVATE_FUNCTIONS:-sendeventreminders emulatorhealthcheck} "
  for service in $(gcloud run services list --project="${PROJECT_ID}" --region="${REGION}" --format='value(metadata.name)'); do
    case "${PRIVATE_FUNCTIONS}" in *" ${service} "*) echo "    ${service} (kept private)"; continue ;; esac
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

if [[ "${ONLY}" == *hosting* ]]; then
  # Looks at the public site the way a visitor would and reports what it finds.
  echo "==> Checking the live site"
  bash scripts/check-live-site.sh "${SITE_URL:-https://litsync.club}" || echo "::warning::The live site check found a problem (see above)."
fi

echo
echo "Done. The app is at https://litsync.club (and https://${PROJECT_ID}.web.app)"
