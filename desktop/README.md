# MyMate AI desktop

This workspace contains the React, Vite, and Electron client. PostgreSQL is the source of truth through the authenticated server API; the desktop keeps only the current user's cached data for immediate startup and read-only offline access.

## Run locally

From the repository root, copy `desktop/.env.example` to `desktop/.env`, set the API URL, and run `npm run dev`.

The root command starts Vite, Electron, and the Express server together. A configured PostgreSQL database and `server/.env` are required.

## Verify a production build

```powershell
npm --workspace desktop test
npm --workspace desktop run build
npm --workspace desktop run electron
```

The Vite build uses relative asset paths so the Electron production process can load `dist/index.html` without a development server.

Run `npm run package:win` from the repository root to create an unsigned NSIS test installer in `desktop/release/`. Public releases still require final icon metadata, signing, and clean-machine install/update/uninstall testing.

## Security and cache

- Tokens are encrypted through Electron `safeStorage` when operating-system encryption is available and are exposed only through narrow preload methods.
- Server-owned user data is cached per user. It is cleared on logout, and offline mutations are disabled.
- Electron runs the renderer with context isolation and sandboxing enabled and Node integration disabled.
- The preload exposes only credentials, app version, window controls, validated external-link opening, and validated notification operations.
- Assistant links open public HTTPS pages such as YouTube in the system browser. Local-network, loopback, embedded-credential, file, data, and script URLs are rejected by both renderer and main-process validation.
- Navigation/new windows are blocked and a restrictive Content Security Policy limits renderer connections to the configured API origin.
- Microphone access is push-to-talk, audio-only, and restricted to the trusted main MyMate origin. The desktop never performs background or wake-word listening.
- Voice requests stop after a short silence and auto-submit by default; Settings can require transcript review and choose among grouped male/female voices.
- The smaller floating desktop pet supports nine selectable themes, an × hide button, and a Settings control to show it again.
- Production assets load from the registered secure `mymate://app` protocol, which is the exact desktop origin allowed by the API.
- Database credentials, JWT secrets, and AI-provider keys must never be placed in `VITE_` variables.

See the repository [README](../README.md) for full setup and deployment notes.
