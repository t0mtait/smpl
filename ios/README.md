# smpl. for iPhone

Native SwiftUI app for the smpl server. It uses the same accounts and APIs as the web app.

To build, test or preview it, read [DEVELOPMENT.md](DEVELOPMENT.md). No Mac is needed.

## What it does

- **Wishlist:** add, edit, skip and buy; categories, store links and cooldown progress
- **Inventory:** search, sort and filter; add and edit items with photos; mark as used today
- **Purgatory:** the 30-day countdown, keep, and let go
- **Profile:** stats, offloaded items, settings, notifications and appearance
- **Share sheet:** put a product link from another app on the wishlist
- **Widget:** money not spent, and what to decide next
- **Notifications:** when a cooldown or purgatory wait ends

It connects to `https://gosmpl.app`. If you host smpl. yourself, tap "I host smpl. myself" on the sign-in screen and enter your address.

Left out: import, billing, sharing lists and social sign-in.

Notifications are planned on the phone. A change made on the web, or from the share sheet, reaches them the next time the app opens.

A blank price is unknown (`—`), and `0` is free.
