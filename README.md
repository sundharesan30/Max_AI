# MyMate AI

MyMate AI is an offline-friendly Electron desktop assistant backed by an authenticated Express API and PostgreSQL schema. The repository is an npm-workspaces monorepo:

```text
desktop/  React, Vite, Electron, encrypted credential bridge, local cache
server/   Express, JWT/bcrypt authentication, Zod, Prisma/PostgreSQL, AI gateway
```

The desktop never connects to PostgreSQL directly. Server-owned tasks, notes, habits, and reminders pass through `/api`; `localStorage` is a per-user read-only cache for startup and temporary offline access.

## Current implementation status

Implemented in this repository:

- Registration, login, session restoration, and logout
- Electron `safeStorage` access-token persistence through narrow validated IPC
- Authenticated, user-scoped task, note, habit, and reminder REST APIs
- Server-side dashboard and progress calculations
- Prisma PostgreSQL schema and an initial migration
- Desktop API services, cache refresh, offline status, and read-only offline mode
- Reminder synchronization to validated Electron notification IPC
- Server-only OpenAI or Groq structured-action proposals with deterministic fallback
- Pending assistant actions with expiry, ownership checks, confirmation/cancellation, and idempotent confirmation
- Professional ChatGPT-style assistant workspace with new chat, search, daily history groups, previews, restore, and deletion
- Clickable assistant links that open public HTTPS destinations such as YouTube in the system browser through validated Electron IPC
- Safe GitHub-flavored Markdown answers with larger typography, structured headings/lists, syntax-highlighted code, line numbers, and one-click copy
- Assistant attachment workflow with drag/drop, previews, bounded text/code files, Groq photo analysis, and Groq audio/video transcription
- Push-to-talk voice assistant with audio-only Electron permissions, automatic silence detection, optional transcript review, spoken replies, and per-answer replay
- User-scoped assistant context from the active chat, bounded excerpts of previous chats, pending tasks, today's tasks/reminders, and habits
- Timetable image understanding with a reviewable batch of up to 40 period-wise reminders; nothing is created before confirmation
- Emotion-aware friendly replies that follow the user's language, including natural Latin-script Thanglish and safe, lighthearted roasting when the context is playful
- Compact animated always-on-top desktop pet with nine selectable characters, one-click hiding, Settings visibility control, cursor dragging, and click-to-open behavior
- Helmet, CORS allowlist, body limits, rate limits, request IDs, CSP, navigation restrictions, and uniform API envelopes

Environment-dependent release work is intentionally not represented as completed: a real PostgreSQL service still needs to be provisioned, the migration must be applied to it, production HTTPS hosting needs deployment credentials, and the installed Windows build needs clean-machine testing.

## Local setup

Requirements: Node.js, npm, and PostgreSQL.

```powershell
npm install
Copy-Item server/.env.example server/.env
Copy-Item desktop/.env.example desktop/.env
```

Edit `server/.env` with a real development `DATABASE_URL` and a random `JWT_SECRET` of at least 32 characters. For general AI answers, choose `ASSISTANT_PROVIDER=openai` or `ASSISTANT_PROVIDER=groq` and set only that provider's server-side API key. OpenAI defaults to `gpt-5.6-sol`; Groq uses the low-latency `openai/gpt-oss-20b` model first and falls through to `openai/gpt-oss-120b` on temporary failures, including rate limits. If both models are briefly limited, the server respects Groq's retry delay and performs one bounded automatic retry; identical live requests share in-flight work and can reuse a very recent answer. Time-sensitive news, politics, cricket, IPL, and other sports questions use Groq browser search and include source links when live search is available. Public-person lookups can add a title-checked, allowlisted Wikipedia photo; unavailable or ambiguous images are never substituted with another person's face. Keep the selected key empty to use the limited deterministic activity fallback. Provider keys never belong in `desktop/.env` or a `VITE_` variable.

Create/apply the database schema, then start both applications:

```powershell
npm run prisma:generate
npm run prisma:deploy
npm run dev
```

The defaults are:

- Desktop/Vite: `http://127.0.0.1:5180`
- API: `http://127.0.0.1:5000/api`
- Health check: `http://127.0.0.1:5000/health`

Set `MYMATE_API_ORIGIN` to the API origin when launching Electron if it differs from the default; the value is used by the desktop Content Security Policy. Set the same origin plus `/api` in `desktop/.env` as `VITE_API_BASE_URL`.

The compact desktop pet starts with Electron and remains visible when the main MyMate window is closed. Choose among bots, cat, fox, panda, owl, lion, dog, and elephant themes in Settings. Click the pet to recreate or focus the application, drag it to move, or use its × button to hide it. Settings can show it again. Its final position is kept across restarts and clamped to the current monitor's usable area.

The Assistant accepts up to four supported attachments totaling 25 MB. Text/code files are read locally and bounded before upload; JPG, PNG, and WebP photos use the configured Groq vision model with a compatible fallback request path; supported audio and MP4/MPEG/WebM videos use Groq speech-to-text. Large images are reduced to a vision-safe dimension before upload. Timetable requests preserve legible weekday/subject/time relationships and can produce one pending batch proposal containing up to 40 weekly reminders. Video processing currently analyzes the first audio track, not visual frames. Binary attachment contents are processed transiently and are not stored in PostgreSQL; conversation history retains the prompt, attachment names, and assistant result.

Push-to-talk requires `ASSISTANT_PROVIDER=groq` plus the server-only `GROQ_API_KEY`. `GROQ_TRANSCRIPTION_MODEL` converts a recording into text; `GROQ_TTS_MODEL` and `GROQ_TTS_VOICE` provide optional spoken answers. By default, MyMate detects a pause, submits the transcript, and speaks the answer. Settings can disable automatic submission to restore editable transcript review. The microphone is never always listening, and no voice-originated mutation runs until its proposal is separately confirmed.

## Verification

```powershell
npm test
npm run build
$env:DATABASE_URL='postgresql://user:password@localhost:5432/mymate_ai?schema=public'
npm --workspace server run prisma:validate
```

The automated server tests use isolated service doubles and do not substitute for applying the migration to a real PostgreSQL test database.

## Production outline

1. Provision separate managed PostgreSQL development/staging/production databases with TLS and a non-superuser application role.
2. Configure host secrets from `server/.env.example` and run `npm --workspace server run prisma:deploy` before starting the API.
3. Serve the API over HTTPS and set its exact desktop origin in `CLIENT_ORIGIN`.
4. Build the desktop with an HTTPS `VITE_API_BASE_URL`, set the matching `MYMATE_API_ORIGIN`, generate/sign a Windows installer, and test it on a clean Windows account.

An unsigned NSIS installer can be generated for testing with `npm run package:win`; output is written to `desktop/release/`. Add the final icon and code-signing configuration before public distribution.

This managed workspace successfully produced `desktop/release/win-unpacked`; its application-control policy blocked Electron Builder's temporary NSIS uninstaller helper, so no completed setup executable is claimed here.

Keep `mymate://app` in the production `CLIENT_ORIGIN` allowlist. The packaged renderer is served through that registered secure protocol rather than an opaque `file://` origin.

More operational detail is in [server/README.md](server/README.md) and the implementation record is in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).
