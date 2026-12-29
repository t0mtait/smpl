# Slice: Complete remaining iPhone tickets (GOSMPL-71 to GOSMPL-81)

**Tickets:** GOSMPL-71, GOSMPL-72, GOSMPL-73, GOSMPL-74, GOSMPL-75, GOSMPL-76, GOSMPL-77, GOSMPL-78, GOSMPL-79, GOSMPL-80, GOSMPL-81.
**Left out:** GOSMPL-22 (`{owner}`), GOSMPL-32 & GOSMPL-33 (non-iOS, awaiting user decision), GOSMPL-56–70 (already merged on `origin/master` in PRs #13 and #15).
**Open `audit.md` items:** None.
**Checks:** `ios/scripts/xcodegen.sh`, `ios/scripts/check.sh`, `npm run lint`, `npm run check`, `npm run smoke` (no `AREAS` on `origin/master`), `docker build -t smpl-check .`. Do not run `ios/scripts/preview.sh` (save Revyl minutes).

## 1. GOSMPL-71 — Memory + disk photo cache, cleared on sign-out
- New `ios/Core/PhotoCacheStore.swift`: Foundation-only disk cache under a given directory (default `Caches/smpl-photos`), keyed by `(path, small)` -> safe filename `"\(small ? "list" : "full")-\(lastPathComponent)"` (rejecting empty/`..`/`/`). Methods: `read(path:small:) -> Data?`, `write(_:path:small:)`, `clear()`, pruning oldest files over 100 MB.
- `ios/Smpl/Views/Photos.swift`: `PhotoCache.load` checks `NSCache`, then `PhotoCacheStore.shared.read`, then `api.photoData` (writing raw bytes to disk). Add `PhotoCache.clear()` clearing both `NSCache` and `PhotoCacheStore.shared`.
- `ios/Smpl/SessionStore.swift`: call `PhotoCache.clear()` in `signedOut()`.

## 2. GOSMPL-72 — Sync dark mode palette with `app/globals.css`
- New `ios/Core/ThemeTokens.swift`: exact RGB `(Int, Int, Int)` constants matching `app/globals.css` `.dark`: `paper (16,15,14)`, `card (25,24,22)`, `wash (34,33,30)`, `line (51,50,45)`, `lineSoft (36,35,32)`; dark chips: 1 `(169,199,159)/(33,43,30)`, 2 `(224,161,132)/(44,33,28)`, 3 `(151,185,219)/(28,36,46)`, 4 `(217,188,114)/(44,37,19)`, 5 `(194,160,199)/(39,32,43)`, 6 `(128,197,191)/(26,42,41)`, 7 `(220,152,158)/(46,30,33)`, 8 `(156,153,142)/(34,33,30)`.
- `ios/UI/Theme.swift`, `ios/Smpl/SmplApp.swift`: use `ThemeTokens`.
- `ios/Smpl/Assets.xcassets/Paper.colorset/Contents.json`: dark RGB `(0.063, 0.059, 0.055)`.

## 3. GOSMPL-73 — Wishlist item photos (display + upload)
- `ios/Core/APIClient.swift`: add `uploadWishlistPhoto(wishID: Int, _ photo: PhotoUpload) async throws -> WishlistItem` (`POST /api/wishlist/\(wishID)/photo`, multipart `photo` + optional `thumb`).
- `ios/Smpl/LibraryStore.swift`: `saveWish` returns `WishlistItem`; add `uploadWishlistPhoto(wishID: Int, _ photo: PhotoUpload) async throws`.
- `ios/Smpl/Views/WishlistView.swift`: `WishDetailView` shows large `PhotoView(path:size: .full)` (height 240, tap -> `FullPhotoView`) when `item.photoPath` is non-empty. `WishFormView` adds the same `photoCard` (camera when available + `PhotosPicker`), keeping `@State private var saved: WishlistItem?` so failed photo upload preserves the saved wish and lets the user retry without duplicating.
- Add `/api/wishlist/[id]/photo` to rule 11 in `CLAUDE.md`.

## 4. GOSMPL-74 — Undo skip + delete without counting
- `ios/Core/Models.swift`: extend `SkipWishlistResponse` with `avoidedId: Int?` and `deletedItem: WishlistItem?`; add `RestoreWishlistResponse { let item: WishlistItem; let avoided: AvoidedTotals }`.
- `ios/Core/APIClient.swift`: add `removeWishlistItem(id: Int, avoided: Bool = true) async throws -> SkipWishlistResponse` (`DELETE /api/wishlist/\(id)` or `?avoided=false`) and `restoreWishlistItem(_ item: WishlistItem, avoidedId: Int?) async throws -> RestoreWishlistResponse` (`POST /api/wishlist/restore`). Keep `skipWishlistItem(id:)` delegating to `removeWishlistItem(id: id, avoided: true).avoided`.
- `ios/Smpl/LibraryStore.swift`: `skip(_:)` calls `removeWishlistItem(avoided: true)`, removes wish, updates `avoided`, sets `Toast` with `"Undo"` calling `restoreWishlistItem(deleted, avoidedId: resp.avoidedId)`. Add `deleteWish(_:)` calling `removeWishlistItem(avoided: false)` with `"Undo"` (`avoidedId: nil`).
- `ios/Smpl/Views/WishlistView.swift`: skip dialog in `WishlistView` & `WishDetailView` offers `"Skip — money not spent"`, `"Remove without counting"` (`.destructive`), and `"Keep waiting"` (`.cancel`).
- Add `/api/wishlist/restore` to rule 11 in `CLAUDE.md`.

## 5. GOSMPL-75 — Invalid server URL error
- `ios/Core/AppConfig.swift`: `serverURL(_:)` accepts case-insensitive `http`/`https`, rejects blank/malformed/non-http(s)/missing host.
- `ios/Smpl/SessionStore.swift`: `signIn`, `register`, and social sign-in all gate on `applyServerURL()`, setting `lastError = APIClientError.invalidURL.localizedDescription` without changing `api.baseURL` or calling the old server.

## 6. GOSMPL-76 — Prompt for current password when changing email
- `ios/Core/Models.swift` (or `Drafts.swift`): add `ProfileRules.needsPasswordForEmailChange(currentEmail: String, newEmail: String, hasPassword: Bool) -> Bool`.
- `ios/Smpl/Views/ProfileView.swift`: stop reading the Password card's `currentPassword` in `saveProfile()`. Use dedicated `@State private var emailPassword = ""` and `@State private var showEmailPasswordSheet = false`. When `needsPasswordForEmailChange` is true, show an inline `"Current password"` field inside the Profile card; if tapped `"Save profile"` while empty, open a confirmation sheet prompting for current password before submitting. Never prompt when `hasPassword == false`. Clear `emailPassword` on success.

## 7. GOSMPL-77 — Restore offloaded items + `closed` disposition
- `ios/Core/Models.swift`: add `case closed` (`label: "Closed"`) to `Disposition`.
- `ios/Core/APIClient.swift`: add `restoreItem(id: Int) async throws -> InventoryItem` (`PUT /api/items/\(id)`).
- `ios/Smpl/LibraryStore.swift`: add `restore(_ item: InventoryItem) async` updating `items` and `changed()`.
- `ios/Smpl/Views/PurgatoryView.swift`: `LetGoSheet` lays out all 4 `Disposition.allCases` cleanly (2-column `LazyVGrid` or horizontal scroll) with no wrapping clipping at 390px.
- `ios/Smpl/Views/ItemDetailView.swift` & `OffloadedView.swift`: when `item.isOffloaded`, show `"Restore to inventory"` action (and context menu in `OffloadedView`) calling `library.restore(item)`.
- Clarify `PUT /api/items/[id]` in rule 11 of `CLAUDE.md`.

## 8. GOSMPL-78 — `SmplTests` Xcode target + unit tests
- New `ios/Core/InventorySorting.swift`: move `InventorySortKey`, `InventoryUsageFilter`, and `InventoryFilter.apply(items:query:category:usage:sortKey:ascending:)` out of `InventoryView.swift` into `Core/`.
- `ios/project.yml`: add `SmplTests` (`type: bundle.unit-test`, `platform: iOS`, `sources: [Core, Tests]`, `GENERATE_INFOPLIST_FILE: true`) and attach to `Smpl` scheme `test.targets`. Run `ios/scripts/xcodegen.sh`.
- `ios/Tests/CoreTests.swift` & `ServerTests.swift`: guard `@testable import SmplCore` with `#if canImport(SmplCore)`. Add unit tests covering: `Formatters` (`nil` -> `"—"`, `0` -> `"$0"`, symbol-only currency for USD/CAD/AUD/EUR/GBP/JPY/INR/CHF/SEK/BRL, local `YYYY-MM-DD` dates), `Cooldown` (`daysWaiting`, `remaining`, `progress`, `isReady`), `InventoryFilter` (all 5 sort keys asc/desc, unknown values/dates sort last in both directions, tie-breaks, usage filters), and JSON decoding for every API model (`User`, `ProfileResponse`, `MoneyStats`, `WishlistItem`, `WishlistResponse`, `SkipWishlistResponse`, `RestoreWishlistResponse`, `InventoryItem`, `CategoryGroup`, `AuthProvidersResponse`).
- `.github/workflows/ios.yml`: after `build`, run `xcodebuild -project Smpl.xcodeproj -scheme Smpl -configuration Debug -destination "<available iPhone simulator>" -derivedDataPath build -only-testing:SmplTests test`.

## 9. GOSMPL-79 — In-app account deletion
- `app/api/user/account/route.ts`: keep `confirmationMatches(body.confirmation)`. Additionally, if `typeof body.password === "string"` and `fullUser?.passwordHash` is non-empty, require `verifyPassword(body.password, fullUser.passwordHash)` else return `400 { error: "Current password is incorrect" }`.
- `ios/Core/APIClient.swift`: add `deleteAccount(confirmation: String, password: String?) async throws` (`DELETE /api/user/account`, clears cookies + token store).
- `ios/Smpl/SessionStore.swift`: add `deleteAccount(confirmation: String, password: String?) async throws` calling `api.deleteAccount` then `signedOut()`.
- `ios/Smpl/Views/ProfileView.swift`: add `"Delete account"` button opening a sheet with clear permanent-deletion warning, `"delete my account"` confirmation field, current-password `SecureField` (only when `hasPassword == true`), error banner, loading state, and confirm button disabled until valid.
- Add `/api/user/account` to rule 11 in `CLAUDE.md`.

## 10. GOSMPL-80 — Privacy Manifest, legal links, Keychain session storage
- New `ios/Smpl/PrivacyInfo.xcprivacy`: `NSPrivacyTracking: false`, `NSPrivacyCollectedDataTypes` (Email, Name, Photos, User ID for app functionality, linked, no tracking), `NSPrivacyAccessedAPITypes` (`NSPrivacyAccessedAPICategoryUserDefaults` with `CA92.1` and `1C8F.1`; `NSPrivacyAccessedAPICategoryFileTimestamp` with `C617.1`). Include in `Smpl`, `SmplShare`, `SmplWidget` in `ios/project.yml`. Validate plist XML in `ios/scripts/check.sh`.
- `ios/Core/AppConfig.swift`: add `legalURL(path: String, base: String = server) -> URL?` and `keychainAccessGroup: String?` (optional `Info.plist` key `SmplKeychainAccessGroup`).
- `ios/Smpl/Views/SignInView.swift` & `ProfileView.swift`: add `"Privacy Policy"` (`/privacy`) and `"Terms of Service"` (`/terms`) links via `AppConfig.legalURL`.
- New `ios/Core/SessionKeychain.swift`: `SessionCookieRecord: Codable`, `SessionTokenStore` protocol (`load(server:)`, `save(_:server:)`, `clear(server:)`), `InMemorySessionStore`, and `#if canImport(Security)` `KeychainSessionStore` (`kSecAttrService = "app.smpl.ios.session"`, `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, uses `accessGroup` when set and falls back cleanly on `errSecMissingEntitlement` `-34018`).
- `ios/Core/APIClient.swift`: accept `tokenStore: SessionTokenStore? = nil`; hydrate `smpl_session` into `cookies` on init/baseURL change if missing, persist `smpl_session` after responses, delete from both on `clearCookies()`. `AppConfig.makeClient()` wires `KeychainSessionStore` on Darwin.

## 11. GOSMPL-81 — Sign in with Apple and Google sign-in
- **Migration v12 (`lib/db/migrations.ts` + `lib/schema.sql`):**
  ```sql
  CREATE TABLE IF NOT EXISTS mobile_auth_codes (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_mobile_auth_codes_user ON mobile_auth_codes(user_id);
  ```
- `lib/db/users.ts`: add `createMobileAuthCode(userId: number, ttlSeconds = 60): string` (32 random bytes, stores SHA-256 hash, cleans expired rows) and `consumeMobileAuthCode(code: string): number | null` (atomic delete+return if unexpired). Delete `mobile_auth_codes WHERE user_id = ?` in `deleteUserAccount`.
- `lib/oauth.ts`: add `isGoogleConfiguredNow(): boolean` (reads env dynamically, keeps `isGoogleConfigured`); extend `createOAuthState`/`parseOAuthState` with optional `client?: "web" | "ios"`.
- New `lib/apple-auth.ts`: `isAppleConfiguredNow(): boolean` (checks `APPLE_BUNDLE_ID || APPLE_CLIENT_ID`, non-placeholder), `appleAudiences(): string[]`, `verifyAppleIdentityToken(token: string, opts: { audiences: string[]; nonce?: string; fetchJwks?: () => Promise<AppleJwk[]>; now?: number }): Promise<AppleUserInfo>` verifying RS256 signature via `node:crypto` (`createPublicKey({ key, format: "jwk" })`), `iss === "https://appleid.apple.com"`, `aud`, `exp`, `sub`, and `sha256(nonce)` when JWT carries `nonce`. Add to `tsc` list in `scripts/run-tests.mjs`.
- New `app/api/auth/providers/route.ts`: `GET` -> `{ google: isGoogleConfiguredNow(), apple: isAppleConfiguredNow() }`.
- `app/api/auth/oauth/[provider]/route.ts` & `callback/route.ts`: support `?client=ios` on Google; on iOS callback success redirect to `smpl://auth/callback?code=<one-time-code>`, on error `smpl://auth/callback?error=<msg>`.
- New `app/api/auth/oauth/exchange/route.ts`: `POST { code }` (rate-limited) -> consumes code, `startSession`, sets `SESSION_COOKIE`, returns `{ user }`.
- New `app/api/auth/oauth/apple/route.ts`: `POST { identityToken, nonce, name? }` (rate-limited) -> verifies via `verifyAppleIdentityToken`, finds or creates/links verified account via `findOAuthAccount` / `linkVerifiedOAuthAccount`, `startSession`, sets `SESSION_COOKIE`, returns `{ user }`.
- `ios/Core/Models.swift` & `APIClient.swift`: `AuthProvidersResponse { let google: Bool; let apple: Bool }`; `authProviders()`, `exchangeOAuthCode(_:)`, `signInWithApple(identityToken:nonce:name:)`.
- New `ios/Smpl/SocialAuth.swift` + `SessionStore.swift` + `SignInView.swift`: fetch `authProviders()` for current server; render native `SignInWithAppleButton` only if `apple`, `"Continue with Google"` (`ASWebAuthenticationSession` with callback scheme `"smpl"`) only if `google`; handle loading/cancel/errors cleanly; validate server URL first.
- Add `/api/auth/providers`, `/api/auth/oauth/apple`, `/api/auth/oauth/exchange` to rule 11 in `CLAUDE.md`, and note Team ID / Sign in with Apple / Keychain access group setup in `ios/DEVELOPMENT.md`.

## Files allowed to touch (in order)
1. `lib/schema.sql`, `lib/db/migrations.ts`, `lib/db/users.ts`, `lib/oauth.ts`, `lib/apple-auth.ts`
2. `app/api/user/account/route.ts`, `app/api/auth/providers/route.ts`, `app/api/auth/oauth/[provider]/route.ts`, `app/api/auth/oauth/[provider]/callback/route.ts`, `app/api/auth/oauth/exchange/route.ts`, `app/api/auth/oauth/apple/route.ts`
3. `tests/account.test.ts`, `tests/mobile-auth.test.ts`, `scripts/run-tests.mjs`
4. `ios/Core/ThemeTokens.swift`, `ios/Core/PhotoCacheStore.swift`, `ios/Core/SessionKeychain.swift`, `ios/Core/InventorySorting.swift`, `ios/Core/AppConfig.swift`, `ios/Core/Models.swift`, `ios/Core/Drafts.swift`, `ios/Core/APIClient.swift`
5. `ios/UI/Theme.swift`, `ios/Smpl/Assets.xcassets/Paper.colorset/Contents.json`, `ios/Smpl/SmplApp.swift`, `ios/Smpl/PrivacyInfo.xcprivacy`, `ios/Smpl/SessionStore.swift`, `ios/Smpl/LibraryStore.swift`, `ios/Smpl/SocialAuth.swift`
6. `ios/Smpl/Views/Photos.swift`, `ios/Smpl/Views/InventoryView.swift`, `ios/Smpl/Views/WishlistView.swift`, `ios/Smpl/Views/PurgatoryView.swift`, `ios/Smpl/Views/ItemDetailView.swift`, `ios/Smpl/Views/OffloadedView.swift`, `ios/Smpl/Views/ProfileView.swift`, `ios/Smpl/Views/SignInView.swift`
7. `ios/Tests/CoreTests.swift`, `ios/Tests/ServerTests.swift`, `ios/project.yml`, `ios/Smpl.xcodeproj/**`, `ios/scripts/check.sh`, `.github/workflows/ios.yml`, `CLAUDE.md`, `ios/DEVELOPMENT.md`

## Named tests (every criterion)
- **Node (`tests/mobile-auth.test.ts` + `tests/account.test.ts`):** `migration v12 from v0/v11 creates mobile_auth_codes`; `mobile auth code single-use and expiry`; `apple jwt verification (valid, bad sig, expired, wrong aud, wrong iss, wrong nonce)`; `oauth state carries client=ios`; `deleteAccount rejects wrong password when provided and allows omission`.
- **Swift Core (`ios/Tests/CoreTests.swift`, runs in Linux `swift test` and macOS `xcodebuild test`):** `PhotoCacheStoreTests` (71); `ThemeTokensTests` matching `globals.css` dark values (72); `AppConfigTests` invalid URLs & legal URLs (75, 80); `ProfileRulesTests` email change password requirement (76); `DispositionTests` includes `.closed` (77); `FormatterTests`, `CooldownTests`, `InventorySortingTests` (unknowns last in both directions), `ModelDecodingTests` (78); `SessionKeychainTests` (80).
- **Swift Server (`ios/Tests/ServerTests.swift`, against local Next server):** wishlist photo upload + thumb fetch (73); wishlist delete `?avoided=false` & skip + `/api/wishlist/restore` undo (74); email change password check (76); offload `.closed` + `PUT /api/items/[id]` restore (77); `DELETE /api/user/account` validation + deletion (79); Keychain-backed `SessionTokenStore` session restore without `HTTPCookieStorage` (80); `GET /api/auth/providers` (81).
- **CI:** `ios/scripts/check.sh` validates `PrivacyInfo.xcprivacy` plist XML, Swift syntax, `CoreTests`, `ServerTests`; `.github/workflows/ios.yml` builds `Smpl` + runs `xcodebuild test -only-testing:SmplTests`.
