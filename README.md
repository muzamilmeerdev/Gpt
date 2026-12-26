# Zilmivo AI

Zilmivo AI is a self-hostable, ChatGPT-style application built on Next.js. It uses Supabase Auth, PostgreSQL, and private object storage for accounts, chat history, and files. API keys entered in Settings are encrypted on the server and are never sent back to the browser.

## Features

- Supabase email/password signup, login, logout, password reset and optional Google sign-in
- Persistent, user-owned conversations with search, rename, archive, and delete
- Temporary chats that are kept only in the current browser session
- Token-by-token streaming, stop generation, and regenerate
- OpenAI, Anthropic, Gemini, Groq, and OpenAI-compatible custom endpoints
- Per-user API key, model, temperature, and output-token settings
- PDF, DOCX, TXT, and image uploads; document text extraction and image-aware prompts
- Markdown, GFM tables, syntax-highlighted code, and copy buttons
- Browser speech recognition and spoken assistant responses
- Per-account token/request usage totals and light/dark themes
- Row-level security policies and private Supabase Storage bucket

## Requirements

- Node.js 22 or newer and npm
- A Supabase project
- A supported provider key or shared AI through Vercel AI Gateway or Netlify AI Gateway

## Windows installation (PowerShell)

```powershell
cd $HOME\Desktop
git clone https://github.com/muzamilmeerdev/Gpt.git
cd Gpt
npm install
Copy-Item .env.example .env.local
```

Create a Supabase project at [supabase.com](https://supabase.com). In **Project Settings → API**, copy the Project URL and `anon` / publishable key into `.env.local`:

```env
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
ENCRYPTION_KEY=YOUR_BASE64_32_BYTE_KEY
```

Generate the encryption key in PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Use the generated value for `ENCRYPTION_KEY`. Keep `.env.local` private and do not commit it. If this key is lost, saved provider API keys cannot be decrypted.

### Initialize the database

In the Supabase dashboard, open **SQL Editor** and run each file in `supabase/migrations` once in filename order. The initial migration creates the user-scoped tables, row-level security policies, and private `chat-files` storage bucket. The second migration checks chat ownership for messages and usage records.

In **Authentication → URL Configuration**, set your local Site URL to `http://localhost:3000` and add it to the Redirect URLs. Enable email/password sign-in and configure email delivery for signup confirmation and password resets. For local testing, you can disable email confirmation in **Authentication → Providers → Email**.

### Optional Google sign-in

1. Set `siteUrl` in `src/lib/site.ts` to your production origin. In Supabase **Authentication → URL Configuration**, use that origin as the production Site URL. Allow the exact app redirect `https://YOUR_DOMAIN/api/auth/google/callback`. Add `http://localhost:3000/api/auth/google/callback` for local development if needed.
2. In the [Google Auth Platform](https://console.cloud.google.com/auth/clients), set up your app and create a **Web application** client with your production origin. Use the callback from Supabase **Authentication → Providers → Google** as the authorized redirect URI, typically `https://YOUR_PROJECT.supabase.co/auth/v1/callback`. Request only basic sign-in scopes (openid, email and profile).
3. Store the Google client ID and secret in the Supabase Google provider settings. Keep nonce checks enabled and require an email. Enable the provider after configuring the redirects. Use Google's production audience for public access. See the [Supabase Google setup guide](https://supabase.com/docs/guides/auth/social-login/auth-google).
4. Open a private window and choose **Continue with Google**. Verify the account and check that the expected chats load. The button is hidden on preview domains and while the provider is unavailable. The app exchanges the authorization code on the server using PKCE, then checks the verified Google identity against the Supabase account email before setting session cookies.

### Start the app

```powershell
npm run dev
```

Open `http://localhost:3000`, create an account, then open **Settings** and configure your provider, model, and API key. Provider keys are encrypted using `ENCRYPTION_KEY` before they are stored in Supabase.

## Production deployment

### Vercel with shared AI

1. Import [muzamilmeerdev/Gpt](https://github.com/muzamilmeerdev/Gpt) as a Next.js project. Use `main`, the repository root and the default Next.js build settings.
2. In Vercel, set the production environment variables `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `ENCRYPTION_KEY`. Reuse the same encryption key for an existing database. Do not upload `.env.local`.
3. Deploy and ensure [Vercel AI Gateway](https://vercel.com/docs/ai-gateway/authentication-and-byok) is available to the project. Zilmivo AI uses the function's OIDC token for signed-in users on OpenAI `gpt-4o-mini` with no personal key. An optional server-side `AI_GATEWAY_API_KEY` takes precedence. Shared requests consume the team's gateway credits and have a 2,048 output token cap. Personal provider keys are sent directly to the selected provider.
4. Apply only pending Supabase migrations in filename order. Set **Authentication → URL Configuration → Site URL** to the production HTTPS origin. Allow both that origin and its `/reset-password` path in **Redirect URLs**. Keep localhost redirects for development as needed.
5. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for signup and password reset emails to people outside the Supabase team.

### Netlify with shared AI

1. Use the directory containing `package.json` as a Next.js project. Netlify can detect the framework and use `npm run build`. Deploy from the current source, excluding `.env.local`, `.next` and `node_modules`.
2. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `ENCRYPTION_KEY` privately in the host's environment. Reuse the same encryption key if connecting to an existing database with saved keys.
3. Leave `OPENAI_API_KEY`, `OPENAI_BASE_URL` and `OPENAI_MODEL` unset for the shared model. Enable [Netlify AI Gateway](https://docs.netlify.com/build/ai-gateway/overview/) and make a production deployment. Signed-in users can then leave their key blank for OpenAI `gpt-4o-mini`. The gateway shares the site's credits and caps output at 2,048 tokens per response in this app. A personal key uses the selected provider directly.
4. Apply any pending migrations in `supabase/migrations` in order. Do not rerun the initial migration if it was already applied.
5. In Supabase **Authentication → URL Configuration**, set the Site URL to the production HTTPS origin and allow that origin and its `/reset-password` path as redirect URLs. Keep localhost redirects if needed for development. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for signup and recovery emails outside the Supabase team.

### Other hosts

1. Deploy the GitHub repository to a Node.js host such as Vercel.
2. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and a strong `ENCRYPTION_KEY` in the host's environment settings.
3. Apply the SQL migration to the production Supabase project.
4. Add the production application URL to Supabase **Authentication → URL Configuration** and configure email delivery.
5. Use HTTPS in production. Configure AI-provider keys in each user account's Settings.

Temporary chats stay only in the current client session and are not written to the database. PDF/DOCX extracted text is saved with its chat message; uploads are private and governed by per-user storage policies. Usage token counts use provider usage data when available and a text-length estimate otherwise.

## Checks

```powershell
npm run lint
npm run build
```

Apply database migrations before deploying; the application does not create or modify the cloud schema automatically.

## Additional security and regression checks

- Apply every SQL migration in chronological order, including `20261225000001_chat_ownership.sql`, to enable parent-chat ownership checks.
- Custom endpoints in production require an administrator-approved hostname in `CUSTOM_API_ALLOWED_HOSTS` (comma-separated); redirects are blocked on the OpenAI-compatible request path. Leave it unset to disable custom endpoints in production.
- Temporary chat content is not persisted, although account-level usage totals may still be recorded.
- Run `npm test` with Node.js 24 (or a compatible Node.js version with native TypeScript support) for attachment validation regression tests.
