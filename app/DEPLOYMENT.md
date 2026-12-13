# Putting LitSync online

Project: **litsync-3705f** · Website after deploy: <https://litsync-3705f.web.app>

Everything here is done from a web browser. Nothing is installed on your
computer, and no service-account key is ever created: Google Cloud Shell is
already signed in as you, and GitHub Actions signs in with a short-lived token
(Workload Identity Federation).

> These scripts were written and syntax-checked but could not be run against
> the real project from the development sandbox. If a step prints an error,
> the message plus this guide should be enough to see which permission or
> organization policy is involved.

## 1. One-time setup (about 5 minutes)

1. Open <https://shell.cloud.google.com> signed in as an owner of the project.
2. Paste:

   ```bash
   git clone https://github.com/Blvephoenix/Bookclub-App.git
   ```

   ```bash
   cd Bookclub-App
   ```

   ```bash
   bash app/scripts/cloud-shell-setup.sh
   ```

   The script turns on the needed Google services, creates the Firestore
   database (location `nam5`, United States), creates a deploy service account
   **without keys**, connects it to this GitHub repository, creates the three
   secrets, and switches on email-link sign-in. It asks for the OpenRouter and
   Stripe keys; press Enter to skip any of them and add them later.

3. One click the script cannot do: in the
   [Firebase console → Authentication → Sign-in method](https://console.firebase.google.com/project/litsync-3705f/authentication/providers)
   enable **Google** and choose a support email.

## 2. Deploy

Still in Cloud Shell:

```bash
bash app/scripts/deploy-prod.sh
```

This builds the website, then publishes the database rules, the Cloud
Functions and the site. The first run takes several minutes.

To deploy code that is not on `main` yet, switch to that branch first, for
example `git checkout claude/blissful-ptolemy-z0ggtx`.

### Automatic deploys from GitHub (optional)

The setup script ends by printing two values. Add them in GitHub under
**Settings → Secrets and variables → Actions → Variables**:

| Variable | Value |
| --- | --- |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/…/locations/global/workloadIdentityPools/github/providers/github-oidc` |
| `GCP_SERVICE_ACCOUNT` | `github-deployer@litsync-3705f.iam.gserviceaccount.com` |

From then on every change merged to `main` is checked and deployed by
`.github/workflows/deploy.yml`. Until the variables exist the deploy step is
simply skipped.

## 3. Optional extras

Everything below can be added at any time. The app works without them.

### AI helpers (OpenRouter)

```bash
bash app/scripts/set-secret.sh OPENROUTER_API_KEY
```

```bash
bash app/scripts/deploy-prod.sh functions
```

The key lives only in Secret Manager and is used only by the `aiAssist`
Cloud Function; it never reaches the website. Each club gets 10 AI requests a
month on the free plan and 300 on Plus. The model defaults to
`anthropic/claude-haiku-4.5`; set the `OPENROUTER_MODEL` variable to change it.

### Paid plan (Stripe)

Until Stripe is set up, every club has all features and nobody is charged.

1. In Stripe create a product (for example "LitSync Plus") with a recurring
   monthly price, and copy the price ID (`price_…`).
2. Save the secret key: `bash app/scripts/set-secret.sh STRIPE_SECRET_KEY`
3. Deploy with the price: `STRIPE_PRICE_ID=price_… bash app/scripts/deploy-prod.sh`
   (for GitHub deploys add `STRIPE_PRICE_ID` as a repository variable).
4. In Stripe → Developers → Webhooks add an endpoint for
   `https://us-central1-litsync-3705f.cloudfunctions.net/stripeWebhook`
   with the events `checkout.session.completed`,
   `customer.subscription.updated` and `customer.subscription.deleted`.
5. Save its signing secret: `bash app/scripts/set-secret.sh STRIPE_WEBHOOK_SECRET`
   and deploy functions once more.
6. Turn on the Stripe customer portal (Stripe → Settings → Billing → Customer
   portal) so organizers can cancel or change cards themselves.

Optional website label: set `VITE_PRO_PRICE_LABEL` (for example `$3 a month`).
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
Firebase console → App Check, and set `VITE_RECAPTCHA_SITE_KEY` when deploying.
Leave enforcement off until you have seen verified requests arrive.

### Other website settings

| Variable | What it does |
| --- | --- |
| `VITE_BOOKSHOP_AFFILIATE_ID` | Adds your Bookshop.org affiliate ID to "Buy" links |
| `VITE_GOOGLE_BOOKS_API_KEY` | Uses Google Books before Open Library for book search (Open Library needs no key and is the default) |

## Troubleshooting

**The setup script says the workload identity provider is not allowed.**
Your organization restricts identity providers. You can still deploy from
Cloud Shell (section 2); only the automatic GitHub deploys need this.

**Deploy fails with a message about `allUsers`, "public access" or
`run.invoker`.** Your organization forbids granting public access, which the
website needs in order to call the functions (each function still checks the
signed-in user itself). Deploy with:

```bash
PUBLIC_FUNCTIONS_WITHOUT_IAM=1 bash app/scripts/deploy-prod.sh
```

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
