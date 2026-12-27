# MAXSAVE APK commerce

This adds Android APK distribution to the existing portal, without changing its three public/private page structure or D1 binding. The GitHub storage repo must be private: maxtradeadv/portal-apk. Configure Cloudflare Worker runtime values, not browser or repository code:

- APK_GITHUB_REPO: maxtradeadv/portal-apk
- APK_GITHUB_TOKEN: fine-grained GitHub token scoped only to that repo (Contents read/write)
- MIDTRANS_SERVER_KEY_APK: secret, matching the mode below
- MIDTRANS_SIGNATURE_SECRET_KEY: secret for HTTP notifications
- MIDTRANS_MODE: production (or sandbox for separate testing)

CMS: select Applications, Android APK, upload a signed APK (up to 80 MiB), enter version and price (0 means free; paid apps min IDR 1,000), then publish. Each upload creates a separate private release; do not delete releases for past purchases. The APK format check is a ZIP signature check, not a malware scan or Android signature verification; publish only your own verified signed builds. CMS APK transactions displays latest recorded order states and can check configurations without charging. No external account-level Midtrans webhook changes: Snap sets a transaction-specific webhook and return URLs.

For paid downloads, price and asset are captured on the server. The order token is hashed in D1. The browser keeps a recovery link (bearer credential); keep it private, especially before opening a payment app. No account/password or automated receipt email is implemented. Payment status is fetched directly from Midtrans before every paid download; webhook signature plus server check governs recorded order status. A browser may block automatic download, so a manual button remains. Downloads contain no GitHub credentials or external signed URL. The system controls distribution from MAXSAVE, not copying/sharing an installed APK; app-level licensing would be a separate feature.

Tests: node --experimental-sqlite --test tests/*.test.mjs. They mock GitHub and Midtrans and do not spend money. Real production verification: upload a small APK with price 0 and verify download. Next, publish a paid test APK with an intentional price, verify pending cannot download, then complete a real purchase manually to check the configured payment method and redirect. Do not test real payments without merchant approval.
