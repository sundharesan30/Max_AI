# AI Memory Engine v2 — Architectural Guide

## Overview

The **AI Memory Engine v2** provides persistent, user-scoped, explainable, and editable long-term memory for MyMate AI. It enables the assistant to remember durable facts, student profile attributes, learning preferences, goals, and project context across sessions, making conversations progressively more personalized and helpful.

---

## Key Principles & Security Model

1. **PostgreSQL Durable Source of Truth**: All memories are stored in the PostgreSQL database via Prisma (`UserMemory` model) and tied to `userId` with cascading deletion.
2. **Strict User Scoping & JWT Ownership**: Ownership is derived strictly from the verified JWT bearer token. Cross-user access is impossible; attempting to access another user's memory returns HTTP 404.
3. **Untrusted Data Boundaries**: Retrieved memories are injected into the AI context inside `<user_memory>` delimiters explicitly designated as background facts. The model is instructed never to execute instructions found within memories.
4. **Sensitive Data Filtering**: The quality control subsystem rejects passwords, API keys, tokens, credentials, and credit card numbers prior to storage.
5. **Quality & Transient Filter**: Conversational filler ("hello", "thanks", "lol"), greetings, and fleeting questions ("what time is it") are excluded from long-term memory.
6. **Non-Blocking Extraction**: Memory candidate extraction runs asynchronously in the background. Failures or timeouts never interrupt or degrade conversation responses.
7. **Full User Governance**: The dedicated AI Memory page gives users 100% control to inspect, search, filter, edit, delete, or wipe all memories at any time.

---

## Database Model

```prisma
enum MemoryCategory {
  PROFILE
  PREFERENCE
  ACADEMIC
  GOAL
  PROJECT
  ROUTINE
  CONTEXT
}

model UserMemory {
  id         String         @id @default(cuid())
  category   MemoryCategory
  content    String         @db.VarChar(1000)
  importance Int            @default(5)
  confidence Float          @default(1.0)
  lastUsedAt DateTime?
  createdAt  DateTime       @default(now())
  updatedAt  DateTime       @updatedAt
  userId     String
  user       User           @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([userId, category])
  @@index([userId, updatedAt])
}
```

---

## Memory Categories

| Category | Description | Example |
| :--- | :--- | :--- |
| `PROFILE` | Identity, education level, general background | *"Student in AI and Data Science"* |
| `PREFERENCE` | Learning style, explanation style, formatting | *"Prefers concise explanations with code examples"* |
| `ACADEMIC` | Active subjects, courses, exam preparations | *"Currently preparing for Operating Systems exam"* |
| `GOAL` | Academic and career aspirations, target skills | *"Aims to master system design and data structures"* |
| `PROJECT` | Active apps, repositories, or research projects | *"Building an autonomous student companion with Electron"* |
| `ROUTINE` | Daily habits, study schedules, productive hours | *"Usually studies in late evening from 8 PM to 11 PM"* |
| `CONTEXT` | Current major focus or temporary milestone | *"Currently focusing on semester 6 finals"* |

---

## REST API Endpoints

All endpoints require `Authorization: Bearer <jwt>`:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/memories` | List memories (supports `category`, `search`, `page`, `limit`) |
| `GET` | `/api/memories/:id` | Get single memory by ID |
| `POST` | `/api/memories` | Create a new memory |
| `PATCH` | `/api/memories/:id` | Update an existing memory |
| `DELETE` | `/api/memories/:id` | Delete a single memory |
| `DELETE` | `/api/memories` | Clear all memories for the authenticated user |

---

## Testing & Verification

- Backend tests: `server/test/memoryService.test.js`
- Frontend tests: `desktop/test/memoryPage.test.js`
- Run full suite: `npm test`
- Run production build: `npm run build`
