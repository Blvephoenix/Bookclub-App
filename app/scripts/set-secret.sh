#!/usr/bin/env bash
# Save or replace one secret without it ever appearing on screen or in history.
# Paste into Google Cloud Shell (no need to copy the repository):
#
#   bash <(curl -fsSL https://raw.githubusercontent.com/Blvephoenix/Bookclub-App/main/app/scripts/set-secret.sh) OPENROUTER_API_KEY
#
# Names: OPENROUTER_API_KEY, EMAIL_API_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
# Then run the "Deploy" workflow in GitHub (Actions tab) so the functions pick it up.
set -euo pipefail
PROJECT_ID="${PROJECT_ID:-litsync-3705f}"
NAME="${1:-}"
case "${NAME}" in
  OPENROUTER_API_KEY|EMAIL_API_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET) ;;
  *) echo "Choose one of: OPENROUTER_API_KEY, EMAIL_API_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET"; exit 1 ;;
esac
printf 'Paste the value for %s and press Enter (it will not be shown): ' "${NAME}"
read -rs VALUE
printf '\n'
if [ -z "${VALUE}" ]; then echo "Nothing entered; nothing changed."; exit 1; fi
if gcloud secrets describe "${NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  printf '%s' "${VALUE}" | gcloud secrets versions add "${NAME}" --project="${PROJECT_ID}" --data-file=- >/dev/null
else
  printf '%s' "${VALUE}" | gcloud secrets create "${NAME}" --project="${PROJECT_ID}" --replication-policy=automatic --data-file=- >/dev/null
fi
echo "Saved. Now run the Deploy workflow in GitHub (Actions tab > Deploy > Run workflow)."
