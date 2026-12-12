# WORFIX in Google Play and the App Store

Everything here is ready except the accounts and keys, which only the owner can create.

## Google Play
1. Create a Google Play developer account (one-time fee) and an app named **WORFIX**, package `site.worfix.app`.
2. Make an upload key once (on your computer):
   `keytool -genkeypair -v -keystore upload.jks -alias worfix -keyalg RSA -keysize 2048 -validity 10000`
3. In GitHub → Settings → Secrets → Actions add:
   `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`worfix`), `ANDROID_KEY_PASSWORD`.
4. The next "Android build" run makes `WORFIX-google-play` (a signed `.aab`). Upload it in Play Console → Testing → Internal.
5. Add the Play App Signing SHA-256 to the Cloudflare variable `ANDROID_CERT_SHA256`, so worfix.site links open the app.
6. Texts for the store page: `listing-uz.md`, `listing-ru.md`, `listing-en.md`. Screenshots: take them in the app at 1080×1920.

## App Store
1. Apple Developer Program account; app ID `site.worfix.app`.
2. Add `APPLE_TEAM_ID` in Cloudflare (for links) and a GoogleService-Info.plist / APNs key for notifications.
3. Signing needs Xcode on a Mac (or a signed CI step with your certificates); the unsigned build is the `WORFIX-unsigned.ipa` artifact.
