# MyMate Action Assistant Roadmap

## Objective

MyMate will help with daily computer and personal activities through text, voice, files, and scheduled routines. It must remain understandable and permission-based: every external or data-changing action is previewed before it runs.

## Mandatory action lifecycle

```text
Text or push-to-talk request
        ↓
Assistant extracts one allowlisted action
        ↓
Backend validates and stores an expiring proposal
        ↓
MyMate displays the exact target and important fields
        ↓
User confirms or cancels
        ↓
Desktop or connected service validates the action again
        ↓
Action runs and MyMate reports the outcome
```

Voice never bypasses this workflow. Push-to-talk changes only how the request is entered.

## Capability stages

### Stage 1 — Safe desktop actions

- Open Calculator
- Open Notepad
- Open File Explorer
- Open Windows Settings
- Open Visual Studio Code
- Open the default browser
- Search Google with a bounded query
- Open YouTube or search for a channel, creator, video, or topic
- Prepare a prefilled email draft in the default mail application
- Open a WhatsApp chat with a prefilled message draft

Only fixed application identifiers are accepted. MyMate never receives an executable path, command-line argument, terminal command, script, or arbitrary URI from the assistant model.

### Stage 2 — Opt-in “Hey MyMate” wake phrase

- Detect the wake phrase locally on the device
- Keep cloud transcription off until the wake phrase is detected
- Display a permanent microphone/listening indicator
- Provide an immediate mute control and keyboard fallback
- Stop listening automatically after the request
- Send the recognized request through the same proposal and confirmation flow

The existing Mic button already supports voice requests. Continuous wake-word mode must be optional and must never hide microphone activity.

### Stage 3 — Connected communication

- Connect Gmail or Outlook using OAuth
- Display the recipient, subject, body, and attachments before sending
- Require confirmation immediately before each send
- Store provider tokens in secure server-side storage
- Record delivery success or provider failure
- Support drafts, replies, and attachment review

MyMate will not store email passwords or place OAuth tokens in React, Electron preload globals, or client environment variables.

### Stage 4 — Calendar and meeting actions

- Connect Google Calendar or Outlook Calendar using OAuth
- Check availability
- Propose events and meetings
- Detect conflicts and time-zone mistakes
- Require confirmation before creating, editing, inviting, or cancelling

### Stage 5 — User-configured application shortcuts

- Let the user select installed applications in Settings
- Store a trusted local application identifier
- Display the exact application before launch
- Never let assistant text supply a filesystem path
- Allow shortcuts to be disabled or removed

### Stage 6 — Routines

- Morning briefing
- College or work schedule
- Focus session
- End-of-day summary
- Reminder and habit routines

Routines show their complete action list before they are enabled. Communication and destructive actions still require confirmation at execution time.

## Permission levels

- **Ask every time:** required for email, calendar changes, file changes, and external communication.
- **Allow for this session:** suitable only for low-risk actions such as opening an approved application.
- **Blocked:** arbitrary shell commands, password entry, security-setting changes, software installation, and actions outside the configured allowlist.

## Safety boundaries

- No always-listening microphone.
- No silent email or message sending.
- No arbitrary PowerShell, Command Prompt, scripts, or executable paths.
- No renderer access to Node.js or the operating system.
- No credentials or service tokens in the desktop client.
- No action inferred from an attachment without a visible proposal.
- Confirmation remains expiring, user-scoped, and idempotent.
