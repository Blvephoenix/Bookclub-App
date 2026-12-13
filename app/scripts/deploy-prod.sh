#!/usr/bin/env bash
# Build and deploy LitSync (website, database rules, Cloud Functions).
# Works the same in Google Cloud Shell and in GitHub Actions; both are already
# signed in to Google, so no key file is involved.
#
#   bash app/scripts/deploy-prod.sh            # everything
#   bash app/scripts/deploy-prod.sh hosting    # just the website
#
# Optional settings (environment variables):
#   STRIPE_PRICE_ID, OPENROUTER_MODEL                 -> Cloud Functions settings
#   VITE_RECAPTCHA_SITE_KEY, VITE_GOOGLE_BOOKS_API_KEY,
#   VITE_BOOKSHOP_AFFILIATE_ID, VITE_PRO_PRICE_LABEL  -> website build settings
#   PUBLIC_FUNCTIONS_WITHOUT_IAM=1  -> see DEPLOYMENT.md, "If sign-in works but nothing loads"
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
  : > "functions/.env.${PROJECT_ID}"
  if [ -n "${STRIPE_PRICE_ID:-}" ]; then echo "STRIPE_PRICE_ID=${STRIPE_PRICE_ID}" >> "functions/.env.${PROJECT_ID}"; fi
  if [ -n "${OPENROUTER_MODEL:-}" ]; then echo "OPENROUTER_MODEL=${OPENROUTER_MODEL}" >> "functions/.env.${PROJECT_ID}"; fi
fi

if [[ "${ONLY}" == *hosting* ]]; then
  echo "==> Fetching the web app settings and building the website"
  PROJECT_ID="${PROJECT_ID}" node scripts/write-prod-env.mjs
  npm run build
fi

echo "==> Deploying ${ONLY} to ${PROJECT_ID}"
"${FIREBASE[@]}" deploy --only "${ONLY}" --project "${PROJECT_ID}" --non-interactive --force

if [[ "${ONLY}" == *functions* && "${PUBLIC_FUNCTIONS_WITHOUT_IAM:-}" == "1" ]]; then
  echo "==> Letting the website reach the functions (organization blocks public access grants)"
  for service in $(gcloud run services list --project="${PROJECT_ID}" --region="${REGION}" --format='value(metadata.name)'); do
    gcloud run services update "${service}" --project="${PROJECT_ID}" --region="${REGION}" --no-invoker-iam-check --quiet >/dev/null
    echo "    ${service}"
  done
fi

echo
echo "Done. The app is at https://${PROJECT_ID}.web.app"
