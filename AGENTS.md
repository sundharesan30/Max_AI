# MyMate AI contributor guide

- Treat PostgreSQL as the durable source of truth and `localStorage` only as a per-user, read-only offline cache. Renderer components must not write server-owned records directly to local storage.
- Keep the desktop and backend separated. The desktop must communicate with PostgreSQL only through the authenticated REST API.
- Keep Electron main/preload code separate from React renderer code. Do not weaken `contextIsolation`, `sandbox`, or `nodeIntegration` settings.
- Renderer code must use the narrow preload bridge and must not access Node.js APIs.
- Never put database credentials, JWT signing secrets, or OpenAI keys in `VITE_` variables, the renderer, preload globals, or the repository.
- Derive ownership from the verified JWT. Never accept a renderer-supplied `userId` for user-owned resources, and include the authenticated user ID in every resource lookup and mutation.
- Keep date normalization and time-zone rules centralized, and preserve the unique habit completion date constraint.
- Every assistant data mutation must be stored as a pending, expiring proposal and explicitly confirmed. Confirmation must remain idempotent.
- Use immutable state updates and add focused tests for validation, parsers, dates, statistics, or streak behavior when logic changes.
- Run `npm test` and `npm run build` before handing off a change.
