# Guaranteed Path to 10 Real Users by End of the Week

> **Goal:** 10 active, registered users on [gosmpl.app](https://gosmpl.app) before the week ends.  
> **Philosophy:** High-touch, value-first, zero-spam outreach. You aren't "selling"; you are offering a free tool built specifically for problems people are actively discussing online.

---

## 🎯 The 3 Infallible Channels

To hit 10 real users, you only need:
1. **Show HN & r/selfhosted post** (~15–50 users)
2. **Direct Reddit Outreach to 10 active seekers** (~4–6 users)
3. **Directory Listings (Awesome-Selfhosted, AlternativeTo)** (~2–5 users)

---

## 📅 The Day-by-Day Action Plan

### Day 1 (Monday): Seeding & Outreach Setup
- [ ] **Warm up Reddit Searches:**  
  Search Reddit for recent posts (last 14 days) using these exact queries:
  - `subreddit:declutter "inventory"` or `"spreadsheet"` or `"tracking"`
  - `subreddit:nobuy "app"` or `"wishlist"` or `"impulse"`
  - `subreddit:selfhosted "home inventory"` or `"track possessions"`
- [ ] **Send 5 Value-First DMs** to people asking for solutions (use Template A below).
- [ ] **Verify hosted environment:** Check [gosmpl.app](https://gosmpl.app) sign-up flow on mobile to ensure zero friction.

---

### Day 2 (Tuesday): Show HN Launch Day
- [ ] **08:30 AM ET (13:30 UTC):** Submit **Show HN** on [news.ycombinator.com](https://news.ycombinator.com/submit).
  - Use the exact title and maker comment from `docs/LAUNCH_KIT.md`.
- [ ] **Be active in the thread for 3 hours:** Reply to every question about SQLite, architecture, and privacy within 10 minutes.
- [ ] Expected outcome: 15–50 signups and multiple GitHub stars.

---

### Day 3 (Wednesday): r/selfhosted & Directory Submissions
- [ ] **10:00 AM ET:** Post the `r/selfhosted` thread (from `docs/LAUNCH_KIT.md`).
- [ ] **Submit to Free Directories (Takes 15 mins):**
  1. **AlternativeTo.net**: Add `smpl.` as an alternative to Sortly and Itemtopia.
  2. **Awesome-Selfhosted**: Open a pull request adding smpl. under Personal Dashboards / Inventory.
  3. **SaaSHub.com**: Submit `gosmpl.app`.
- [ ] **Send 5 more personalized DMs** on Reddit (Template B).

---

### Day 4 (Thursday): Niche Community Sharing (r/declutter & r/nobuy)
- [ ] **01:00 PM ET:** Post the story in `r/declutter` or `r/nobuy` using the 30-day wishlist cooldown and the purgatory timer.
- [ ] Focus on the emotional relief of the 30-day wishlist cooldown and the zero-guilt purgatory box.

---

### Day 5 (Friday): Conversion & Feedback Checkpoint
- [ ] Check user registrations in database (`SELECT id, email, created_at FROM users`).
- [ ] Email or message the first 10 users:
  - *"Hey! Tom here, maker of smpl. Saw you cataloged a few items. What was confusing or missing during your first 5 minutes? Upgraded your account to lifetime Pro as a thank you!"*
- [ ] You now have 10+ real users, active qualitative feedback, and your initial core believers.

---

## ✉️ Direct Outreach DM Templates

### Template A: For someone asking about tracking/decluttering
> **Subject:** Thought you might find this free inventory & cooldown tool helpful
> 
> "Hey [Username]! Saw your post in r/declutter about wanting a better way to keep track of items without drowning in a complicated spreadsheet.
> 
> I had the exact same frustration, so I built a calm web app called smpl. (https://gosmpl.app). It gives you a 30-day wishlist cooldown to curb impulse buys, a 30-day Purgatory timer for things you're unsure about keeping, and a 1-click CSV importer if you already have a list.
> 
> The core app (including the full wishlist cooldown, the money-not-spent tracker, and a JSON download of your data) is completely free. Would love to gift you a free lifetime Pro upgrade (unlimited custom categories, plus spreadsheet and zip export) if you want to try it out!"

### Template B: For someone struggling with impulse buying (r/nobuy / r/frugal)
> **Subject:** Free 30-day impulse buffer tool
> 
> "Hey [Username]! Loved your perspective in r/nobuy on fighting online shopping impulses.
> 
> I built a simple companion app called smpl. (https://gosmpl.app) with a 30-day Wishlist cooldown timer (or any duration per item). Whenever you want to buy something, you put it on the cooldown list—usually after 10–14 days the urge fades, you skip it, and your 'money not spent' counter ticks up. You can even try it right on the landing page with no signup.
> 
> It's 100% free to use. Let me know if you check it out, happy to hook you up with a free lifetime Pro account!"
