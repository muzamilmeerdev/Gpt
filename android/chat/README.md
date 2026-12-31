# Muzamil Mir’s AI for Android

The chat APK launches https://muzamil-chat.vercel.app/ as an Android Trusted Web Activity. Authentication, file selection and chat sessions stay in the phone’s browser. A browser can show its toolbar while it verifies the site or when leaving the verified origin for sign-in. The launcher opens the same HTTPS page in a browser if it cannot start a trusted session.

This updates the Zilmivo AI APK in place. The chat APK declares no Android permissions. On launch it compares the companion’s installed version code locally with the Screen release bundled at build time from public/android-releases.json. It offers an optional download when the installed companion is older. Only the companion app requests MediaProjection for Android screen sharing.

## Release

Run `./android/chat/build.ps1` from the repository root using PowerShell 7 on Windows with Android SDK platform 35, Build Tools 36.0.0 and Android Studio’s JBR. The script checks the AndroidX archives, verifies the APK signature and checks the site's Digital Asset Links certificate fingerprint.

Keep the signing identity and Windows-protected password in the ignored `data/android-signing` folder private. Back them up securely. The public `/.well-known/assetlinks.json` contains only a package name, a relation and the signing certificate fingerprint.

For updates, increment the manifest version code and name. Keep the Android app page, APK download URL and download headers in sync. If the production domain changes, update the HTTPS URL in ChatActivity.java and strings.xml, then publish the asset links file on the new domain. Test that file without a redirect and check the trusted launch on a phone with Chrome set up.
