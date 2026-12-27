# Zilmivo Screen

This Android 10+ companion connects Chrome on the same phone to the existing Zilmivo Live panel. The user starts a new Android MediaProjection session each time. The companion needs no account, Groq key, accessibility service, microphone or file permission.

## How it works

1. Open Live → Android screen on https://muzamil-chat.vercel.app in Chrome. The Android screen option remains visible in Desktop site mode.
2. Install the signed APK, open Zilmivo Screen, tap Choose screen and select a single app when possible. If Android opens the selected app, switch back to Zilmivo Screen to read the 8-digit code.
3. Enter the code in the same phone’s Chrome tab within two minutes. Grant Chrome local access if prompted. Keep the two apps visible in split screen to avoid background throttling and a recursive preview.
4. Check that the expected content appears before asking a question. Stop from the site, notification or companion. A protected app may show a blank frame. If the connection is lost, stop the helper before starting again.

The app accepts requests on IPv4 loopback only. The server checks Host and the exact production origin. One pairing code issues one in-memory session token. Five wrong attempts terminate the session. The screen reader starts after pairing. The last preview stays in memory. Screen lock, Android revocation, ten minutes total or a minute without authorized frame requests ends the session. The normal Zilmivo Live rules apply to Ask and Auto guide. Preview frames are only sent to Groq for analysis through the signed-in website.

## Build and test

Use PowerShell 7, Android Studio’s JBR, Android SDK Platform 35 and Build Tools 36.0.0. The script accepts -Sdk and -Jdk for other locations.

```powershell
./android/build.ps1
$bin = 'C:\Program Files\Android\Android Studio\jbr\bin'
& "$bin\javac.exe" -d build/bridge-test android/src/LocalBridge.java android/test/BridgeTest.java
& "$bin\java.exe" -ea -cp build/bridge-test app.zilmivo.screen.BridgeTest
npm.cmd test
```

The build outputs a signed APK under public. The first build generates the signing identity in the ignored data/android-signing folder. The password is protected with Windows DPAPI for the current user. Keep a secure backup of the key and its password for updates. Never commit either. Increase versionCode and versionName and update the public download path for releases. If changing the production domain, update LocalBridge.ORIGIN and distribute the rebuilt APK.
