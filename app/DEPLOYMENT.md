# Putting LitSync online

Project: **litsync-3705f** · Website: <https://litsync.club> (also <https://litsync-3705f.web.app>)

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

No GitHub settings are needed: the project number (661591106099, an identifier,
not a secret) is written in `.github/workflows/deploy.yml`.

## 2. Deploy

Merging to `main` runs `.github/workflows/deploy.yml`: it checks the code,
builds the website, and publishes the database rules, the Cloud Functions and
the site. The first run takes several minutes.

To deploy without a new merge (for example right after setup, or after
changing a secret): **Actions tab → Deploy → Run workflow**.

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
Pro extra is locked, and the upgrade button is disabled with a "Coming
soon" note. Nobody can be charged.

The only difference today is AI: 10 helper requests a month on the free plan,
300 on Pro. Everything else, including reminders and Secret Santa, is free.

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

### Club emails (Resend)

Reminders the day before a gathering, news about new, changed and cancelled
plans, votes, birthdays a week ahead, and a daily round-up of comments. Nothing is sent, and nothing is
saved up, until this is set up. The app hides its email options until then.

1. Create an account at <https://resend.com>. The free plan allows 3,000 emails
   a month and 100 a day; a club of 20 uses about 20 per reminder.
2. In Resend open **Domains → Add domain**, enter `litsync.club`, and add the
   DNS records it shows at your domain registrar. Wait until it says
   **Verified**.
3. In Resend open **API Keys → Create API key** with "Sending access" only.
4. In Cloud Shell, paste this and then the key when it asks:

   ```bash
   bash <(curl -fsSL https://raw.githubusercontent.com/Blvephoenix/Bookclub-App/main/app/scripts/set-secret.sh) EMAIL_API_KEY
   ```

5. In GitHub: **Actions → Deploy → Run workflow**.

Emails come from `LitSync <notices@litsync.club>`. Every one has a "Stop emails
from this club" link, and members choose what they get under **My profile →
Emails**. LitSync never sends more than 1,000 emails a day in total, or more
than 12 notices a day for one club (`functions/src/email.ts`, `notices.ts`).

If emails don't arrive, look for "refused by the email service" in Google Cloud
console → Logging. The usual cause is a domain that isn't verified yet.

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

**Organizations that forbid "public access" grants.** This project's
organization does, so the deploy handles it automatically: when Firebase is
refused, the script switches off Google's caller check on the functions the
website calls (`--no-invoker-iam-check`). Each function still checks the
signed-in user itself. The scheduled reminder function is left private.

**Sign-in works but the email link never arrives.** Check the spam folder, and
that email-link sign-in is enabled (step 1.3 page, "Email/Password → Email
link").

**Custom domain.** `litsync.club` and `www.litsync.club` are connected under
Firebase console → Hosting. Every deploy makes sure both are on the
Authentication "authorized domains" list so sign-in works there. For a
different domain, add it under Hosting and set `AUTH_DOMAINS` in the workflow.

**Google sign-in on phones (same-tab sign-in).** By default Google sign-in
opens a pop-up, and on phones the original tab can be hard to find afterwards.
To sign in within the same tab on `litsync.club`:

1. Google Cloud console → APIs & Services → Credentials → under "OAuth 2.0
   Client IDs" open **Web client (auto created by Google Service)**.
2. Under "Authorized redirect URIs" add `https://litsync.club/__/auth/handler`
   and save.
3. In `.github/workflows/deploy.yml` set `VITE_SAME_SITE_AUTH_HOSTS: 'litsync.club'`
   and merge.

Do step 2 before step 3, or Google sign-in on `litsync.club` will show a
"redirect_uri_mismatch" error until it is added.

## Safety nets

- **Backups.** Every deploy makes sure daily database backups are on, kept for
  14 days. To see them, in Cloud Shell:
  `gcloud firestore backups list --project=litsync-3705f`
- **AI cost limits.** Besides each club's monthly allowance, one person can make
  25 AI requests a day and everyone together 250. Change the two numbers at the
  bottom of `app/functions/src/plan.ts`. Also set a credit limit on the key in
  OpenRouter itself.
- **Live check.** Each deploy ends by checking the public site and lists the
  results under "Checking the live site" in the workflow log.

## Privacy policy and terms

Published at <https://litsync.club/privacy> and <https://litsync.club/terms>.
The wording is in `app/src/legal/content.ts`. Update it, and the date at the
top, whenever the app starts keeping, showing or sending something new.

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
