# Mood Pixels for Android

Open this directory in Android Studio with JDK 17 and Android SDK 35. The app runs on Android 8.0 or later and uses Kotlin and Android RemoteViews. The launcher is a pairing and widget setup screen. The Home Screen widget saves directly to Mood Pixels.

## Build and test

Run `./gradlew :app:testDebugUnitTest :app:assembleDebug`. The test suite uses Robolectric with API 26 and 35. It covers setup, Home Screen layout inflation and tap targets, and check-in dates, offsets and response handling. Use the signed APK for regular use. A debug build uses a different signing certificate.

## Connect a device

Open https://mood-pixels.vercel.app/widget?platform=android, sign in and get a one-time code. Paste it into Mood Pixels. Pairing a new phone replaces the previous connection. Use the launcher’s Add to Home Screen action or choose Mood Pixels from the Android widget picker. Resize horizontally for the compact or wide layout.

## Behaviour

The Android client sends a one-time code to /api/widget/pair and uses its limited credential for /api/widget/save. It never requests account history. Its private preferences hold an encrypted credential and the most recent confirmed daily selection. Android Keystore protects the encryption key. A green check is shown after a successful save from this installation. Tap another face to change the mood on today’s check-in, including one made on the website. The first save uses the default energy for the chosen mood. Subsequent edits preserve energy and the nudge. A repeated choice changes nothing. Older connections can enable mood changes on the widget setup page without pairing again. A fresh local date clears the check on refresh. Changes on other devices or the website do not synchronise the check. The website can revoke access.

## Future releases

Keep application ID app.moodpixels.widget and increment versionCode from 2 for the next release. Use the original release signing key, alias moodpixels. The private signing material is held separately by the publisher. Never commit or publish it.

Release signing certificate SHA-256

`96e31b9dc9d8b4f630585894ac6633ea6fecd5995a1ffb2de921a3ea21687e64`
