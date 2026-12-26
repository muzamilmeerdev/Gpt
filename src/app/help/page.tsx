import Link from "next/link";
import { github, publicMetadata } from "@/lib/site";
import { Guide } from "../guide";

export const metadata = publicMetadata("/help", "Help and installation | New GPT",
  "Learn how to install New GPT, sign in, upload notes, choose an AI provider and manage your conversations.");

export default function Help() {
  return (
    <Guide title="Help & installation">
      <p>New GPT is an independent AI chat app for studying, writing and programming. You need an internet connection to sign in and chat.</p>
      <h2>Getting started</h2>
      <details open>
        <summary>How do I install New GPT?</summary>
        <p>Choose <strong>Install</strong> at the bottom of this page. If your browser doesn’t offer an install prompt, open the site in Safari on iPhone and choose Share → Add to Home Screen. On Android, look in the Chrome menu for Add to Home screen.</p>
      </details>
      <details>
        <summary>How do I sign in or reset my password?</summary>
        <p>If Continue with Google is available, select it and choose your Google account. Use the same verified email as your existing New GPT account to access your saved chats.</p>
        <p>Use your existing email and password, including if you joined when the app was called OpenChat. To create an account, select Create an account and follow the confirmation email. If you forgot your password, select Forgot password? on the login screen. Check your spam folder if the email hasn’t arrived.</p>
      </details>
      <details>
        <summary>Do I need my own API key?</summary>
        <p>When the site provides shared access, you can sign in and start chatting. Select Groq in Settings and leave the optional key blank to use the shared GPT-OSS model. It reads text and documents. For images, choose a model that supports vision.</p>
      </details>
      <details>
        <summary>Why didn’t the AI reply?</summary>
        <p>Check your connection first. Select the model name to open Settings and check the provider and model. Shared access has a usage limit. If you use a personal key, check its permissions and available credit with your provider. Keep keys out of chat messages.</p>
      </details>
      <h2>Working with chats</h2>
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
