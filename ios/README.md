# smpl. for iPhone

> **Development is paused** until the web app has regular users. The code is kept, and the web API still supports it: `/api/auth/{session,login,register}`, `/api/user/profile`, `/api/stats`, `/api/wishlist`, `/api/wishlist/[id]`, `/api/wishlist/[id]/convert`, `/api/items`, `/api/items/[id]/{purgatory,offload}` and `/api/photos/[name]`.

Native SwiftUI client for the existing smpl server. Version 0.1 covers the core flows: sign in, wishlist cooldown, inventory, and Purgatory.

The app talks to the same cookie-session APIs as the web app. It does not rewrite the web client.

## Run

1. Start the smpl server (`npm run dev` in the repo root).
2. Open `ios/Smpl.xcodeproj` in Xcode, or build from the command line:

```bash
xcodebuild -project ios/Smpl.xcodeproj -scheme Smpl -destination 'platform=iOS Simulator,name=iPhone 27.2' build
```

3. On the sign-in screen, point the server URL at your install. The simulator default is `http://127.0.0.1:3000`.
4. Sign in with an existing smpl account, or create one if the server has no users yet.

## Scope

Included:

- Sign in and sign out with the session cookie
- Inventory as the first screen, with search, sort, collapsible category/usage filters beside the title, and category plus subcategory tags
- Prices show the currency symbol only, such as `$45`
- Wishlist with cooldown progress, add, skip, and buy
- Purgatory with the 30-day countdown, keep, and let go
- Profile with stats, name/email/currency settings, and appearance (including dark mode)

Tab order is Wishlist, Inventory, Purgatory, Profile.

Left out of this version: sharing, import, billing, offloaded history, and social sign-in.

Money follows the server: a blank price is unknown (`—`), and `0` is free. Calendar dates stay `YYYY-MM-DD` local strings.
