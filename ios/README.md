# smpl. for iPhone

Native SwiftUI app for the smpl server. It uses the same accounts and APIs as the web app.

To build, test or preview it, read [DEVELOPMENT.md](DEVELOPMENT.md). No Mac is needed.

## What it does

- **Wishlist:** add, edit, remove and move to inventory; categories, store links and cooldown progress
- **Inventory:** search and sort; filter by category, usage and quality; add, edit and delete items with photos
- **Purgatory:** the 30-day countdown, keep, and let go
- **Bulk actions:** hold a row in any list to select it, then act on everything selected
- **Introduction:** three pages after signing up, and later from Profile
- **Profile:** stats, offloaded items, settings, notifications and appearance
- **Share sheet:** put a product link from another app on the wishlist
- **Widget:** what to decide next
- **Notifications:** when a cooldown or purgatory wait ends

It connects to `https://gosmpl.app`.

Left out: import, billing and sharing lists.

Notifications are planned on the phone. A change made on the web, or from the share sheet, reaches them the next time the app opens.

A blank price is unknown (`—`), and `0` is free.
