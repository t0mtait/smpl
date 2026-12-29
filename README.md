# smpl.

> **Stop impulse buying. Put it on a 30-day wishlist and see the money you didn't spend.**  
> A calm, self-hosted impulse-cooldown tracker and personal inventory companion.

[![smpl. — Stop impulse buying. Wait 30 days.](https://gosmpl.app/og-image.png)](https://gosmpl.app)

---

## Overview

**smpl.** is a lightweight, privacy-first web application built around a simple habit: instead of checking out when an impulse hits, put the item on a **30-day cooldown wishlist** (or any duration you choose). When the timer ends, buy it on purpose — or skip it and watch your **money-not-spent** total grow. It also gives you a calm, searchable home for the things you already own, a 30-day Purgatory box for items you're unsure about keeping, and lifetime sales & donation tracking.

Built with **Next.js 16 (App Router)** and **Node 22's native `node:sqlite`**, it requires zero external database services, zero native binary dependencies, and runs smoothly on any basic VPS or home server.

---

## Key Features

- ⏳ **The 30-Day Wishlist (Impulse Cooldown)**  
  Pause before you purchase. Add items you're tempted to buy with their price, store link, and a 30-day (or custom) cooldown timer. A progress ring shows how far through the wait you are, with one-click conversion to owned inventory if you decide to buy.

- 💸 **Money Not Spent**  
  Every time you skip an item on your wishlist, its price is added to a running total of money that stayed in your pocket — plus shareable win cards.

- 📦 **Calm Personal Inventory**  
  Catalog what you already own with categories, locations, purchase prices, current estimated values, and photos stored directly on disk.

- 🔥 **30-Day Purgatory**  
  Not sure whether to keep something? Park it in Purgatory with a 30-day countdown ring. If you don't miss it, sell or donate it with zero guilt.

- 💰 **Disposal & Sales Tracking**  
  Mark items as **Sold**, **Donated**, or **Disposed**. Record sales proceeds and marketplace channels (eBay, FB Marketplace, Buy Nothing). Items retain their history for lifetime statistics and can be restored at any time.

- 🔒 **Multi-User & Secure by Default**  
  Multi-tenant architecture with complete account isolation. Passwords hashed using `scrypt`, 32-byte cryptographic session cookies, and strict server-side ownership enforcement on all routes and photo assets.

---

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router, API routes)
- **Runtime & Database:** [Node.js 22](https://nodejs.org/) with built-in `node:sqlite` (zero database servers or native C++ modules)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) with a bespoke, accessible Warm Paper design system (contrast checked against WCAG AA)
- **Typography:** Self-hosted *Lora* via `next/font/local` (fully offline, zero external font CDNs)
- **Testing:** Native Node test runner with 200+ unit and integration test assertions

---

## Quickstart

### Prerequisites

- **Node.js 22+** (required for native `node:sqlite` support)
- **npm** or **pnpm**

### 1. Clone & Install

```bash
git clone git@github.com:t0mtait/smpl.git
cd smpl
npm install
```

### 2. Seed Sample Data (Optional)

Populate 28 sample items across categories to explore the interface right away:

```bash
npm run seed
```

### 3. Start Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The first registered account automatically claims the seeded sample data!

---

## Production & Docker

### Standard Build

```bash
npm run build
npm start
```

### Running with Docker Compose

A ready-to-use `docker-compose.yml` and `Dockerfile` are included:

```bash
docker compose up -d
```

The container runs on port `5011` by default with persistent SQLite data and uploads stored in `./data`.

### Backups

With R2/S3 configured, database snapshots are uploaded under `backups/`.

- **Kept:** the 14 newest snapshots, plus the newest snapshot of each UTC day for 30 days.
- **Deleted photos** stay in storage for 30 days, so restoring an older database does not leave broken images. Deleting an account removes its photos at once.
- **Small copies** of new photos, used in lists, are kept, copied and deleted with their photo. If one is missing, the app shows the photo itself.
- **Startup:** with no local database, the app restores the latest snapshot. If R2 cannot be read, it stops instead of starting empty, so existing backups are not overwritten.
- **Snapshots contain the database only.** For a second copy of the photos, set up a backup bucket.

#### Backup bucket

Set `BACKUP_S3_BUCKET` to keep a second copy. `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID` and `BACKUP_S3_SECRET_ACCESS_KEY` are optional and default to the main storage's values. Use a different provider, or at least a different account: a copy behind the same login is lost with it. The main storage must be configured, and a backup bucket with the same endpoint and name is refused.

- Each new photo is copied there, and deletions are applied to both.
- Once a day (UTC) a database snapshot is written as `backups/smpl-daily-YYYY-MM-DD.sqlite` and kept for 30 days.
- `POST /api/backup` also copies any photo the backup bucket is missing. `GET /api/backup` shows the result.
- If the main bucket cannot serve a photo, the app reads the copy. Database snapshots are never read from the backup bucket automatically.

### Restoring

Check the backups first. This changes nothing and never opens the live database:

```bash
node scripts/restore-drill.mjs --from=main     # or --from=backup
```

- **Lost database:** stop the app, then run `node scripts/restore-db.mjs`, which takes the latest snapshot from the main bucket. A fresh volume also restores it on startup.
- **Lost photos:** `node scripts/restore-photos.mjs` lists what the main bucket is missing. Add `--apply` to copy them back.
- **Lost main bucket:** create a new one and point `R2_BUCKET` (and endpoint and keys) at it. Run `node scripts/restore-photos.mjs --apply`. If the database is lost too, download the newest `smpl-daily-` snapshot from the backup bucket and save it as `smpl.db` in the data directory before starting the app.

### Railway

The hosted app's Railway settings, including the `/app/data` volume, live in `.railway/railway.ts`. Preview changes with `railway config plan` and apply them with `railway config apply`. Read the plan first: removing the volume from the file detaches the production database.

---

## Environment Configuration

Without `STRIPE_SECRET_KEY`, every account has all features: a self-hosted install has no Free limits and no billing screens.

| Variable | Default | Description |
|---|---|---|
| `SMPL_DATA_DIR` (or `DECLUTTER_DATA_DIR`) | `./data` | Directory where SQLite database and file uploads are stored |
| `SMPL_FORCE_SECURE_COOKIE` (or `DECLUTTER_FORCE_SECURE_COOKIE`) | *unset* | Force `Secure` flag on session cookies (useful behind reverse proxies) |
| `SMPL_INSECURE_COOKIE` (or `DECLUTTER_INSECURE_COOKIE`) | *unset* | Explicitly disable `Secure` cookie flag (for non-HTTPS testing) |
| `CRON_SECRET` | *unset* | Shared secret (`Authorization: Bearer <secret>` or `x-cron-secret`) that lets cron jobs call operator endpoints: `/api/backup`, `/api/storage/cleanup`, `/api/analytics` |
| `RESEND_API_KEY` | *unset* | Sends password-reset email through [Resend](https://resend.com). |
| `EMAIL_WEBHOOK_URL` | *unset* | Alternative to Resend: POST reset messages as JSON to this URL. |
| `EMAIL_FROM` | `smpl. <reminders@gosmpl.app>` | From address for outbound mail. |
| `OPENVERSE_CLIENT_ID` | *unset* | [Openverse](https://openverse.org) credential for automatic item photos. They stay off until both credentials are set. |
| `OPENVERSE_CLIENT_SECRET` | *unset* | The matching secret. |
| `OPENVERSE_DAILY_LIMIT` | `200` | Photo searches per day across all accounts. |
| `ADMIN_USER_ID` | `1` | The account allowed to use operator endpoints from a browser session (the first account, for single-owner installs) |
| `SMPL_BACKUP_MIN_INTERVAL_MS` | `300000` | Minimum gap between automatic cloud backups (R2/S3) |

### Email

Password reset sends mail through the settings above. Without a provider, the forgot-password page says email is not configured.

---

## Testing

Run the full suite of unit and integration tests (money rounding, dates/DST, lifecycle, and security boundaries):

```bash
npm test
```

`npm run smoke` builds the app and clicks through the five main screens in a headless browser, using a throwaway database.

---

## Releases

Every push to `master` that passes CI gets a git tag and a [GitHub release](https://github.com/t0mtait/smpl/releases). The commit messages since the last release set the version:

- **Major:** a type with `!`, such as `feat!: …`, or a line starting with `BREAKING CHANGE:`
- **Minor:** `feat: …`
- **Patch:** anything else

The tag is the version; the one in `package.json` is not updated.

---

## License

[MIT License](LICENSE). Feel free to use, modify, and self-host for your personal inventory management.

The Lora font in `fonts/` is under the SIL Open Font License ([`fonts/Lora-OFL.txt`](fonts/Lora-OFL.txt)).

## Social sign-in

Google: `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`. Redirect URI: `https://<host>/api/auth/oauth/google/callback`.

The button appears only when configured.
