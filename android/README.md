# Zilmivo Screen 2.0

Install the signed APK on the Android 10+ phone that will share its screen. Start each session from the app and approve Android's screen capture prompt. Choose one app where possible. Share the whole screen only if you need to switch between apps and can keep notifications and other private content out of view. Protected screens may appear blank.

## Modes

- **Voice assistant**. Sign in to Zilmivo in Chrome first. Select a spoken language, tap Choose screen and allow notifications and the microphone. Tap Enable in Chrome → Enable voice. If needed, paste the code into Live → Android screen → Voice. Allow local access if Chrome asks. Leave Chrome and the companion in Recents. Open the desired app and tap Ask in the notification. Close the shade and speak. Pause voice stops listening. Each conversation pauses on silence, after three replies or after one minute.
- **Another device**. Tap Choose screen and Copy code. Give the 8 digits only to your intended viewer. On a phone or computer, the viewer signs in and opens Live → Android screen → Another device, enters the code and presses Connect. Compare the fresh 6-digit number with the viewer before approving on the sharing phone. The viewer receives up to one image per second. No remote control, audio or AI analysis is provided in this mode.
- **Chrome on this phone**. Copy the code into Live → Android screen → This phone in Chrome. Allow local access if prompted. Use split screen for Auto guide.

Stop sharing from the app or its notification. Locking the phone, revoking projection, leaving the session unpaired for two minutes or reaching ten minutes ends capture. The viewer can save what is visible. Avoid sharing sensitive content.

## Data flow

The two same-phone modes use a loopback socket restricted to 127.0.0.1 and the exact production web origin. Pairing codes are single-use. Voice setup gives the app a short-lived grant only for Live. Android speech services may process audio online. The app sends the transcript, one screen image and short context per question to the site for Groq vision. Text-to-speech reads the answer on the phone. The voice mode does not expose a local preview endpoint.

Remote viewing exchanges public keys over Supabase Realtime. The phone and browser derive separate session keys for previews and control messages and display a comparison number. The phone waits for explicit owner approval and a ready viewer. It sends encrypted JPEG previews, skips unchanged frames and stops after loss of contact. The website publishes only the Realtime URL and Supabase publishable key. No session image is written to chat history or file storage by the companion.

## Build and test

Use PowerShell 7, Android Studio’s JBR, Android SDK Platform 35 and Build Tools 36.0.0. The build script accepts -Sdk and -Jdk for other locations. It downloads and verifies the WebSocket and logging libraries. Android supplies org.json on phones. The host tests use a separate JSON jar.

```powershell
./android/build.ps1
npm.cmd test
$bin = 'C:\Program Files\Android\Android Studio\jbr\bin'
$json = 'build/screen-libs/json-20250517.jar'
if (!(Test-Path $json)) {
    Invoke-WebRequest 'https://repo.maven.apache.org/maven2/org/json/json/20250517/json-20250517.jar' -OutFile $json
}
if ((Get-FileHash $json).Hash -ne '3EA61B2A06E31EDF1C91134FE9106B0EBB16628BE169F3DB75BC7A2B06B45796') { throw 'JSON jar mismatch' }
& "$bin\javac.exe" -encoding UTF-8 -cp 'build/screen-libs/*' -d build/bridge-test android/src/ScreenChannel.java android/src/LocalBridge.java android/src/RemoteBridge.java android/test/BridgeTest.java android/test/RemoteTest.java
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.BridgeTest
# Optional Realtime integration with a synthetic payload and the project's Supabase publishable key
node --env-file=.env.local android/test/remote.mjs "$bin\java.exe"
```

The first build generates the signing identity under the ignored data/android-signing folder. Windows DPAPI protects the password for the current user. Back up the key and password securely for updates. Never commit either. Increase versionCode and versionName and update public download paths for releases. If changing the production domain, update LocalBridge.ORIGIN and the app instructions and distribute a rebuilt APK.
