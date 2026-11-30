# smpl. — Complete Launch Kit & Distribution Assets

> **Product:** smpl. ([gosmpl.app](https://gosmpl.app))  
> **Tagline:** Know what you own. Let go of what you don't.  
> **Repository:** [github.com/t0mtait/smpl](https://github.com/t0mtait/smpl)  
> **License:** MIT (Self-hostable & Hosted Cloud)

---

## 1. Hacker News — Show HN

**Timing:** Tuesday or Wednesday between 12:30 – 14:00 UTC (8:30 – 10:00 AM ET)  
**URL to submit:** `https://gosmpl.app` or GitHub repo `https://github.com/t0mtait/smpl`  
**Title:**
```text
Show HN: smpl. – A mindful, self-hosted personal inventory app built with Node 22 SQLite
```

**First Comment (by maker):**
```markdown
Hi HN! Over the past couple of years, my home accumulated clutter. Spreadsheets were tedious to update, dedicated home inventory apps felt like enterprise barcode asset scanners or insurance forms, and Notion databases quickly became bloated and slow.

I built **smpl.** (https://gosmpl.app, code at https://github.com/t0mtait/smpl) to explore a calmer, more intentional approach to what we own.

A few architectural and design decisions:

1. **Zero Database Servers & Zero C++ Bindings:** Built on Next.js 15 App Router and Node 22’s built-in `node:sqlite` (DatabaseSync). There is no PostgreSQL/MySQL to configure, no native compilation dependencies (like better-sqlite3), and no external DB daemon. A single Docker container persists everything cleanly to `./data/smpl.db`.
2. **Offline-First Typography & Assets:** Zero CDNs or external fonts. Inter and Instrument Serif are bundled offline via `next/font/local`.
3. **The 30-Day Impulse Buffer (Wishlist):** Rather than letting impulse purchases hit my credit card, candidates sit in a 30-day cooling-off buffer with a priority rating. Most impulses fade within 10–14 days. If I still want it on day 31, it converts to inventory with one click.
4. **Transparent Declutter Heuristics (0–100):** Every possession is continuously scored across idle time, usage frequency, duplicate categories, depreciation, and cadence, accompanied by a plain-English explanation of why it was flagged.
5. **Data Ownership & Portability:** Everything can be exported to CSV or JSON anytime, and you can import your existing spreadsheets in 1 click.

The project is fully open source (MIT). You can run it via Docker Compose on any basic VPS or homelab box in 30 seconds:

```bash
docker run -d -p 5010:5010 -v ./data:/app/data --name smpl ghcr.io/t0mtait/smpl:latest
```

Or check out the hosted version at https://gosmpl.app.

I would love your feedback on the heuristic scoring model, UX, and self-hosting experience!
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
- ⏳ **The 30-Day Impulse Buffer:** An anti-impulse wishlist. When you want to buy something, stage it on a 30-day cooldown timer.
- 🧠 **Smart Declutter Scoring:** Ranks idle possessions by months since last used, replacement value, and cadence to surface what you should sell or donate.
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
2. **Sales & Donation Recovery Tracking**: When an item sits unused for months, the app scores it and highlights it. When I sell or donate it, I record it. Watching my "Cash Recovered" counter tick up turned decluttering from feeling like a loss into an asset recovery win.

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
