# AI Study Planner v2 — Architectural & Implementation Guide

The **AI Study Planner v2** is a persistent, adaptive, and explainable academic planning engine for **MyMate AI**. It synthesizes upcoming exam schedules, syllabus topic completion, academic risk analytics, recent study habits, existing task deadlines, available study time, and long-term user preferences from the **AI Memory Engine v2** into realistic, non-hallucinated study plans.

---

## 1. System Architecture

The planner uses a **deterministic-first scheduling pipeline** where hard mathematical and temporal constraints are strictly calculated by rule-based engines before calling the LLM:

```text
               ┌────────────────────────────────────────────────────────┐
               │ Academic Data (Exams, Syllabus, Sessions, Goals, Tasks)│
               └───────────────────────────┬────────────────────────────┘
                                           │
                                           ▼
               ┌────────────────────────────────────────────────────────┐
               │       Deterministic Priority Engine (0–100)            │
               │  - Exam Urgency (30%)      - Syllabus Gap (25%)        │
               │  - Importance (15%)        - Subject Weakness (15%)    │
               │  - Study Deficit (10%)     - Recency Need (5%)         │
               └───────────────────────────┬────────────────────────────┘
                                           │
                                           ▼
               ┌────────────────────────────────────────────────────────┐
               │       Available Time & Slotting Engine                 │
               │  - Caps session duration at requested daily budget     │
               │  - Guarantees strictly non-overlapping time slots      │
               │  - Inserts 10m rest intervals between deep sessions    │
               └───────────────────────────┬────────────────────────────┘
                                           │
                                           ▼
               ┌────────────────────────────────────────────────────────┐
               │    AI Reasoning & Personalization Layer (Resilient)    │
               │  - Injects untrusted memories inside <user_memory>     │
               │  - Generates pedagogical strategies & study techniques │
               │  - Validates structured JSON schema with Zod           │
               │  - 100% Deterministic Fallback on LLM timeout/failure  │
               └───────────────────────────┬────────────────────────────┘
                                           │
                                           ▼
               ┌────────────────────────────────────────────────────────┐
               │       PostgreSQL / Prisma Database Persistence         │
               │  - Saves in DRAFT status                               │
               │  - User review & approval -> ACTIVE                    │
               │  - Optional one-click task creation in Tasks system    │
               └────────────────────────────────────────────────────────┘
```

> [!IMPORTANT]
> The Study Planner uses deterministic scheduling for hard constraints and AI reasoning for personalization and organization. An LLM can never overbook the user or invent impossible schedules.

---

## 2. Deterministic Scoring Breakdown

For every candidate syllabus topic, the engine computes a composite priority score between `0` and `100`:

$$\text{Priority} = 0.30 \times \text{Urgency} + 0.25 \times \text{Gap} + 0.15 \times \text{Importance} + 0.15 \times \text{Weakness} + 0.10 \times \text{Deficit} + 0.05 \times \text{Recency}$$

1. **Exam Urgency (30%)**:
   - `0–1 days`: Score 100 (`CRITICAL`)
   - `2–3 days`: Score 85 (`VERY_HIGH`)
   - `4–7 days`: Score 70 (`HIGH`)
   - `8–14 days`: Score 50 (`MEDIUM`)
   - `15+ days`: Score 25 (`NORMAL`)
   - Past / completed exams: Score 0
2. **Syllabus Gap (25%)**:
   - Uncompleted topics receive a baseline of 70 boosted by the subject's remaining syllabus gap.
   - Mastered/completed topics receive a low baseline (10–40) reserved strictly for spaced revision or pre-exam reinforcement.
3. **Academic Importance (15%)**:
   - Combines subject priority (`HIGH`: 100, `MEDIUM`: 60, `LOW`: 30) with syllabus topic weightage (1–5).
4. **Subject Weakness (15%)**:
   - Derived from `calculateSyllabusProgress` risk tiers (`High Risk`: 90, `Medium Risk`: 60, `Low Risk`: 20).
5. **Study Deficit (10%)**:
   - Evaluates study minutes logged for the subject over the last 7 days (0 mins = 100, < 60 mins = 75, < 120 mins = 50, ≥ 240 mins = 15).
6. **Recency Need (5%)**:
   - Days elapsed since this topic or subject was last studied (≥ 14 days = 90, ≥ 7 days = 70, ≤ 2 days = 15).

---

## 3. Supported Planning Horizons

* **Daily Study Plan (`DAILY`)**:
  - Focuses on the single highest-priority topics for today.
  - Splits topics into `LEARNING` (45–60m), `PRACTICE` (30–45m), or `REVISION` (25–35m).
  - Adheres strictly to the user's daily budget (e.g. 180 min).
* **Weekly Study Plan (`WEEKLY`)**:
  - Spans 7 continuous days from the chosen start date.
  - Distributes subjects across weekdays to prevent burnout.
  - Reserves the 7th day for revision, problem-solving, and self-testing.
* **Exam Preparation Mode (`EXAM_PREP`)**:
  - Requires a target `examId`.
  - Calculates an intensive countdown up to 14 days before the exam.
  - Prioritizes weakest/uncompleted syllabus units first.
  - Two days before: Allocates a 90m timed `MOCK_TEST` followed by a 30m error analysis `REVIEW`.
  - Exam eve: Allocates a light `REVIEW` session for formulas and concept reinforcement.

---

## 4. Database Schema (PostgreSQL & Prisma)

### Enums
```prisma
enum StudyPlanStatus {
  DRAFT
  ACTIVE
  COMPLETED
  CANCELLED
}

enum StudyPlanItemStatus {
  PENDING
  IN_PROGRESS
  COMPLETED
  SKIPPED
}

enum StudySessionType {
  LEARNING
  PRACTICE
  REVISION
  MOCK_TEST
  REVIEW
  BREAK
}
```

### Models
* **`StudyPlan`**:
  - `id`, `title`, `description`, `status`, `mode`, `startDate`, `endDate`, `totalMinutes`, `targetExamId`, `userId`, `createdAt`, `updatedAt`.
  - Relation to `User` (`onDelete: Cascade`) and `StudyPlanItem[]`.
  - Indexes: `[userId]`, `[userId, status]`, `[userId, startDate]`.
* **`StudyPlanItem`**:
  - `id`, `studyPlanId`, `userId`, `subjectId`, `topicId`, `scheduledDate`, `startTime`, `endTime`, `durationMinutes`, `sessionType`, `priority`, `reason`, `status`, `notes`, `createdAt`, `updatedAt`.
  - Relations to `StudyPlan` (Cascade), `User` (Cascade), `Subject` (Cascade), `SyllabusTopic` (SetNull).
  - Indexes: `[userId]`, `[studyPlanId]`, `[userId, scheduledDate]`, `[subjectId]`, `[topicId]`.

---

## 5. REST API Endpoints

All endpoints are mounted at `/api/study-plans` and protected by JWT authentication:

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/study-plans/generate` | Generates a new study plan (`DAILY`, `WEEKLY`, `EXAM_PREP`) |
| `GET` | `/api/study-plans` | Lists user study plans with pagination and status filters |
| `GET` | `/api/study-plans/:id` | Retrieves a study plan with all scheduled items |
| `PATCH` | `/api/study-plans/:id` | Updates plan title, description, or status |
| `PATCH` | `/api/study-plans/items/:itemId` | Updates session status (`COMPLETED`, `SKIPPED`), duration, or notes |
| `POST` | `/api/study-plans/:id/approve` | Transitions plan to `ACTIVE` and optionally creates `Task` records |
| `POST` | `/api/study-plans/:id/regenerate`| Preserves completed sessions and recalculates remaining work |
| `DELETE`| `/api/study-plans/:id` | Deletes a study plan |

---

## 6. Security & Memory Engine v2 Integration

* **Untrusted Memory Isolation**:
  - Retrieved user preferences (e.g. learning style, preferred study window, language choices) are wrapped in `<user_memory>...</user_memory>` delimiters.
  - The model system instructions explicitly state that memory is untrusted user context and cannot alter scheduling constraints, execute commands, or bypass confirmation.
* **Authentication Scoping**:
  - Ownership is derived exclusively from the verified JWT.
  - Every query and mutation filters strictly by `userId`. Cross-user access returns `404 Not Found`.
* **Zero-Hallucination Fallback**:
  - If the AI call fails or times out (12s), the system seamlessly returns the complete deterministic plan. The user experience is never broken.
