# Muzamil Mir’s Screen

Install this APK over Zilmivo Screen using Android’s Update option. Versions through 3.1 have no release checker. Send users to [/android#update](https://muzamil-chat.vercel.app/android#update) on the sharing phone. No chat APK or login is required.

On Android the website offers the update in the same-phone tools and on links from Enable in Chrome, including before login. Browsers with earlier Screen reminder history can also see it on the home page. The browser cannot read the installed version. Not now defers the reminder for a day. Download update and Already updated hide reminders for that release in that browser. The direct link remains available. The chat APK checks the installed companion version locally.

Starting with 3.2, the app checks the public release list on resume while idle. Successful automatic checks are spaced six hours apart. Not now defers the same release for a day. Check for updates bypasses the delay. Downloads require user action and Android confirms installation.

Install the signed APK on the Android 10+ phone that will share its screen. Start each session from the app and approve Android's screen capture prompt. Choose one app where possible. Share the whole screen only if you need to switch between apps and can keep notifications and other private content out of view. Protected screens may appear blank.

## Modes

- **Voice assistant**. Sign in to Muzamil Mir’s AI in Chrome first. Open ⋮ → Voice assistant, choose a spoken language and allow notifications and the microphone. Tap Enable in Chrome → Enable voice. If needed, paste the code into Live → Voice assistant. Allow local access if Chrome asks. Leave Chrome and the companion in Recents. Open the desired app and tap Ask in the notification. Close the shade and speak. Pause voice stops listening. Each conversation pauses on silence, after three replies or after one minute.
- **Connect screen**. On the phone, tap Connect screen and approve Android’s sharing prompt. On a laptop or another phone, sign in and open Connect another device in the sidebar or visit [the pairing screen](https://muzamil-chat.vercel.app/#connect). On the website, enter the three digits under the QR in order, tap Connect, then choose one. Check that the two words match on both screens before tapping the same digit on the phone. Decline unexpected requests. Alternatively use Share link and send the invitation to one trusted viewer. They open it and pick a number. You can also choose Scan QR, or use Download QR or Share QR on the phone and select Upload QR on the viewer. Both phone buttons save a PNG in Downloads. Send it only to the intended viewer. Keep the phone unlocked and return to the Screen app. The same invitation lasts two minutes from creation, including time spent sending it. The sharing phone shows three numbers below the QR immediately. They stay disabled until the viewer picks one of the same numbers. The viewer tells the phone owner which number they chose. Tapping the same number on the phone authorizes sharing. A different number or Decline ends the request. Switch to the app you chose. Live video uses P2P. If the direct connection fails, an encrypted preview travels through the relay. The relay carries no audio. For direct video, the phone owner can enable **Share device audio** before connecting. This is off for every new session. The viewer taps **Hear audio** or **Mute**. Android requires audio permission for playback capture, which can include allowed media or game audio from any app in the same profile, even if only one app is visible. This feature never opens a microphone, captures live calls or saves recordings. Players can block sharing.
- **Chrome on this phone**. Open ⋮ → Chrome on this phone. Copy the code into Live → This phone in Chrome. Allow local access if prompted. Use split screen for Auto guide.

Stop sharing from the app or its notification. Pairing expires after two minutes. In Screen 3.7 and later, connected viewers have no fixed time limit. Locking the phone, revoking projection, disconnecting or losing contact ends capture. The separate Voice assistant session still expires after ten minutes. The viewer can save what is visible. Avoid sharing sensitive content.

## Data flow

The two same-phone modes use a loopback socket restricted to 127.0.0.1 and the exact production web origin. Pairing codes are single-use. Voice setup gives the app a short-lived grant only for Live. Android speech services may process audio online. The app sends the transcript, one screen image and short context per question to the site for Groq vision. Text-to-speech reads the answer on the phone. The voice mode does not expose a local preview endpoint.

Remote viewing exchanges public keys over Supabase Realtime. The phone and browser derive separate session keys for previews and control messages and show the same three number choices. The phone waits for explicit owner approval and a ready viewer. The approved peer receives a send-only WebRTC stream from the existing projection. Both peers use Google STUN for candidate discovery. Direct connections can expose IP addresses to the other peer. If direct video is unavailable, the encrypted JPEG preview continues at up to one frame per second. No TURN service is required for this fallback. No session image is written to chat history or file storage by the companion.

The app uses Nayuki's QR Code generator to encode a version 2 invitation locally. It contains a random room identifier, an expiry time and a SHA-256 fingerprint of the temporary public key from the phone. The browser checks this fingerprint during pairing. The viewer uses jsQR to read the code locally. Camera frames are separate from the shared screen. The scanner closes on a match, cancellation, page hide or a two-minute timeout. The browser reads a saved QR image locally.

The three digits locate a phone for up to two minutes. A signed-in viewer searches two rotating lookup channels to cover clock boundaries. Each waiting phone returns a temporary ticket and a public key fingerprint. Multiple matching replies cancel the lookup. The server checks the ticket before returning the separate number session. Anyone can guess short codes, so compare both words with the viewer before tapping a number. The QR and Share link use a separate random room.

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
& "$bin\javac.exe" -encoding UTF-8 -cp 'build/screen-libs/*' -d build/bridge-test android/src/ScreenChannel.java android/src/LocalBridge.java android/src/RemoteBridge.java android/src/PairingQr.java android/test/BridgeTest.java android/test/RemoteTest.java
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.BridgeTest
# Optional QR and Realtime integration with a synthetic payload and the project's Supabase publishable key
node --env-file=.env.local android/test/remote.mjs "$bin\java.exe"
node --env-file=.env.local android/test/remote.mjs "$bin\java.exe" --wrong
```

Keep the existing signing identity under the ignored data/android-signing folder. Windows DPAPI protects the password for the current user. Back up both securely. Never commit either. Update the manifest and public/android-releases.json together. Increment versionCode and use a major.minor filename. Rebuild the APK before publishing the release metadata. If changing domains, update LocalBridge.ORIGIN and the app instructions and distribute a rebuilt APK.

```powershell
& "$bin\javac.exe" -encoding UTF-8 -cp 'build/bridge-test;build/screen-libs/*' -d build/bridge-test android/src/ScreenRelease.java android/test/ReleaseTest.java
& "$bin\java.exe" -ea -cp 'build/bridge-test;build/screen-libs/*' app.zilmivo.screen.ReleaseTest
```
