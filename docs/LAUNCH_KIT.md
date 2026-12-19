# smpl. — Complete Launch Kit & Distribution Assets

> **Product:** smpl. ([gosmpl.app](https://gosmpl.app))  
> **Tagline:** Stop impulse buying. Put it on a 30-day wishlist and see the money you didn't spend.  
> **Repository:** [github.com/t0mtait/smpl](https://github.com/t0mtait/smpl)  
> **License:** MIT (Self-hostable & Hosted Cloud)

---

## 1. Hacker News — Show HN

**Timing:** Tuesday or Wednesday between 12:30 – 14:00 UTC (8:30 – 10:00 AM ET)  
**URL to submit:** `https://gosmpl.app` or GitHub repo `https://github.com/t0mtait/smpl`  
**Title:**
```text
Show HN: smpl. – Stop impulse buying with a 30-day wishlist cooldown (Next.js + Node 22 SQLite)
```

**First Comment (by maker):**
```markdown
Hi HN! I built **smpl.** (https://gosmpl.app, code at https://github.com/t0mtait/smpl) to break an annoying habit: buying things within 15 minutes of seeing them online, then watching them gather dust.

Instead of checking out, you put the item on a 30-day cooldown wishlist (or any duration you pick per item). A progress ring tracks the wait. If you still want it when the timer ends, buy it on purpose and convert it to your owned inventory. If not, skip it and watch your "money not spent" total grow.

A few architectural and design decisions:

1. **Zero Database Servers & Zero C++ Bindings:** Built on Next.js 15 App Router and Node 22’s built-in `node:sqlite` (DatabaseSync). There is no PostgreSQL/MySQL to configure, no native compilation dependencies (like better-sqlite3), and no external DB daemon. A single Docker container persists everything cleanly to `./data/smpl.db`.
2. **Offline-First Typography & Assets:** Zero CDNs or external fonts. Inter and Fraunces are bundled offline via `next/font/local`.
3. **Try Before Signup:** Guests can start a cooldown right on the landing page in `localStorage`, and items sync automatically on first sign-in.
4. **30-Day Purgatory & Inventory:** A calm home for what you already own, plus a 30-day Purgatory timer for items you're unsure about keeping.
5. **Data Ownership & Portability:** Every account can download its data as JSON. Pro adds spreadsheet and zip export, and you can import existing spreadsheets in one click.

The project is open source (MIT). You can run it via Docker Compose on any basic VPS or homelab box:

```bash
docker run -d -p 5010:5010 -v ./data:/app/data --name smpl ghcr.io/t0mtait/smpl:latest
```

Or try the hosted version at https://gosmpl.app.

I'd love your feedback on the cooldown UX, mobile flow, and SQLite architecture!
```

---

## 2. Reddit — r/selfhosted

**Title:**
```text
I built smpl. — A lightweight, self-hosted inventory & decluttering companion (Next.js 15 + Node 22 native SQLite, MIT)
```

**Post Body:**
```markdown
Hey r/selfhosted!

Like many of you, I wanted a simple, private way to keep track of physical gear (tech gadgets, tools, cameras, camping gear, seasonal items) without relying on proprietary SaaS or maintaining massive Notion boards.

I built and open-sourced **smpl.** (https://github.com/t0mtait/smpl).

### Why another inventory tool?
Most existing self-hosted inventory software (Grocy, Snipe-IT) is designed for commercial asset tracking or pantries. `smpl.` is built specifically for **intentional personal living**:

- 📦 **Zero-dependency architecture:** Uses Node 22's native `node:sqlite`. No Postgres container, no Redis, no native C++ bindings to recompile.
- ⏳ **The 30-Day Impulse Buffer:** An anti-impulse wishlist. When you want to buy something, stage it on a 30-day cooldown timer (or custom duration).
- 💸 **Money Not Spent:** Tracks the running total of cash you kept in your pocket by skipping impulse buys.
- 💰 **Disposal & Sales Proceeds:** Records sales price and channels (eBay, FB Marketplace) to track lifetime recovered cash.
- 📥 **Spreadsheet Importer:** 1-click CSV/Notion/Excel importer with column auto-detection.
- 🔒 **Privacy by default:** Multi-user support with account isolation, scrypt password hashing, and local disk storage for item photos.

### Docker Compose Quickstart:
```yaml
services:
  smpl:
    image: ghcr.io/t0mtait/smpl:latest
    container_name: smpl
    restart: unless-stopped
    ports:
      - "5010:5010"
    volumes:
      - ./data:/app/data
    environment:
      - NODE_ENV=production
```

GitHub: https://github.com/t0mtait/smpl  
Live demo / hosted app: https://gosmpl.app  

Would love to hear what integrations or features you'd like to see next!
```

---

## 3. Reddit — r/declutter & r/nobuy

**Title:**
```text
I stopped my impulse purchases and decluttered $1,400 of unused items using a 30-day buffer app I built (free to use)
```

**Post Body:**
```markdown
Hey everyone! Over the last year, I struggled with two things:
1. Impulse online shopping (buying items on Amazon or eBay late at night that I regretted weeks later).
2. The sunk cost fallacy keeping unused gadgets and clothes in my closets ("I paid $150 for this, I can't just part with it").

To help break this cycle, I built a calm web app called **smpl.** (https://gosmpl.app).

Two features that made a huge psychological difference:

1. **The 30-Day Wishlist Cooldown**: Whenever I feel the urge to buy something non-essential, I add it to the wishlist. It locks it into a 30-day cooldown ring. 8 times out of 10, after 2 weeks the dopamine rush fades and I delete it, saving real money.
2. **Purgatory, then a record of what left**: When an item sits unused, move it to Purgatory for 30 days. If you still don't need it, sell or donate it and record that. Watching the cash recovered counter tick up turned decluttering from feeling like a loss into an asset recovery win.

We also just added a 1-click spreadsheet importer, so if you already have an Excel or Notion list of items, you can drop your CSV right in.

The core possession tracker is completely free forever. Hope this helps anyone working on a no-buy challenge or decluttering journey this season!
```

---

## 4. Product Hunt Submission Kit

* **Product Name:** smpl.
* **Tagline:** Know what you own. Let go of what you don't.
* **Website URL:** https://gosmpl.app
* **Pricing Model:** Free with optional Pro subscription ($4.29/mo)
* **Categories:** Productivity, Personal Finance, Minimalist, Open Source, Self-Hosted

**Maker Comment:**
```markdown
Hey Product Hunt! 👋

I'm Tom, the creator of smpl. (https://gosmpl.app).

Most of us have hundreds of items quietly lingering in our closets, storage bins, and desks. We hold onto them because of decision fatigue, the sunk cost fallacy, or simply forgetting they exist. Meanwhile, online impulse buys keep adding to the pile.

I built **smpl.** as an antidote: a calm, intentional companion that helps you:
• ⏳ Block impulse purchases with a cooling-off wishlist (30 days by default, custom per item).
• 💸 See a running total of money you decided not to spend.
• 💰 Track lifetime cash recovered from sold items and donations.
• 📊 Share milestone summary receipts with 1 click.
• 📥 Import existing spreadsheets from Excel, Notion, or CSV instantly.
• 🔒 Self-host via Docker or use the hosted cloud app.

Special for the PH community: Create a free account today and reply with your username—I'll gift you a free lifetime Pro upgrade!

Would love to hear your thoughts and feedback!
```

---

## 5. Directory Submission Copy (Copy-Paste Ready)

### Awesome-Selfhosted (GitHub PR)
* **Section:** Miscellaneous / Personal Dashboards / Inventory Management
* **Entry:**
  ```markdown
  * [smpl.](https://github.com/t0mtait/smpl) - A mindful, lightweight personal inventory and decluttering companion built with Next.js 15 and Node 22 native SQLite. `MIT` `NodeJS/Docker`
  ```

### AlternativeTo (alternativeto.net)
* **Name:** smpl.
* **Alternative to:** Sortly, Notion (Inventory), Itemtopia, Nest Egg
* **Short Description:** Mindful, privacy-first personal inventory and decluttering companion with impulse buy prevention and resale recovery tracking.
* **License:** Open Source (MIT) / Free Web App
