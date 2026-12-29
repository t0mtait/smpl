# Working on the iPhone app

For people and agents. There is no Mac, so nothing here needs one.

> **Revyl simulator minutes are limited** (free plan: 1,200 a month, shared by everything). A simulator uses minutes until it is stopped, even when nobody is looking at it.
>
> - Do the free steps first. Use a simulator only for what they cannot show.
> - Write down what you will look at before you start. One session, a few minutes, all checks in it.
> - Never leave one running, not even "for the user to try". Finish with `ios/scripts/preview.sh stop` and see `[]`.
> - If a command fails or you get interrupted, stop the simulator first, then investigate.
> - Do not use `revyl build` or `revyl dev`: remote builds use minutes too. GitHub builds the app for free.

## The loop

| Step | Command | Costs | Proves |
| --- | --- | --- | --- |
| 1. Check | `ios/scripts/check.sh` | nothing | Swift syntax, `Core` tests, the API client against a local smpl server |
| 2. Compile | push the branch and open a pull request; the **iOS** workflow runs | nothing | the app, share sheet and widget build with Xcode |
| 3. Look | `ios/scripts/preview.sh start`, look, `ios/scripts/preview.sh stop` | **minutes** | it looks and works right on an iPhone |

Step 1 needs Docker and `npm ci`. It does not type-check SwiftUI; only step 2 does. Read compile errors in the workflow log, fix them all, then push once.

File names must be unique across all folders. After adding, moving or deleting a Swift file, or editing `project.yml`, run `ios/scripts/xcodegen.sh` and commit `Smpl.xcodeproj`. Never edit the project file by hand.

## Layout

| Folder | What | Rules |
| --- | --- | --- |
| `Core/` | models, API client, dates, money, drafts, reminders plan, widget data | Foundation only, so it is tested on Linux. Put logic here |
| `UI/` | theme and form controls | shared with the share sheet: no `UIApplication.shared` |
| `Smpl/` | the app | `LibraryStore` holds what all tabs show; change data through it |
| `Share/` | share sheet: adds a link to the wishlist | |
| `Widget/` | Home Screen widget | |
| `Tests/` | tests for `Core`; `ServerTests` talks to the local server | |

The app, share sheet and widget share the session cookie and a little data through the app group `group.app.smpl.ios`. Signing out must clear the cookie, reminders and widget data.

Money and dates follow rules 5 and 6 in the root `CLAUDE.md`: a blank price is `null` and shows `—`, `0` is free, dates are local `YYYY-MM-DD`. Use `Money.parse` and `Formatters`; do not write new ones.

A new endpoint in `APIClient` must also be added to rule 11 in the root `CLAUDE.md`.

## Using Revyl

Install once: see [docs.revyl.ai](https://docs.revyl.ai), then `revyl auth login` (the user approves it in a browser). The project and app IDs are in `ios/.revyl/config.yaml`. Run `revyl` commands from `ios/`.

```bash
ios/scripts/preview.sh status   # minutes left, and what is running
ios/scripts/preview.sh start    # the iOS workflow's build of the current commit
revyl device screenshot --out /tmp/screen.png
revyl device tap --target "Wishlist tab"
revyl device instruction "add a wishlist item called Lamp for 40"
revyl device navigate smpl://purgatory
ios/scripts/preview.sh stop     # always
```

A simulator left idle stops after 5 minutes. That is a safety net, not a way to finish.

Sign in with the test account. Its details are Revyl secrets; never print them or write them down:

```bash
revyl device instruction "type {{global.REVYL_TEST_EMAIL}} into the Email field"
revyl device instruction "type {{global.REVYL_TEST_PASSWORD}} into the Password field"
revyl device instruction "tap the Sign in button"
```

The app talks to the **live** site, `https://gosmpl.app`. Only add test items, only in this account, and delete them afterwards. Never create accounts or change the profile, email or password.

If the user wants to try the app themselves, `revyl build upload --file <zip> --platform ios --app <app id> --preview` gives a link that starts a simulator only when opened. Tell them it uses minutes until they close it.

Known problems:

- Secrets added while a simulator is running are not visible to it. Restart the session.
- Sometimes a session starts without the app. Stop it and start again.
- Revyl's checks on pull requests are off in `.revyl/config.yaml`, because each one would use minutes.
- The simulator has no camera. Use the photo library there.

## What still needs a real iPhone or a paid Apple account

- The camera.
- TestFlight, the App Store and installing on a phone. The app group (`group.app.smpl.ios`), Sign in with Apple capability (`com.apple.developer.applesignin`), and Keychain Sharing access group (`SmplKeychainAccessGroup` in `Info.plist` plus matching Team ID in `Smpl.entitlements`) must be registered for the app, the share sheet and the widget.
