# smpl.

> **Stop impulse buying. Put it on a 30-day wishlist and see the money you didn't spend.**  
> A calm, self-hosted impulse-cooldown tracker and personal inventory companion.

[![smpl. — Stop impulse buying. Wait 30 days.](https://gosmpl.app/og-image.png)](https://gosmpl.app)

---

## Overview

**smpl.** is a lightweight, privacy-first web application built around a simple habit: instead of checking out when an impulse hits, put the item on a **30-day cooldown wishlist** (or any duration you choose). When the timer ends, buy it on purpose — or skip it and watch your **money-not-spent** total grow. It also gives you a calm, searchable home for the things you already own, a 30-day Purgatory box for items you're unsure about keeping, and lifetime sales & donation tracking.

Built with **Next.js 15 (App Router)** and **Node 22's native `node:sqlite`**, it requires zero external database services, zero native binary dependencies, and runs smoothly on any basic VPS or home server.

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

- **Framework:** [Next.js 15](https://nextjs.org/) (App Router, Server Actions, API routes)
- **Runtime & Database:** [Node.js 22](https://nodejs.org/) with built-in `node:sqlite` (zero database servers or native C++ modules)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) with a bespoke, accessible Warm Paper design system (WCAG AA certified)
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

---

## Environment Configuration

| Variable | Default | Description |
|---|---|---|
| `SMPL_DATA_DIR` (or `DECLUTTER_DATA_DIR`) | `./data` | Directory where SQLite database and file uploads are stored |
| `SMPL_FORCE_SECURE_COOKIE` (or `DECLUTTER_FORCE_SECURE_COOKIE`) | *unset* | Force `Secure` flag on session cookies (useful behind reverse proxies) |
| `SMPL_INSECURE_COOKIE` (or `DECLUTTER_INSECURE_COOKIE`) | *unset* | Explicitly disable `Secure` cookie flag (for non-HTTPS testing) |
| `CRON_SECRET` | *unset* | Shared secret (`Authorization: Bearer <secret>` or `x-cron-secret`) that lets cron jobs call operator endpoints: `/api/backup`, `/api/storage/cleanup`, `/api/analytics`, `/api/reminders/cooldown` |
| `REMINDER_CRON_HOUR_UTC` | `8` | Hour (0–23 UTC) for the in-process daily cooldown reminder. The call runs at minute 15. |
| `REMINDER_CRON_DISABLED` | *unset* | Set to `1` to stop the in-process daily call. Use this when an external cron makes the same request. |
| `RESEND_API_KEY` | *unset* | Sends cooldown and password-reset email through [Resend](https://resend.com). |
| `EMAIL_WEBHOOK_URL` | *unset* | Alternative to Resend: POST reminder and reset messages as JSON to this URL. |
| `EMAIL_FROM` | `smpl. <reminders@gosmpl.app>` | From address for outbound mail. |
| `OPENVERSE_CLIENT_ID` | *unset* | [Openverse](https://openverse.org) credential for automatic item photos. They stay off until both credentials are set. |
| `OPENVERSE_CLIENT_SECRET` | *unset* | The matching secret. |
| `OPENVERSE_DAILY_LIMIT` | `200` | Photo searches per day across all accounts. |
| `ADMIN_USER_ID` | `1` | The account allowed to use operator endpoints from a browser session (the first account, for single-owner installs) |
| `SMPL_BACKUP_MIN_INTERVAL_MS` | `300000` | Minimum gap between automatic cloud backups (R2/S3) |

### Cooldown reminder emails

People turn this on or off in Account (“Email me when a cooldown ends”). It stays on until they switch it off.

The hosted app sends those emails itself. When `CRON_SECRET` is set, the server process calls `POST /api/reminders/cooldown` once a day at 08:15 UTC (change the hour with `REMINDER_CRON_HOUR_UTC`). Mail goes out only when `RESEND_API_KEY` or `EMAIL_WEBHOOK_URL` is set. Each wishlist item is emailed once.

A self-hosted install can make that same call from cron instead:

```bash
curl -fsS -X POST \
  -H "Authorization: Bearer $CRON_SECRET" \
  http://127.0.0.1:5011/api/reminders/cooldown
```

```cron
15 8 * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:5011/api/reminders/cooldown
```

Set `REMINDER_CRON_DISABLED=1` if you add that crontab, so the process does not also call the endpoint.

Password reset uses the same mail settings. Without a provider, the forgot-password page says email is not configured.

---

## Testing

Run the full suite of unit and integration tests (money rounding, dates/DST, lifecycle, and security boundaries):

```bash
npm test
```

`npm run smoke` builds the app and clicks through the five main screens in a headless browser, using a throwaway database.

---

## License

MIT License. Feel free to use, modify, and self-host for your personal inventory management.

## Social sign-in

Google: `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`. Redirect URI: `https://<host>/api/auth/oauth/google/callback`.

Apple: `AUTH_APPLE_ID` (Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (contents of the `.p8`; `\n` escapes allowed). Return URL: `https://<host>/api/auth/oauth/apple/callback`.
Buttons for each provider work only when configured.
