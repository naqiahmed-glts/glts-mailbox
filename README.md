# GLTS Mail

A minimal personal inbox for [Resend](https://resend.com) that lets you receive, read, thread, and reply to emails on your custom domain — with a configurable HTML signature.

Built with Next.js 16, Turso (libSQL), and the Resend SDK.

## Features

- Receive inbound emails via Resend webhooks
- Suppress unauthenticated messages that spoof your own sending domain
- Sync/backfill emails from the Resend Receiving API
- Threaded conversation view
- Reply, reply-all, and compose new emails
- AI-assisted reply drafting (DeepSeek via Vercel AI SDK)
- Configurable HTML signature appended to every outbound message
- Proper email threading via `In-Reply-To` and `References` headers
- Admin panel at `/admin` to create, delete, activate/deactivate email accounts and reset passwords (accounts stored in Turso)
- Staff sign in at `/login` and see only their own mailbox; the From address is fixed to their account
- Attachments of received and sent emails kept in private storage (Cloudflare R2), up to 25 MB per email

## Prerequisites

- A [Resend](https://resend.com) account with a verified domain
- Inbound (receiving) enabled on your domain — see [Receiving emails](https://resend.com/docs/dashboard/receiving/introduction)
- A [Turso](https://turso.tech) database (free tier works)
- A [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket for files (not needed for local work)

## Setup

### 1. Clone and install

```bash
npm install
cp .env.example .env
```

Use `.env` rather than `.env.local`: `npm run inbox` loads only `.env`. Make sure `INBOX_DATABASE_URL` is set in the shell when running `npm run db:push`. If it is unset, the schema is pushed to `file:local.db` instead of Turso.

`INBOX_DATABASE_*` take priority over `TURSO_*`. Use them on Vercel: the Turso marketplace integration rewrites `TURSO_DATABASE_URL` to a new per-deployment branch, so anything written there is lost on the next deploy. The build log line `Backfill database: …` and the footer of `/admin` show which database is actually in use.

### 2. Configure environment variables

```env
RESEND_API_KEY=re_...
RESEND_WEBHOOK_SECRET=whsec_...
INBOX_DATABASE_URL=libsql://your-db.turso.io
INBOX_DATABASE_AUTH_TOKEN=...
ADMIN_EMAIL=admin@glts.com.pk
ADMIN_PASSWORD=your-secret-password
MAILBOX_DOMAIN=glts.com.pk
SESSION_SECRET=random-32-char-string-at-least
DEEPSEEK_API_KEY=sk-...
INBOX_PROTECTED_DOMAINS=yourdomain.com
CAL_WEBHOOK_SECRET=your-cal-webhook-secret
CAL_EVENT_TYPE_ID=your-30min-event-type-id
CAL_SENDER_EMAIL=info@glts.com.pk
```

For local development without Turso, you can use:

```env
INBOX_DATABASE_URL=file:local.db
```

### 3. Push the database schema

```bash
npm run db:push
```

Builds never change the database schema. When `lib/db/schema.ts` changes, run `npm run db:push` yourself against production (with the production `INBOX_DATABASE_*` values in your shell) **before** deploying; it shows the SQL and asks before anything that would delete data. `npm run build` runs only `db:backfill`, which is safe to repeat.

To move a local database to an empty Turso database, put the Turso details in `.env` and run `npm run db:copy -- local.db`. It creates the tables, copies the rows and compares every one afterwards. It is safe to repeat and never changes rows already there.

### 4. Configure Resend

1. **Receiving** — Ensure MX records are set for your domain (or a subdomain like `mail.yourdomain.com`).
2. **Webhook** — In the Resend dashboard, add a webhook:
   - URL: `https://your-app.vercel.app/api/webhooks/resend`
   - Event: `email.received`
   - Copy the signing secret to `RESEND_WEBHOOK_SECRET`
3. **Sending** — Use a verified `from` address on the same domain in Settings after first login.

`INBOX_PROTECTED_DOMAINS` is a comma-separated list. Inbound messages claiming to
come from one of these domains are suppressed unless Amazon SES reports an aligned
DMARC pass. It defaults to `glts.com.pk` for this deployment.

### 5. Set up file storage

Resend deletes received mail after 30 days, so the app copies every attachment to a private Cloudflare R2 bucket when the email arrives. If a copy fails, the email still appears and the webhook reports an error, so Resend sends it again; **Sync from Resend** also fetches files that are missing.

1. **Bucket** — Create one (for example `glts-mail-files`). Keep public access off: no `r2.dev` address and no custom domain.
2. **Key** — Create an R2 API token with **Object Read & Write**, limited to that bucket. Put the endpoint, bucket name, access key id and secret in the `R2_*` variables. All four or none: a build with only some of them stops.
3. **CORS policy** — In the bucket's settings, so browsers can upload attachments. List only the addresses the app runs on:
   ```json
   [
     {
       "AllowedOrigins": ["https://mail.glts.com.pk"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
4. **Lifecycle rule** — Delete objects with the prefix `uploads/` after 7 days. These are attachments picked but never sent; sent ones are copied elsewhere first. **Never add a rule without that prefix: it would delete email files.**
5. **Test** — `npm run files -- check https://mail.glts.com.pk`

`npm run files -- backup` copies every file that emails refer to into `ATTACHMENTS_DIR` and reports any that are gone. Run it regularly, so the bucket is never the only copy.

### 6. Run locally

```bash
npm run dev
```

For local webhook testing, expose your dev server with [ngrok](https://ngrok.com) or the [Resend CLI](https://resend.com/docs/cli):

```bash
ngrok http 3000
# Use the ngrok URL as your webhook endpoint
```

## Deploy to Vercel

1. Push the repo to GitHub
2. Import the project in [Vercel](https://vercel.com)
3. Add all environment variables from `.env.example`
4. Deploy
5. Update the Resend webhook URL to your production domain

## Usage

1. Open `/admin` and sign in with `ADMIN_EMAIL` (defaults to `admin@glts.com.pk`) and `ADMIN_PASSWORD`
2. Create an email account for each person (addresses are created on `MAILBOX_DOMAIN`, default `glts.com.pk`)
3. Each person signs in at `/login`. They see mail addressed to them and mail they sent; in **Settings** they can set their display name and HTML signature, but not the From address
4. Click **Sync from Resend** to import existing received emails
5. Select a thread to read and reply — your signature is appended automatically
6. Use **Draft reply** or **Draft message** when composing to generate an editable AI draft (requires `DEEPSEEK_API_KEY`)

### Importing old mailboxes

`npm run import:mail -- <backup data folder>` loads backups made by `titan-backup/backup.py` into the database set in `.env`. Add `--dry-run` to only count.

- Safe to repeat after a newer backup: only new emails are added, and what people did in the app is kept.
- Each person sees the emails that were in their own mailbox, with their own read, starred and archived status. Spam and Trash are imported as deleted and appear under Trash, where they can be restored. Drafts are skipped.
- Attachments go to R2 when the `R2_*` variables are set, otherwise to `.attachments/` (`ATTACHMENTS_DIR`). They hold real correspondence: never commit or share that folder or `local.db`.
- A hosted database needs R2 set up first. To move files that were imported locally, use `npm run files -- upload`.

Run `npm run db:push` before the first import. Accounts are not created: add each address in `/admin`, and its imported mail appears.

### Local Codex inbox access

The `resend-inbox` Codex skill uses `npm run inbox -- <command>` from this repository. Supply the live Turso credentials in the process environment. Sending and syncing also require `RESEND_API_KEY`; AI drafting requires `DEEPSEEK_API_KEY`. The command refuses to send without `--confirm`.

```bash
npm run inbox -- search 'from:client@example.com'
npm run inbox -- thread <email-id>
npm run inbox -- booking-status <cal-booking-uid>
npm run inbox -- draft --as you@glts.com.pk --reply <email-id> --instructions 'Focus on the architecture question'
npm run inbox -- send --as you@glts.com.pk --reply <email-id> --body-file /path/to/body.txt --confirm
```

### Personalised Cal.com booking welcome

After deploying this version and pushing the database schema, set `CAL_WEBHOOK_SECRET` and `CAL_EVENT_TYPE_ID` in the inbox app's production environment. Find the numeric event type ID for your event type in Cal.com. In Cal.com Settings → Developer → Webhooks, create a subscription for that event type with the `Booking Created` trigger, URL `https://<your-inbox-host>/api/webhooks/cal`, the same secret, and the default payload (no custom template). Cal.com requires a public HTTPS subscriber URL.

Only accepted bookings for that event type receive a welcome. The webhook checks Cal.com's signature before processing. The email uses booking answers to write a short personal acknowledgement; it falls back to a standard welcome when answers or AI generation are unavailable. Cal.com continues to send its own calendar confirmation. Set `CAL_SENDER_EMAIL` to an active inbox account (for example `info@glts.com.pk`); welcomes are sent from that account. Repeated webhook deliveries are tracked in Turso and sent with a stable Resend idempotency key. An ambiguous send older than the idempotency window is recorded as `uncertain` for manual reconciliation.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build (then runs `db:backfill`) |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm test` | Run unit tests |
| `npm run inbox -- <command>` | Inbox CLI (see above) |
| `npm run import:mail -- <folder>` | Import mailbox backups |
| `npm run files -- check\|upload\|backup` | Test the R2 bucket, copy local files to it, or back it up |
| `npm run db:generate` | Generate Drizzle migrations |
| `npm run db:push` | Push schema to Turso (asks before data loss) |
| `npm run db:backfill` | Assign stored emails to mailboxes (runs automatically after build) |
| `npm run db:studio` | Open Drizzle Studio |

## Architecture

```
Resend webhook → /api/webhooks/resend → fetch full email → Turso DB, files → R2
Inbox UI → /api/emails/send → Resend Send API (with signature + thread headers)
Cal.com webhook → /api/webhooks/cal → AI welcome email → Resend Send API
```

## License

MIT
