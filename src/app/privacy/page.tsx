import Link from "next/link";
import { appName, chatName, publicMetadata, screenName } from "@/lib/site";
import { Guide } from "../guide";

export const metadata = publicMetadata("/privacy", `Privacy and data controls | ${appName}`,
  `See how ${appName} handles accounts, AI requests, uploaded files, temporary chats, cookies and personal API keys.`);

export default function Privacy() {
  return (
    <Guide title="Privacy & data">
      <p>{appName} runs on Vercel and uses Supabase for sign-in, saved conversations and file storage. The public website includes a creator profile. Your chat history requires a signed-in account.</p>
      <p>The <Link href="/android">{chatName} chat APK</Link> opens this website using a compatible browser on your phone. It uses that browser’s sign-in session. Signing out in the browser also signs you out in the app. The separate {screenName} app handles Android screen sharing.</p>
      <p>The chat APK checks the installed version of the screen companion locally. The Screen app checks this site for a public release list when opened. This check sends no screen images or pairing codes. Update reminders and dismissal preferences stay on your device. You choose whether to download and install an update.</p>
      <h2>Account and browser storage</h2>
      <p>If you choose Google sign-in, Google shares your account identifier, email address and basic profile with Supabase to sign you in. {appName} checks that your Google email is verified. Your Google password stays with Google.</p>
      <p>Supabase handles your email, display name and password sign-in. The app uses session cookies to keep you signed in and stores your theme preference in this browser. Log out in Settings when you finish on a shared device.</p>
      <h2>Messages and attachments</h2>
      <p>Regular conversations, extracted document text and attachment details are saved to your account. Uploaded files for regular chats use private storage. Files are processed when you attach them. Avoid sending confidential documents, passwords or other sensitive information.</p>
      <p>To generate replies, the app sends your prompt, relevant conversation history and supported attachment content to your selected AI provider. The shared GPT-OSS model runs on Groq. Other shared requests can pass through Vercel AI Gateway. Your provider’s data handling also applies.</p>
      <h2>{screenName}</h2>
      <p>The optional <a href="/help#android">{screenName} Android app</a> requests screen capture permission each session. Share a single app when possible. Whole-screen sharing can include notifications and private content. In same-phone modes, Copy code puts your temporary code on the clipboard.</p>
      <p>Scan QR reads the invitation with the viewer’s camera. Upload QR reads a saved image. The browser processes both locally. Scanning stops after a match, when you leave the page or after two minutes.</p>
      <p>Download QR and Share QR save a PNG in the phone’s Downloads folder. Share QR opens Android’s share menu. Only send the image to someone you trust. The invitation expires after two minutes. The file remains until you delete it.</p>
      <p>Tapping the number the viewer chose gives them permission to see your screen. A different number or Decline ends the request. No screen image goes to the viewer before approval.</p>
      <p>When you enter three digits, the site checks your sign-in and uses a temporary lookup channel to find waiting phones. The phone replies with a short-lived ticket, expiry time and a public key fingerprint. Someone can guess three digits. Compare the two words with the viewer and only approve someone you trust.</p>
      <p>Share link uses Android’s share menu. Anyone who receives the link can request a connection until it expires, so send it privately. The site removes the invitation from the address bar and may keep it in this tab during Google sign-in. The messaging app you choose may retain the link.</p>
      <p>Connect screen shares a screen with one approved viewer. Supabase Realtime carries encrypted setup messages and slower preview images. Live video uses an encrypted WebRTC connection. Both devices contact Google’s STUN service to find a network route and can learn each other’s IP address. Only connect with people you trust. The viewer can record what they see or hear. This mode makes no AI requests. Chrome on this phone uses a local connection.</p>
      <p><strong>Share device audio</strong> starts off each session. If the phone owner enables it and the viewer chooses Hear audio, supported media and game playback go directly to the viewer over WebRTC. This can include other apps in the same Android profile even when sharing one app. Android requires audio permission. Screen sharing never uses the microphone or sends live call audio. The app does not save audio or send it through the preview relay. Mute, stop sharing or lock the phone to end audio.</p>
      <p>Voice assistant uses microphone permission. Tap Ask to start a short voice conversation. Android speech services may process audio remotely. Each question sends the transcript, current screen image, language and short guidance context through our server to Groq. Android reads the answer aloud. The assistant can work while Chrome is in the background. Pause voice stops listening. Stop sharing ends capture.</p>
      <p>Pairing codes expire after two minutes. In Screen 3.7 and later, live viewing has no fixed time limit. Sharing ends when you stop it from the app or notification, lock the phone or lose the connection. The viewer can also choose Disconnect. Voice assistant sessions end after ten minutes. The app keeps no recording.</p>
      <p>The preview stays on your device. Each time you ask a question or choose Next step, the app sends one current frame or selected screenshot, your question, language, initial goal and previous answer through our server to Groq. Hide passwords, codes, notifications and other private details first. Screen sharing excludes device audio. Optional dictation uses your browser’s speech service.</p>
      <p>Auto guide is off by default. When you enable it and ask a question, the app checks for changes on your device and automatically sends a new frame with the same context to Groq when the view settles. This can happen while you work in another tab. It pauses after 5 minutes or 8 automatic checks. Switch it off to keep only the local preview.</p>
      <p>Stop sharing, clear the session or close Live to clear its preview and guidance. This stops future captures. It cannot recall an image already sent. The app saves usage totals but keeps Live images and guidance out of chat history and file storage. Groq’s data handling applies.</p>
      <h2>Web search</h2>
      <p>When you select Web search, we send only your current question to the site’s shared Groq model, even if you normally use another provider. Groq can share search queries with its search provider. Your files and previous messages are excluded from that request. Leave out sensitive information. Regular chat history and temporary chat rules still apply.</p>
      <h2>Temporary chats and usage</h2>
      <p>Temporary conversations stay in the current page session. The server still processes messages and uploads, and the AI provider receives requests. Usage records can include the model, provider, time and token counts. The app does not save temporary chat messages to your account history.</p>
      <h2>Your controls</h2>
      <p>Use the conversation menu to delete a saved chat and its attachments. Archiving only hides a conversation from Recent chats. Removing a chat does not erase usage totals or records held separately by a provider.</p>
      <p>Personal API keys are encrypted before storage and used on the server for requests. You can remove your saved key in Settings and revoke it with the provider. The voice feature uses the browser’s speech service, which may process audio remotely.</p>
      <p>Share app sends the public website address. Copy chat puts the visible conversation text on your clipboard. Check what you paste before sharing it with anyone.</p>
      <p>See <Link href="/help">Help & installation</Link> for instructions on managing chats and settings.</p>
    </Guide>
  );
}
