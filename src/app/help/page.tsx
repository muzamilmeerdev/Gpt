import Link from "next/link";
import { appName, author, chatApk, chatName, github, publicMetadata, screenApk, screenName, screenVersion } from "@/lib/site";
import { WebInstall } from "../app-tools";
import { Guide } from "../guide";

export const metadata = publicMetadata("/help", `Help and installation | ${appName}`,
  `Contact Muzamil Ahmad Mir for help with ${appName} or learn how to install the app, sign in, upload notes and manage conversations.`);

const supportEmail = "muzamilmeerdev@gmail.com";
const supportPhone = "+91 91035 94759";

export default function Help() {
  return (
    <Guide title="Help & installation">
      <section className="download-strip" aria-label="Android downloads">
        <div><strong>{chatName} for chat</strong><p>Use your existing account for chats, files and saved history.</p>
          <a href={chatApk} download>Download chat APK</a> <WebInstall />
        </div>
        <div><strong>{screenName}</strong><p>Share an Android screen with another device or ask by voice.</p>
          <a href={screenApk} download>Download screen APK</a>
        </div>
      </section>
      <p><Link href="/android">Compare apps and see Android installation steps →</Link></p>
      <section className="help-contact" id="contact" aria-labelledby="contact-heading" data-nosnippet="">
        <h2 id="contact-heading">Contact {author.name}</h2>
        <div className="help-actions">
          <a href={`mailto:${supportEmail}?subject=${encodeURIComponent(appName + " support")}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="4" width="20" height="16" rx="3" />
              <path d="m3 6 9 7 9-7" />
            </svg>
            <span>Email<strong>{supportEmail}</strong></span>
          </a>
          <a href={`tel:${supportPhone.replaceAll(" ", "")}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
              <path d="M4.6 2.5h3a1.6 1.6 0 0 1 1.5 1.2L10 7a1.7 1.7 0 0 1-.5 1.7L8 10.2A15 15 0 0 0 13.8 16l1.5-1.5A1.7 1.7 0 0 1 17 14l3.3.9a1.6 1.6 0 0 1 1.2 1.5v3a2 2 0 0 1-2.2 2.1A19 19 0 0 1 2.5 4.7a2 2 0 0 1 2.1-2.2Z" />
            </svg>
            <span>Call<strong>{supportPhone}</strong></span>
          </a>
        </div>
        <p>For your privacy, leave out passwords, sign-in codes, API keys and private chats.</p>
      </section>
      <h2>Getting started</h2>
      <p>{appName} is an independent AI chat app for studying, writing and programming. You need an internet connection to sign in and chat.</p>
      <details open>
        <summary>How do I install {appName}?</summary>
        <p>Choose <strong>Install web app</strong> above. On Android, you can also open Chrome’s menu, select Install and create shortcut or Add to Home screen, then Install. On iPhone, open the site in Safari and choose Share → Add to Home Screen.</p>
      </details>
      <details>
        <summary>How do I sign in or reset my password?</summary>
        <p>If Continue with Google is available, select it and choose your Google account. Use the same verified email as your existing {appName} account to access your saved chats.</p>
        <p>Use your existing email and password, even if you joined under an earlier app name. To create an account, select Create an account and follow the confirmation email. If you forgot your password, select Forgot password? on the login screen. Check your spam folder if the email hasn’t arrived.</p>
      </details>
      <details>
        <summary>Do I need my own API key?</summary>
        <p>When the site provides shared access, you can sign in and start chatting. Select Groq in Settings and leave the optional key blank to use the shared GPT-OSS model. It reads text and documents. For images, choose a model that supports vision.</p>
      </details>
      <details>
        <summary>Why didn’t the AI reply?</summary>
        <p>Check your connection first. Select the model name to open Settings and check the provider and model. Shared access has a usage limit. If you use a personal key, check its permissions and available credit with your provider. Keep keys out of chat messages.</p>
      </details>
      <section id="android">
        <h2>Live screen sharing on Android</h2>
        <p>Version 3.1 or earlier? <a href="/android#update">Open the Screen update</a> on the sharing phone. You can update without signing in or installing the chat app.</p>
        <p>Stop sharing, download the APK and open it. Tap <strong>Update</strong> in Android. Keep the old app installed. Version {screenVersion} checks for future releases when opened and includes a <strong>Check for updates</strong> button.</p>
        <p><a href={screenApk} download>Download {screenName} {screenVersion} (Android APK, 24 MB)</a> · Android 10 or later. This app comes directly from this site, outside Google Play. Install the update on the phone you want to share.</p>
        <details open>
          <summary>How do I see my phone on a laptop or another phone?</summary>
          <p>On the laptop or second phone, sign in to the website and open <strong>Live → Android screen → Another device</strong>.</p>
          <p>On the sharing phone, open {screenName} and tap <strong>Another device → Choose screen</strong>. Pick a single app where possible. Return to {screenName} after allowing Android to share.</p>
          <p><strong>Scan QR</strong> on the website starts the viewer’s camera. Allow camera access and point it at the QR in {screenName}. The camera stops as soon as it reads the code.</p>
          <p><strong>Enter a code</strong> if you prefer. Type the 8 digits on the website and press <strong>Connect</strong>. Both options expire after two minutes. Only share the code with the intended viewer.</p>
          <p>Return to {screenName}. Compare the 6 digits with the viewer and tap <strong>Numbers match · Allow viewer → Allow</strong> only if they match. Switch to the app you chose. A protected screen can appear black.</p>
          <p>To find your own devices by name, sign in to the same account on both. Tap <strong>Show on my devices</strong> on the phone and confirm <strong>Show my phone</strong> in Chrome. Keep that tab open and select the phone under <strong>My devices</strong> on the viewer.</p>
          <p><strong>Live video</strong> means a direct connection is active. If you see <strong>Preview</strong>, check that both devices have a stable connection. Try the same Wi-Fi network and start a new session. Preview updates about once per second. Remote viewing starts in view-only mode and shares no sound.</p>
        </details>
        <details>
          <summary>How do I control the Screen app from a laptop or Android?</summary>
          <p>On the sharing phone, open {screenName} 3.5 or later and tap <strong>Another device → Connect app only</strong>. Keep Screen open. On the other device, open <strong>Live → Android screen → Another device</strong>. Scan the QR or enter the eight digits. Confirm the six matching digits on the phone.</p>
          <p>Choose <strong>Request app control</strong> on the viewer. The phone owner has 45 seconds to tap <strong>Allow this session</strong> or <strong>Deny</strong>. If video was on, it switches off. Both people can use the Screen panel, change text size, scroll Help and check off shared steps. The viewer can add up to eight steps.</p>
          <p>Either person can tap <strong>Stop &amp; disconnect</strong>. Leaving Screen, locking the sharing phone or losing the connection also ends control. The session lasts at most ten minutes. Use a fresh code and approve again to reconnect.</p>
        </details>
        <details>
          <summary>How do I control the shared preview?</summary>
          <p>With Screen 3.4 or later, share video using <strong>Choose screen</strong>. On the viewer, choose <strong>Point &amp; zoom</strong> below the video. On the sharing phone, return to {screenName} or tap the sharing notification. Choose <strong>Allow this session</strong> or <strong>Deny</strong> within 45 seconds.</p>
          <p>The viewer can click or tap to mark a spot, zoom up to 3× and drag to pan. Open {screenName} on the sharing phone to see the last marked image. Only the phone owner can tap buttons in other apps.</p>
          <p>Either person can choose <strong>Stop control</strong> and keep viewing. A new session is required after refusal or revocation. Use <strong>Stop sharing</strong> to end the connection.</p>
        </details>
        <details open>
          <summary>How do I ask about another app by voice?</summary>
          <p>In {screenName}, choose <strong>Voice assistant</strong> and a spoken language. Tap <strong>Choose screen</strong> and allow the microphone, notifications and screen sharing. Choose a single app for privacy. To ask which app you’ve switched to, share the entire screen only when all visible content is safe.</p>
          <p>Tap <strong>Enable in Chrome → Enable voice</strong> on this phone. If the code isn’t filled in, use <strong>Copy code</strong>, then paste it into <strong>Live → Android screen → Voice</strong>. Allow local access if Chrome asks.</p>
          <p>Leave the app and Chrome in Recents. Open another app, pull down the {screenName} notification, tap <strong>Ask</strong>, close the notification shade and speak. Listen for the answer. Voice pauses on silence, after three replies or after one minute. Tap Ask to continue.</p>
        </details>
        <details>
          <summary>How do I use Chrome on the same phone?</summary>
          <p>Choose <strong>Chrome on this phone</strong> in the app. Copy your code into <strong>Live → Android screen → This phone</strong> in Chrome. Allow local access. Keep both apps visible in split screen for Auto guide.</p>
        </details>
        <p>Use <strong>Stop sharing</strong> in the Android app or notification. Locking the screen ends the session. All modes stop after ten minutes. Some protected screens appear blank.</p>
      </section>
      <h2>Working with chats</h2>
      <details>
        <summary>How do I get help with my screen?</summary>
        <p>Sign in and select <strong>Live</strong> beside the message box. In {screenName}, select <strong>Share screen</strong> and choose a tab or window. You can also use <strong>Choose screenshot</strong> on a phone or computer.</p>
        <p>Hide sensitive details, choose a language and ask what you want to do. Try “Where do I change the font size?” Tap <strong>Ask</strong> to send one image. Check the suggested step and any marker on the preview. You make the clicks yourself.</p>
        <p>For automatic help, turn on <strong>Auto guide</strong> and ask your first question. On a shared screen, the app checks for changes and sends a new frame when the view settles. Enable <strong>Speak steps</strong> to listen as you work. To review a suggested click, select <strong>Show marker</strong> and then <strong>Live view</strong> to resume.</p>
        <p>You can also tap <strong>Next step</strong> manually. For screenshots, use <strong>Replace</strong> first. Dictation and reading aloud depend on your browser. Use <strong>Stop sharing</strong> or close Live to end the session.</p>
      </details>
      <details>
        <summary>How do I search the web?</summary>
        <p>Tap Web search next to the plus button and ask a complete question. Search uses the site’s shared Groq service for that message only. Leave files out and include the place or date you care about. Open the source links to check the details.</p>
      </details>
      <details>
        <summary>How can I ask about my notes?</summary>
        <p>Tap the plus button and choose a PDF, DOCX, text file or supported image. Wait for the upload to finish, then try asking “Can you explain the first example in my notes?” Check the answer against the original document.</p>
      </details>
      <details>
        <summary>How do I find or delete a chat?</summary>
        <p>Open the sidebar and choose Search chats. Use the three dots next to a conversation to rename, archive or delete it. Archive keeps a chat in Archived chats. Deleting a saved chat also removes the files attached to it.</p>
      </details>
      <details>
        <summary>What does Temporary chat do?</summary>
        <p>It keeps the conversation out of your saved history. Closing or refreshing the page clears it. Your request still goes to an AI provider, and usage totals can still be recorded. See <Link href="/privacy">Privacy</Link> for details.</p>
      </details>
      <h2>Report a problem</h2>
      <p>Check the <a href={github + "/Gpt/issues"}>project’s GitHub issues</a>. Reports there are public. Leave out account details, private messages, passwords and keys.</p>
    </Guide>
  );
}
