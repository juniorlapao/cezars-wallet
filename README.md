# Cezar's Wallet (one Android app)

One app. It reads the payment alerts from Google Wallet, NAB and CommBank, sorts each payment into a category, updates your budgets and warns you at 80% and 100%. Everything stays on the phone. The app has **no internet permission**.

## What is inside
- `app/src/main/assets/www/` the screens and the brain (HTML, CSS, JavaScript). Works offline.
- `app/src/main/java/dev/cezar/wallet/` the Android part: reads notifications (`CaptureService`), encrypted storage (`Store`), budget alerts (`BudgetNotifier`, `BudgetMath`), and the window that shows the screens (`MainActivity`).
- `tests/` automatic tests. Run `./tests/run-all.sh` (needs Node 22 and Java 17).
- `.github/workflows/build-apk.yml` builds the app file in the cloud for free.
- `signing/` the key that signs the app. Keep this repository **private**. Using the same key each time lets a new version install over the old one without losing data.

## Get the app file (APK)
1. Create a **private** repository on GitHub and upload this folder.
2. Open the **Actions** tab, choose **Build the Android app**, press **Run workflow**.
3. When it turns green, open the run and download **Cezars-Wallet-app**. Unzip it. Inside is `app-release.apk`.
4. Send the APK to your phone (Drive, USB or email) and open it. Allow "install unknown apps" for the app you opened it from.

## First start on the phone
1. Open **Cezar's Wallet** > More > Payment capture, and follow the three steps.
2. If Android says "Restricted setting": Settings > Apps > Cezar's Wallet > three dots (top right) > **Allow restricted settings**. Then try again.
3. Battery: Settings > Apps > Cezar's Wallet > Battery > **Unrestricted**. On Samsung also remove it from "Sleeping apps".
4. Allow notifications so budget alerts can reach you.

## Backups
The app keeps a copy each day for 7 days. In More > Backup and restore you can also save a file (with an optional password) to Drive or your computer. If you uninstall the app, its data goes with it, so save a file first.

## Honest limits
- Not tested on a real phone yet. The logic (categories, duplicates, imports, budgets) has automatic tests; the Android part must be tried on the S24+.
- Notification wording can change when NAB, CommBank or Google update their apps. Payments that cannot be read are skipped, never guessed. Import a statement to fill gaps.
- Future ideas (savings goals, health score, AI assistant, cash-flow forecast beyond month end, card repayment tracking) are not in version 1.
