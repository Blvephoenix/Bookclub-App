# Putting LitSync online

Project: **litsync-3705f** · Website after deploy: <https://litsync-3705f.web.app>

Deploys happen automatically in GitHub Actions every time something is merged
to `main`. Nothing is installed on your computer, the repository is never
copied into Cloud Shell, and no service-account key is ever created: GitHub
signs in to Google with a short-lived token (Workload Identity Federation).

> The setup script and workflow were written and syntax-checked but could not
> be run against the real project from the development sandbox. If a step
> prints an error, the message plus this guide should show which permission or
> organization policy is involved.

## 1. One-time setup (about 5 minutes)

Do this after the code is on `main`.

1. Open <https://shell.cloud.google.com> signed in as an owner of the project
   and paste this one line:

   ```bash
   bash <(curl -fsSL https://raw.githubusercontent.com/Blvephoenix/Bookclub-App/main/app/scripts/cloud-shell-setup.sh)
   ```

   It turns on the needed Google services, creates the Firestore database
   (location `nam5`, United States), creates a deploy service account
   **without keys**, lets only this GitHub repository use it, creates the three
   secrets, and switches on email-link sign-in. It asks for the OpenRouter
   key; press Enter to skip it and add it later.

2. In the
   [Firebase console → Authentication → Sign-in method](https://console.firebase.google.com/project/litsync-3705f/authentication/providers)
   enable **Google** and choose a support email.

3. In GitHub open
   [Settings → Secrets and variables → Actions → Variables](https://github.com/Blvephoenix/Bookclub-App/settings/variables/actions)
   and add one repository variable. The script prints the value at the end.

   | Variable | Value |
   | --- | --- |
   | `GCP_PROJECT_NUMBER` | the project number (digits only) |

## 2. Deploy

Merging to `main` runs `.github/workflows/deploy.yml`: it checks the code,
builds the website, and publishes the database rules, the Cloud Functions and
the site. The first run takes several minutes.

To deploy without a new merge (for example right after setup, or after
changing a secret): **Actions tab → Deploy → Run workflow**.

Until `GCP_PROJECT_NUMBER` exists the deploy step is skipped, not failed.

## 3. Optional extras

Everything below can be added at any time. The app works without them.

### AI helpers (OpenRouter)

In Cloud Shell:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Blvephoenix/Bookclub-App/main/app/scripts/set-secret.sh) OPENROUTER_API_KEY
```

Then run the Deploy workflow. (You can also add a new version of the secret in
the Google Cloud console under Security → Secret Manager.)

The key lives only in Secret Manager and is used only by the `aiAssist`
Cloud Function; it never reaches the website. Each club gets 10 AI requests a
month on the free plan and 300 on Pro. The model defaults to
`anthropic/claude-haiku-4.5`; add an `OPENROUTER_MODEL` repository variable to change it.

### Paid plan (Stripe) — not switched on

Payments are deliberately off for now. Every club is on the free plan, the
Pro features are locked, and the upgrade button is disabled with a "Coming
soon" note. Nobody can be charged.

What the free plan locks: more than 10 AI helper requests a month, Secret
Santa name drawing, and reminder emails.

**Giving a club Pro by hand** (for example your own club): in the Firebase
console open Firestore → `clubs` → the club's document and add two fields,
`plan` = `pro` and `planSource` = `gift`. That club then has everything, with
no payment involved, and keeps it after payments are switched on.

**Switching payments on later:**

1. In Stripe create a product (for example "LitSync Pro") with a recurring
   monthly price, and copy the price ID (`price_…`).
2. Save the secret key the same way as the OpenRouter key, with the name
   `STRIPE_SECRET_KEY`.
3. Add the price as a repository variable named `STRIPE_PRICE_ID`, then run
   the Deploy workflow.
4. In Stripe → Developers → Webhooks add an endpoint for
   `https://us-central1-litsync-3705f.cloudfunctions.net/stripeWebhook`
   with the events `checkout.session.completed`,
   `customer.subscription.updated` and `customer.subscription.deleted`.
5. Save its signing secret under the name `STRIPE_WEBHOOK_SECRET` and run the
   Deploy workflow once more.
6. Turn on the Stripe customer portal (Stripe → Settings → Billing → Customer
   portal) so organizers can cancel or change cards themselves.

Optional website label: add a repository variable `VITE_PRO_PRICE_LABEL` (for example `$3 a month`).
The subscription belongs to the club, not to each member.

### Meeting reminder emails

The hourly `sendEventReminders` function writes one message per member into
the `mail` collection the day before a gathering. To actually send them,
install the **Trigger Email from Firestore** extension
([Firebase console → Extensions](https://console.firebase.google.com/project/litsync-3705f/extensions))
with collection `mail` and the SMTP details of any mail provider (SendGrid,
Mailgun, Brevo, a Google Workspace relay…). Without the extension nothing is
sent and nothing breaks.

### Abuse protection (App Check)

Create a reCAPTCHA v3 site key for `litsync-3705f.web.app`, register it under
Firebase console → App Check, and add it as a repository variable named `VITE_RECAPTCHA_SITE_KEY`.
Leave enforcement off until you have seen verified requests arrive.

### Other website settings

Repository variables, all optional:

| Variable | What it does |
| --- | --- |
| `VITE_BOOKSHOP_AFFILIATE_ID` | Adds your Bookshop.org affiliate ID to "Buy" links |
| `VITE_GOOGLE_BOOKS_API_KEY` | Uses Google Books before Open Library for book search (Open Library needs no key and is the default) |

## Troubleshooting

**The setup script says the workload identity provider is not allowed.**
Your organization restricts identity providers. An organization administrator
needs to allow `https://token.actions.githubusercontent.com` for this project
(policy `iam.workloadIdentityPoolProviders`).

**Deploy fails with a message about `allUsers`, "public access" or
`run.invoker`.** Your organization forbids granting public access, which the
website needs in order to call the functions (each function still checks the
signed-in user itself). Add a repository variable `PUBLIC_FUNCTIONS_WITHOUT_IAM`
with the value `1` and run the Deploy workflow again.

If that is refused as well, an organization administrator has to allow public
Cloud Run services for this project.

**Sign-in works but the email link never arrives.** Check the spam folder, and
that email-link sign-in is enabled (step 1.3 page, "Email/Password → Email
link").

**Using a custom domain.** Add it under Hosting, then add the same domain
under Authentication → Settings → Authorized domains.

## Local development

```bash
cd app
cp .env.example .env.local
npm install && npm --prefix functions install
npm run firebase:emulators   # terminal 1
npm run dev                  # terminal 2
```

The local emulators use a throw-away demo project and never touch real data.
Checks: `npm run typecheck`, `npm run lint`, `npm test`,
`npm run firebase:rules:test`, `npm run firebase:emulators:check`.
