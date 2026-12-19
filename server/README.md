# MyMate AI server

The server is the only component allowed to access PostgreSQL or an AI provider API. All `/api` application routes except registration and login require a verified bearer token, and services derive ownership from that token.

## Environment

Copy `.env.example` to `.env` and replace every placeholder. `JWT_SECRET` must contain at least 32 characters. Production should use HTTPS, a TLS PostgreSQL connection, a non-superuser database role, and exact origins in `CLIENT_ORIGIN`.

Set `ASSISTANT_PROVIDER` to `openai` or `groq`. The selected provider's key is optional, server-only, and not interchangeable with another provider's key. OpenAI defaults to the quality-first `gpt-5.6-sol`. Groq reads the ordered, comma-separated `GROQ_MODELS` pool (maximum six) and automatically tries each model after recoverable rate-limit, timeout, model-access, or provider failures. When `GROQ_MODELS` is empty, the legacy `GROQ_MODEL` and `GROQ_FALLBACK_MODEL` pair remains supported. The recommended pool starts with the low-latency `openai/gpt-oss-20b`, then `openai/gpt-oss-120b`, with `qwen/qwen3.6-27b` as a JSON-validated general/vision fallback. GPT-OSS models retain strict structured output and browser search; every model proposal is validated before any confirmation can be displayed. If every model is briefly limited, the service respects `retry-after`, performs one bounded cooldown retry, and keeps a per-model cooldown to avoid immediately hammering the same limit. Identical live requests are coalesced and successful live answers are cached for 45 seconds. Time-sensitive politics, news, cricket, IPL, and sports questions use Groq browser search before answering, while data-changing activity requests remain on the validated proposal-and-confirmation path. Public-person requests resolve spelling through live search, then accept a photo only when the Wikipedia title closely matches and both image and page use allowlisted HTTPS hosts. When the selected key is absent or unavailable, common activity commands use a deterministic proposal parser and general questions receive an explicit provider-status explanation. The desktop never receives either key.

When Groq is selected, `GROQ_VISION_MODEL` processes bounded JPG/PNG/WebP data, `GROQ_TRANSCRIPTION_MODEL` transcribes supported audio or the first audio track of supported videos, and `GROQ_TTS_MODEL`/`GROQ_TTS_VOICE` generate bounded spoken replies. Vision uses Groq Chat Completions in non-reasoning mode so OCR returns direct final text, and falls back to the Responses image shape only for compatibility errors; rate limits are preserved without a wasteful second request. The authenticated message and transcription routes use a separate 36 MB JSON parser; every other JSON route retains the 100 KB limit. The validated attachment limit is four files and 25 MB total. Attachment binaries and extracted document content are used only for the current request and are not written to PostgreSQL.

Assistant conversations, messages, proposals, and outcomes are durable PostgreSQL records owned by the authenticated user. The model receives a bounded active-conversation window, bounded excerpts from the same user's previous conversations, and bounded user-owned daily activity context. Stored titles and messages are explicitly treated as untrusted data. A timetable may produce one `CREATE_REMINDERS` proposal containing up to 40 period reminders; the batch still requires a separate idempotent confirmation request.

`GET /api/assistant/status` exposes only safe provider metadata (mode, model, issue category, and a user-facing message). It never returns credentials or raw provider diagnostics. Quota, authentication, model-access, and transient rate-limit failures are distinguished so the desktop does not silently represent a local fallback as an AI answer.

## Custom MyMate female voice

The renderer never receives voice samples, consent recordings, the OpenAI key, or the custom voice ID. Keep both recordings outside source control. The same voice owner must record one of OpenAI's exact supported consent phrases and explicitly authorize the synthetic voice; the sample must match that speaker and be at most 30 seconds.

After custom-voice access is enabled for the OpenAI organization, create the voice from the server only:

```powershell
npm --workspace server run voice:create -- --consent "C:\private\consent.ogg" --sample "C:\private\sample.ogg" --language en --name "MyMate Tamil Female" --confirm-consent
```

Copy only the returned `OPENAI_CUSTOM_VOICE_ID` into `server/.env` and restart the server. MyMate then exposes the custom female voice in Settings and Spoken AI. If the ID is absent, the option remains disabled and speech never falls back to a different actor.

## Database

Generate the client and apply the committed migrations:

```powershell
npm --workspace server run prisma:generate
npm --workspace server run prisma:deploy
```

For local schema development only:

```powershell
npm run prisma:migrate -- --name describe_the_change
```

Never use `prisma db push` as the production deployment mechanism. Review and commit new SQL migrations.

## API groups

```text
POST /api/auth/register        POST /api/auth/login
GET  /api/auth/me              POST /api/auth/logout
/api/tasks                     /api/notes
/api/habits                    /api/reminders
GET  /api/dashboard            GET /api/progress?range=7d|30d
POST /api/assistant/message    GET/DELETE /api/assistant/conversations/:id
GET  /api/assistant/status     GET /api/assistant/conversations
POST /api/assistant/transcribe POST /api/assistant/speech
POST /api/assistant/actions/:id/confirm|cancel
GET  /health
```

Success responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "message": ..., "errors": [...] }` and include an `X-Request-Id` response header.

## Backup and restore baseline

Use the managed provider's encrypted automated backups and point-in-time recovery when available. Before risky migrations, also take a named logical backup:

```powershell
pg_dump --format=custom --no-owner --no-acl --dbname "$env:DATABASE_URL" --file mymate-pre-migration.dump
```

Restore into a new empty validation database, never over the only production copy:

```powershell
pg_restore --clean --if-exists --no-owner --no-acl --dbname "$env:RESTORE_DATABASE_URL" mymate-pre-migration.dump
npm --workspace server run prisma:deploy
```

Verify `/health`, user counts, representative CRUD, ownership isolation, and application login against the restored database. Record restore duration and test restoration regularly; an untested backup is not a completed recovery plan.

## Deploy

Run `prisma:deploy` as a release step, then `npm --workspace server start`. Keep the API and database on private/restricted networking where supported, require TLS, redact secrets from host logs, and roll application code back independently if a release fails. Destructive database migrations require an explicit data migration and rollback/forward-fix plan.
