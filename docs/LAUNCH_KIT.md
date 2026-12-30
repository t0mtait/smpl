# smpl. — Complete Launch Kit & Distribution Assets

> **Product:** smpl. ([gosmpl.app](https://gosmpl.app))
> **Tagline:** Stop impulse buying. Put it on a 30-day wishlist and see the money you didn't spend.
> **Pricing:** Free forever core (unlimited items, 30-day wishlist cooldown & money-not-spent tracker, 30-day Purgatory, analytics, JSON download). Pro at $4.29/mo or $34.99/yr with a 14-day free trial (card required) for unlimited categories/subcategories and spreadsheet/zip export.

---

## 1. Hacker News — Show HN

**Timing:** Tuesday or Wednesday between 12:30 – 14:00 UTC (8:30 – 10:00 AM ET)
**URL to submit:** `https://gosmpl.app`
**Title:**
```text
Show HN: smpl. – Stop impulse buying with a 30-day wishlist cooldown (Next.js + Node 22 SQLite)
```

**First Comment (by maker):**
```markdown
Hi HN! I built **smpl.** (https://gosmpl.app) to break an annoying habit: buying things within 15 minutes of seeing them online, then watching them gather dust.

Instead of checking out, you put the item on a 30-day cooldown wishlist (or any duration you pick per item). A progress ring tracks the wait. If you still want it when the timer ends, buy it on purpose and convert it to your owned inventory. If not, skip it and watch your "money not spent" total grow.

A few product and technical decisions:

1. **Single-Process SQLite Stack:** Built on Next.js 16 App Router and Node 22's built-in `node:sqlite` (`DatabaseSync`) with WAL mode and automated R2 snapshots. No external database daemon, sub-millisecond reads, and simple operations.
2. **Offline-First Typography & Zero Ad Trackers:** No ad scripts, no data selling, and no external font CDNs — Lora is bundled via `next/font/local`.
3. **Try Before Signup:** Guests can start a cooldown right on the landing page in `localStorage`, and items sync automatically on first sign-in.
4. **30-Day Purgatory & Inventory:** A calm home for what you already own, plus a 30-day Purgatory timer for items you're unsure about keeping.
5. **Data Portability:** Every account can download its data as JSON for free, or import existing CSV/Notion/Excel spreadsheets in one click. Pro ($4.29/mo or $34.99/yr) adds unlimited custom categories and spreadsheet/zip exports.

You can try the cooldown right on the landing page without creating an account: https://gosmpl.app.

I'd love your feedback on the cooldown UX, mobile flow, and architecture!
```

---

## 2. Reddit — r/declutter & r/nobuy

**Title:**
```text
I stopped my impulse purchases and decluttered $2,875 of unused items using a 30-day buffer app I built (free to use)
```

**Post Body:**
```markdown
Hey everyone! Over the last year, I struggled with two things:
1. Impulse online shopping (buying items late at night that I regretted weeks later).
2. The sunk cost fallacy keeping unused gadgets and clothes in my closets ("I paid $150 for this, I can't just part with it").

To help break this cycle, I built a calm, ad-free web app called **smpl.** (https://gosmpl.app).

Two features that made a huge psychological difference:

1. **The 30-Day Wishlist Cooldown**: Whenever I feel the urge to buy something non-essential, I add it to the wishlist. It locks it into a 30-day cooldown ring (or any custom duration). Most of the time, after two weeks the urge fades and I skip it, watching my "money not spent" total tick up.
2. **Purgatory, then a record of what left**: When an item sits unused, move it to Purgatory for 30 days. If you still don't need it, sell or donate it and record what you recovered. Watching the cash recovered counter grow turned decluttering from feeling like a loss into an asset recovery win.

It also includes a 1-click CSV importer if you already track things in Excel or Notion, and you can test the cooldown right on the landing page with no signup.

The core tracker (unlimited items, full wishlist cooldown, Purgatory, analytics, and JSON export) is completely free forever. Hope this helps anyone working on a no-buy challenge or decluttering journey!
```

---

## 3. Reddit — r/minimalism & r/Frugal

**Title:**
```text
How a 30-day cooling-off rule (and a simple tool I built for it) stopped my late-night impulse buys
```

**Post Body:**
```markdown
A few months ago, I noticed almost every purchase I regretted had one thing in common: I bought it within 15 minutes of seeing it.

I started enforcing a simple personal rule — every non-essential purchase goes onto a 30-day cooldown list first — and built **smpl.** (https://gosmpl.app) to make sticking to it effortless:

- Add a tempting item with its price and a 30-day (or custom) cooldown timer.
- Watch the timeline of upcoming cooldowns instead of checking out.
- When the urge fades, skip it and add its price to your **Money Not Spent** total.
- If you already own too much, park questionable items in a **30-day Purgatory** box and track proceeds when you sell or donate them.

Private, zero ads, no signup needed to test the cooldown on the homepage, and the core app is free forever. Would love any feedback on what would make it more useful for your no-buy or decluttering routine!
```

---

## 4. Product Hunt Submission Kit

* **Product Name:** smpl.
* **Tagline:** Stop impulse buying. Wait 30 days before you buy.
* **Website URL:** https://gosmpl.app
* **Pricing Model:** Free forever core with optional Pro ($4.29/mo or $34.99/yr, 14-day free trial)
* **Categories:** Productivity, Personal Finance, Minimalism, Organization, Web App

**Maker Comment:**
```markdown
Hey Product Hunt! 👋

I'm Tom, the creator of smpl. (https://gosmpl.app).

Most of us have hundreds of items quietly lingering in closets, storage bins, and desks while online impulse buys keep adding to the pile.

I built **smpl.** as a calm, private, ad-free antidote:
• ⏳ Block impulse purchases with a cooling-off wishlist (30 days by default, custom per item).
• 💸 See a running total of money you decided not to spend.
• 📦 Park items you're unsure about in a 30-day Purgatory timer before letting them go.
• 💰 Track lifetime cash recovered from sold items and donations.
• 📊 Share milestone summary cards in 1 click.
• 📥 Import existing spreadsheets from Excel, Notion, or CSV instantly, and download your data as JSON anytime.

You can try the cooldown right on the homepage with no account. Would love to hear your thoughts and feedback!
```

---

## 5. Directory Submission Copy (Copy-Paste Ready)

### AlternativeTo (alternativeto.net)
* **Name:** smpl.
* **Alternative to:** Sortly, Notion (Inventory), Itemtopia, Nest Egg
* **Short Description:** Calm, private, ad-free personal inventory and impulse-buy cooldown companion with a 30-day wishlist timer, 30-day Purgatory, and resale recovery tracking.
* **License:** Proprietary / Freemium Web App

### SaaSHub (saashub.com)
* **Name:** smpl.
* **URL:** https://gosmpl.app
* **Description:** Stop impulse buying with a 30-day wishlist cooldown and keep a calm, private inventory of everything you own, park unsure items in 30-day Purgatory, and track cash saved and recovered.
