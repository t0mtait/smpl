# smpl.

> **Stop impulse buying. Put it on a 30-day wishlist and see the money you didn't spend.**

Proprietary repository for [gosmpl.app](https://gosmpl.app).

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, API routes)
- **Runtime & Database:** Node.js 22 with built-in `node:sqlite`
- **Styling:** Tailwind CSS with the Warm Paper design system (contrast checked against WCAG AA)
- **Typography:** Bundled *Lora* via `next/font/local` (`fonts/Lora-OFL.txt`)
- **Storage & Billing:** R2/S3 object storage for photos and database backups, Stripe for Pro subscriptions

---

## Development & Checks

```bash
npm install
npm run dev      # local development server on http://localhost:3000
npm run seed     # optional: populate sample items in the local data directory
```

Verification suite:

```bash
npm run lint     # ESLint
npm run check    # TypeScript check, unit/integration suite, CSS contrast & token coverage
npm run smoke    # production build + Playwright smoke areas in parallel (e.g. `npm run smoke -- tiles`)
docker build -t smpl-check .
ios/scripts/check.sh
```

---

## Railway & Backups

Production runs on Railway with the `/app/data` volume configured in `.railway/railway.ts`. Preview infrastructure changes with `railway config plan` before applying.

With R2/S3 configured, database snapshots are uploaded under `backups/`:

- **Kept:** the 14 newest snapshots, plus the newest snapshot of each UTC day for 30 days.
- **Deleted photos** remain in storage for 30 days (`photo_trash`) before purge; deleting an account removes its photos immediately.
- **Startup:** when no local database exists, the container restores the latest snapshot and aborts if R2 is unreadable.
- **Backup bucket (`BACKUP_S3_BUCKET`):** mirrors uploaded photos and writes a daily snapshot `backups/smpl-daily-YYYY-MM-DD.sqlite`.

Restore drills and recovery scripts (non-destructive drill first):

```bash
node scripts/restore-drill.mjs --from=main   # or --from=backup
node scripts/restore-db.mjs
node scripts/restore-photos.mjs --apply
```

---

## Releases

Every push to `master` that passes CI creates a git tag and GitHub release based on commit history since the previous release (`!` / `BREAKING CHANGE:` for major, `feat:` for minor, anything else for patch).

---

## License

Proprietary. Copyright (c) 2026 smpl. All rights reserved. See [`LICENSE`](LICENSE).

The Lora font in `fonts/` is licensed under the SIL Open Font License ([`fonts/Lora-OFL.txt`](fonts/Lora-OFL.txt)).
