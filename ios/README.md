# smpl. for iPhone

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
- Wishlist with cooldown progress, add, skip, and buy
- Owned inventory, item detail, and move to Purgatory
- Purgatory with the 30-day countdown, keep, and let go

Left out of this version: account settings, sharing, import, billing, offloaded history, and social sign-in.

Money follows the server: a blank price is unknown (`—`), and `0` is free. Calendar dates stay `YYYY-MM-DD` local strings.
