# Muzamil Mir’s Screen

Install this APK over Zilmivo Screen using Android’s Update option. Versions through 3.1 have no release checker. Send users to [/android#update](https://muzamil-chat.vercel.app/android#update) on the sharing phone. No chat APK or login is required.

On Android the website offers the update in Live → Android screen and on links from Enable in Chrome or Show on my devices, including before login. Browsers with earlier Screen reminder history can also see it on the home page. The browser cannot read the installed version. Not now defers the reminder for a day. Download update and Already updated hide reminders for that release in that browser. The direct link remains available. The chat APK checks the installed companion version locally.

Starting with 3.2, the app checks the public release list on resume while idle. Successful automatic checks are spaced six hours apart. Not now defers the same release for a day. Check for updates bypasses the delay. Downloads require user action and Android confirms installation.

Install the signed APK on the Android 10+ phone. Use Connect app only to skip screen capture. For video sessions, approve Android's screen capture prompt and choose one app where possible. Share the whole screen only if you need to switch between apps and can keep notifications and other private content out of view. Protected screens may appear blank.

## Modes

- **Voice assistant**. Sign in to Zilmivo in Chrome first. Select a spoken language, tap Choose screen and allow notifications and the microphone. Tap Enable in Chrome → Enable voice. If needed, paste the code into Live → Android screen → Voice. Allow local access if Chrome asks. Leave Chrome and the companion in Recents. Open the desired app and tap Ask in the notification. Close the shade and speak. Pause voice stops listening. Each conversation pauses on silence, after three replies or after one minute.
- **Another device**. On the viewer, sign in and open Live → Android screen → Another device. On the sharing phone choose Another device → Choose screen and return to Muzamil Mir’s Screen. On the viewer, tap Scan QR and point the camera at the phone, or enter the 8 digits and tap Connect. Only show the code to the intended viewer. Compare the fresh 6-digit number before approving on the sharing phone. Switch to the app being shared. Viewing starts without preview control, audio or AI analysis.
- **Connect app only** pairs from Another device without a projection, microphone or background service. Use Live → Android screen → Another device on a laptop or phone to scan or type the code. Compare the six digits and approve the viewer first.
- **Request app control** is available in 3.5 with either connection. Only the local phone owner can approve the request within 45 seconds. Video transmission stops on approval. The shared Screen panel allows tab navigation, text size changes, scrolling and up to eight temporary checklist entries. The phone validates each action and sends the panel state over the encrypted link. No operating system input events are sent. Stop on either peer ends the connection. Leaving Screen on the sharing phone, locking it, eight seconds without a heartbeat or the ten-minute session limit also revoke the grant. Each connection starts with an empty list and needs fresh approval.
- **Point & zoom** lets the approved video viewer ask once per pairing to mark and zoom the preview. Open the sharing notification to review the request. Only a local confirmation within 45 seconds grants preview control. The Screen app shows the latest marked preview frame in memory. Either peer can revoke preview control without ending viewing. Stop pointing before requesting app control.
- **Chrome on this phone**. Copy the code into Live → Android screen → This phone in Chrome. Allow local access if prompted. Use split screen for Auto guide.

Stop sharing from the app or its notification. Locking the phone, revoking projection, leaving the session unpaired for two minutes or reaching ten minutes ends capture. The viewer can save what is visible. Avoid sharing sensitive content.

## Data flow

The two same-phone modes use a loopback socket restricted to 127.0.0.1 and the exact production web origin. Pairing codes are single-use. Voice setup gives the app a short-lived grant only for Live. Android speech services may process audio online. The app sends the transcript, one screen image and short context per question to the site for Groq vision. Text-to-speech reads the answer on the phone. The voice mode does not expose a local preview endpoint.

Remote viewing exchanges public keys over Supabase Realtime. The phone and browser derive separate session keys for previews and control messages and display a comparison number. The phone waits for explicit owner approval and a ready viewer. The approved peer receives a send-only WebRTC stream from the existing projection. Both peers use Google STUN for candidate discovery. Direct connections can expose IP addresses to the other peer. If direct video is unavailable, the encrypted JPEG preview continues at up to one frame per second. No TURN service is required for this fallback. No session image is written to chat history or file storage by the companion.

The app uses Nayuki's QR Code generator to encode the temporary remote code locally as `ZILMIVO:SCREEN:1:<8 digits>`. The viewer uses jsQR to read the code locally. Camera frames are separate from the shared screen. The scanner closes on a match, cancellation, page hide or a 90-second timeout.

Optional discovery announces the model and pairing code for up to 110 seconds from Chrome. Sign in to the same account on both devices, tap Show on my devices in the companion and confirm Show my phone in Chrome. Select the phone under My devices on the viewer. The signed-in website obtains rotating account-specific encryption keys via /api/live/devices. The website never lists phones simply because the app is installed. Discovery and viewing require separate actions.

## Build and test

Use PowerShell 7, Android Studio’s JBR, Android SDK Platform 35 and Build Tools 36.0.0. The build script accepts -Sdk and -Jdk for other locations. It downloads and verifies the WebRTC, WebSocket and logging libraries. Android supplies org.json on phones. The host tests use a separate JSON jar.

```powershell
./android/build.ps1
npm.cmd test
$bin = 'C:\Program Files\Android\Android Studio\jbr\bin'
$json = 'build/screen-libs/json-20250517.jar'
if (!(Test-Path $json)) {
    Invoke-WebRequest 'https://repo.maven.apache.org/maven2/org/json/json/20250517/json-20250517.jar' -OutFile $json
}
if ((Get-FileHash $json).Hash -ne '3EA61B2A06E31EDF1C91134FE9106B0EBB16628BE169F3DB75BC7A2B06B45796') { throw 'JSON jar mismatch' }
& "$bin\javac.exe" -encoding UTF-8 -cp 'build/screen-libs/*' -d build/bridge-test android/src/ScreenChannel.java android/src/LocalBridge.java android/src/SharedFocus.java android/src/AppSession.java android/src/RemoteBridge.java android/src/PairingQr.java android/test/BridgeTest.java android/test/RemoteTest.java android/test/SharedFocusTest.java android/test/AppSessionTest.java
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.AppSessionTest
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.SharedFocusTest
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.BridgeTest
# Optional QR and Realtime integration with a synthetic payload and the project's Supabase publishable key
node --env-file=.env.local android/test/remote.mjs "$bin\java.exe"
```

Keep the existing signing identity under the ignored data/android-signing folder. Windows DPAPI protects the password for the current user. Back up both securely. Never commit either. Update the manifest and public/android-releases.json together. Increment versionCode and use a major.minor filename. Rebuild the APK before publishing the release metadata. If changing domains, update LocalBridge.ORIGIN and the app instructions and distribute a rebuilt APK.

```powershell
& "$bin\javac.exe" -encoding UTF-8 -cp 'build/bridge-test;build/screen-libs/*' -d build/bridge-test android/src/ScreenRelease.java android/test/ReleaseTest.java
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.ReleaseTest
```
