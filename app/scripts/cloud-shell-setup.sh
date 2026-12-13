#!/usr/bin/env bash
# One-time Google Cloud setup for LitSync. Run it in Google Cloud Shell
# (https://shell.cloud.google.com) while signed in as an owner of the project.
#
# It is keyless: no service-account key is ever created or downloaded.
# GitHub Actions deploys by exchanging its own short-lived identity token
# through Workload Identity Federation.
#
# Safe to run more than once; every step skips work that is already done.
#
# No need to copy the repository anywhere. Paste this one line:
#
#   bash <(curl -fsSL https://raw.githubusercontent.com/Blvephoenix/Bookclub-App/main/app/scripts/cloud-shell-setup.sh)
#
# Optional overrides: PROJECT_ID, GITHUB_REPO, FIRESTORE_LOCATION.
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-litsync-3705f}"
GITHUB_REPO="${GITHUB_REPO:-Blvephoenix/Bookclub-App}"
FIRESTORE_LOCATION="${FIRESTORE_LOCATION:-nam5}"
DEPLOYER_NAME="github-deployer"
POOL_ID="github"
PROVIDER_ID="github-oidc"

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
note() { printf '    %s\n' "$*"; }

say "Using project ${PROJECT_ID}"
gcloud config set project "${PROJECT_ID}" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
DEPLOYER="${DEPLOYER_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
note "Project number: ${PROJECT_NUMBER}"

say "Turning on the Google services the app uses (a minute or two)"
# Google accepts at most 20 services per request, so this is done in two parts.
gcloud services enable \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com serviceusage.googleapis.com \
  firebase.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com \
  firestore.googleapis.com identitytoolkit.googleapis.com secretmanager.googleapis.com
gcloud services enable \
  cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  run.googleapis.com eventarc.googleapis.com pubsub.googleapis.com \
  cloudscheduler.googleapis.com cloudbilling.googleapis.com compute.googleapis.com \
  firebaseextensions.googleapis.com firebaseappcheck.googleapis.com recaptchaenterprise.googleapis.com

say "Firestore database"
if gcloud firestore databases describe --database='(default)' >/dev/null 2>&1; then
  note "Already exists."
else
  gcloud firestore databases create --database='(default)' --location="${FIRESTORE_LOCATION}" --type=firestore-native
fi

say "Deploy service account (no keys)"
if gcloud iam service-accounts describe "${DEPLOYER}" >/dev/null 2>&1; then
  note "Already exists."
else
  gcloud iam service-accounts create "${DEPLOYER_NAME}" --display-name="GitHub Actions deployer (keyless)"
  sleep 8
fi
for role in \
  roles/firebase.admin roles/cloudfunctions.admin roles/run.admin \
  roles/iam.serviceAccountUser roles/secretmanager.admin roles/cloudscheduler.admin \
  roles/artifactregistry.admin roles/cloudbuild.builds.editor roles/pubsub.admin \
  roles/eventarc.admin roles/serviceusage.serviceUsageAdmin; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${DEPLOYER}" --role="${role}" --condition=None --quiet >/dev/null
  note "granted ${role}"
done

say "Permissions for the account that builds and runs the Cloud Functions"
# Some organizations switch off the automatic grants for this account, which
# makes function builds fail. Granting them explicitly is harmless otherwise.
if gcloud iam service-accounts describe "${RUNTIME_SA}" >/dev/null 2>&1; then
  for role in \
    roles/cloudbuild.builds.builder roles/logging.logWriter \
    roles/artifactregistry.writer roles/datastore.user \
    roles/firebaseauth.admin; do
    gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
      --member="serviceAccount:${RUNTIME_SA}" --role="${role}" --condition=None --quiet >/dev/null
    note "granted ${role}"
  done
else
  note "Default compute service account not found yet; it is created on first deploy."
fi

say "Workload Identity Federation for GitHub Actions"
if gcloud iam workload-identity-pools describe "${POOL_ID}" --location=global >/dev/null 2>&1; then
  note "Pool already exists."
else
  gcloud iam workload-identity-pools create "${POOL_ID}" --location=global --display-name="GitHub Actions"
fi
if gcloud iam workload-identity-pools providers describe "${PROVIDER_ID}" \
  --location=global --workload-identity-pool="${POOL_ID}" >/dev/null 2>&1; then
  note "Provider already exists."
else
  gcloud iam workload-identity-pools providers create-oidc "${PROVIDER_ID}" \
    --location=global --workload-identity-pool="${POOL_ID}" \
    --display-name="GitHub OIDC" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '${GITHUB_REPO}'"
fi
gcloud iam service-accounts add-iam-policy-binding "${DEPLOYER}" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/attribute.repository/${GITHUB_REPO}" \
  --quiet >/dev/null
note "Only workflows in ${GITHUB_REPO} can deploy as ${DEPLOYER}."

say "Secrets (stored in Secret Manager, never in the code or the website)"
ensure_secret() {
  local name="$1" prompt="$2" value=""
  if gcloud secrets describe "${name}" >/dev/null 2>&1; then
    note "${name} already exists (to change it, see DEPLOYMENT.md)."
    return
  fi
  if [ -t 0 ]; then
    printf '    %s\n    Paste it now, or just press Enter to add it later: ' "${prompt}"
    read -rs value || true
    printf '\n'
  fi
  if [ -z "${value}" ]; then value="unset"; fi
  printf '%s' "${value}" | gcloud secrets create "${name}" --replication-policy=automatic --data-file=- >/dev/null
  if [ "${value}" = "unset" ]; then note "${name} created as a placeholder."; else note "${name} saved."; fi
}
ensure_secret OPENROUTER_API_KEY "OpenRouter API key (turns on the AI helpers)."
# Payments are not switched on yet ("coming soon" in the app). The functions
# still expect these two secrets to exist, so they are created as placeholders.
for name in STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET; do
  if gcloud secrets describe "${name}" >/dev/null 2>&1; then
    note "${name} already exists."
  else
    printf 'unset' | gcloud secrets create "${name}" --replication-policy=automatic --data-file=- >/dev/null
    note "${name} created as a placeholder (payments are not switched on)."
  fi
done

say "Sign-in: email links"
TOKEN="$(gcloud auth print-access-token)"
IDP="https://identitytoolkit.googleapis.com"
curl -sS -o /dev/null -X POST "${IDP}/v2/projects/${PROJECT_ID}/identityPlatform:initializeAuth" \
  -H "Authorization: Bearer ${TOKEN}" -H "X-Goog-User-Project: ${PROJECT_ID}" \
  -H 'Content-Type: application/json' -d '{}' || true
if curl -sS -f -o /dev/null -X PATCH \
  "${IDP}/admin/v2/projects/${PROJECT_ID}/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired" \
  -H "Authorization: Bearer ${TOKEN}" -H "X-Goog-User-Project: ${PROJECT_ID}" \
  -H 'Content-Type: application/json' \
  -d '{"signIn":{"email":{"enabled":true,"passwordRequired":false}}}'; then
  note "Email-link sign-in is on."
else
  note "Could not switch it on automatically. In the Firebase console:"
  note "Authentication > Sign-in method > Email/Password > enable 'Email link (passwordless sign-in)'."
fi

cat <<DONE

------------------------------------------------------------------------
Setup finished. Two things left:

1) Firebase console, switch on Google sign-in:
   https://console.firebase.google.com/project/${PROJECT_ID}/authentication/providers

2) Send this number to whoever maintains the deploy workflow, so it can be
   written into .github/workflows/deploy.yml (it is an identifier, not a secret):

     PROJECT NUMBER:  ${PROJECT_NUMBER}

After that, every merge to main deploys automatically.
------------------------------------------------------------------------
DONE
