# smpl.

Next.js 16 app (App Router) on Node 22 with `node:sqlite`. **Pushing `master` deploys production.**

## Before finishing

```bash
npm run lint
npm run smoke -- <areas>   # the areas your change touches, see AREAS in scripts/smoke.mjs
npm run check
docker build -t smpl-check .
```

CI runs every smoke area. Run them all (`npm run smoke`) when the change is not in a pull request, or can break any page.

If Docker or the smoke test browser is unavailable, say so. Do not claim the check passed.

## Rules

1. Never modify `data/` or `.env.local`. Never print or commit secrets.
2. Never contact real Stripe, R2, Resend, Google or Openverse, including from tests. Use fakes.
3. Migrations must not lose data. Add versions in `lib/db/migrations.ts`; never edit released ones. Mirror new tables and columns in `lib/schema.sql`.
4. A fresh database runs `schema.sql` then every migration; an old one may start at any version, including 0. Use `ensureColumn`, `IF NOT EXISTS`, `tableExists`.
5. Money: `null` is "never recorded", `0` is "free". Never turn one into the other.
6. Calendar dates are `YYYY-MM-DD` strings. Never build one with `toISOString().slice(0, 10)`. Backup stamps are UTC on purpose.
7. Every query on user data filters by owner. Never trust an ID, owner or photo path from a client.
8. No new npm dependencies.
9. Relative imports in `lib/` keep `.ts`. `lib/db.ts` stays the barrel for `lib/db/*`.
10. New `lib/*.ts`: add it to the `tsc` list in `scripts/run-tests.mjs`; add a Dockerfile `COPY` if `lib/db/*`, `lib/storage.ts`, `lib/backup.ts` or a shipped script imports it. New tests need a `tsc` entry and a `runSuite` line.
11. The iPhone app uses `/api/auth/{session,login,register,providers}`, `/api/auth/oauth/{apple,exchange}`, `/api/user/{profile,account,categories}`, `/api/stats`, `/api/wishlist`, `/api/wishlist/restore`, `/api/wishlist/[id]`, `/api/wishlist/[id]/{convert,photo}`, `/api/items`, `GET/PATCH/DELETE/PUT /api/items/[id]`, `/api/items/[id]/{photo,purgatory,offload}`, `/api/photos/[name]`, `/api/photos/[name]/thumb`. Do not remove them or fields it reads.

Use the existing design tokens and components. Keep UI copy short and plain.

## iPhone app

Read `ios/DEVELOPMENT.md` before touching `ios/`. There is no Mac: check with `ios/scripts/check.sh` (free), compile with the iOS workflow (free), then look at it on Revyl. **Revyl simulator minutes are limited. Use one short, planned session, and never leave one running: finish with `ios/scripts/preview.sh stop`.**

## Where things live

- Data access: `lib/db/*`; migrations: `lib/db/migrations.ts`
- Photo storage: `lib/storage.ts`, `lib/bucket-config.ts`; database backups: `lib/backup.ts`
- Daily jobs: `lib/maintenance.ts`; restore scripts: `scripts/restore-*.mjs`
- Billing: `lib/billing.ts`, `lib/stripe.ts`, `lib/stripe-sync.ts`, `app/api/stripe/*`
- Route gate: `proxy.ts`

Current spec: `spec.md`. Older specs: `docs/archive/`.
