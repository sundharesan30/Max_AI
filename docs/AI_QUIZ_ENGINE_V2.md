# AI Quiz & Exam Generator v2 — Architecture & Implementation Guide

The **AI Quiz & Exam Generator v2** is a closed-loop academic assessment and practice engine for **MyMate AI**. It connects student syllabus topics, uploaded documents/RAG context, and **Adaptive Learning Profiles** directly to server-evaluated examinations, feeding empirical performance data back into the learner model.

---

## 1. Closed-Loop Learning Architecture

```text
                     📚 SYLLABUS / NOTES / RAG
                                │
                                ▼
                    ┌───────────────────────┐
                    │ Adaptive Profile v2   │
                    │(TopicLearningProfile) │
                    └───────────┬───────────┘
                                │
                                ▼
                    ┌───────────────────────┐
                    │   AI Quiz Generator   │
                    │(Adaptive Distribution)│
                    └───────────┬───────────┘
                                │
                                ▼
                    ┌───────────────────────┐
                    │    Student Answers    │
                    │   (Active Security)   │
                    └───────────┬───────────┘
                                │
                                ▼
                    ┌───────────────────────┐
                    │ Server Evaluation     │
                    │  (Score & Mistakes)   │
                    └───────────┬───────────┘
                                │
                                ▼
                    ┌───────────────────────┐
                    │  LearningEvent Log    │
                    │   ('QUIZ_RESULT')     │
                    └───────────┬───────────┘
                                │
                                ▼
                    ┌───────────────────────┐
                    │ Recalculated Profiles │
                    │ (Mastery, Confidence) │
                    └───────────┬───────────┘
                                │
                                ▼
                    ┌───────────────────────┐
                    │   AI Study Planner    │
                    │  (Targeted Revision)  │
                    └───────────────────────┘
```

---

## 2. Quiz Modes

1. **`TOPIC_PRACTICE`**:
   - Focuses on one or more selected syllabus topics.
   - Tailors difficulty dynamically to learner state (`STRUGGLING` $\to$ Easy/Medium, `MASTERED` $\to$ Hard).
   - Optional immediate feedback and solution explanation after each question.
2. **`SUBJECT_QUIZ`**:
   - Generates questions distributed across topics within a subject.
3. **`EXAM_PREP`**:
   - Anchored to a target `Exam`.
   - Exam urgency countdown boosts representation of upcoming exam topics, especially weak or high-retention-risk units.
4. **`MOCK_EXAM`**:
   - Simulates a formal test session.
   - Fixed question count and duration.
   - Server-authoritative countdown timer.
   - Blind attempt (no answers or feedback revealed during test).
   - Full topic-wise and difficulty-wise breakdown upon final submission.

---

## 3. Active Quiz Security & Anti-Cheat

* **Payload Sanitization**: While a quiz is `READY` or `IN_PROGRESS`, the server strips `correctOption`, `explanation`, and scoring keys from question payloads sent to the renderer.
* **Server-Authoritative Evaluation**: The client cannot submit `isCorrect`, `score`, or `masteryScore`. Correctness is strictly determined by:
  $$\text{isCorrect} = (\text{selectedOption.trim().toLowerCase()} == \text{correctOption.trim().toLowerCase()})$$
* **Server-Authoritative Timer**: For timed mock exams, expiration is computed on the server:
  $$\text{elapsedMinutes} = \frac{\text{Date.now()} - \text{startedAt}}{60 \times 1000}$$
  If elapsed time exceeds `durationMinutes`, the quiz is automatically submitted by the server.

---

## 4. Adaptive Question Distribution

The server deterministically calculates topic slot counts before generation:
* **`STRUGGLING` topics**: allocated higher question count ($+20$ weight) with `EASY` baseline difficulty.
* **`LEARNING` topics**: $+12$ weight with `EASY` / `MEDIUM` difficulty.
* **`DEVELOPING` topics**: $+8$ weight with `MEDIUM` / `HARD` difficulty.
* **`STRONG` / `MASTERED` topics**: $-4$ weight, `HARD` challenge difficulty.
* **`HIGH` Retention Risk**: $+15$ weight to reinforce decayed knowledge.
* **Exam Urgency**: $+15$ weight if exam is within 3 days; $+8$ weight if within 7 days.

---

## 5. Database Schema (PostgreSQL + Prisma)

### Enums
* `QuizMode`: `TOPIC_PRACTICE`, `SUBJECT_QUIZ`, `EXAM_PREP`, `MOCK_EXAM`
* `QuizStatus`: `DRAFT`, `READY`, `IN_PROGRESS`, `COMPLETED`, `ABANDONED`
* `QuestionType`: `MCQ`

### Models
* **`Quiz`**: Represents the quiz entity (`id`, `userId`, `title`, `description`, `mode`, `status`, `subjectId`, `targetExamId`, `questionCount`, `durationMinutes`, `startedAt`, `submittedAt`, `score`, `correctCount`, `incorrectCount`, `unansweredCount`, `durationSeconds`, `metadata`, `createdAt`, `updatedAt`).
* **`QuizQuestion`**: Individual question item (`id`, `quizId`, `topicId`, `questionText`, `questionType`, `difficulty`, `options`, `correctOption`, `explanation`, `sourceMetadata`, `questionOrder`, `createdAt`).
* **`QuizAnswer`**: Student response record (`id`, `quizId`, `questionId`, `userId`, `selectedOption`, `isCorrect`, `answeredAt`).

---

## 6. REST API Endpoints

All endpoints are mounted at `/api/quizzes` and require verified JWT authentication:

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/quizzes/generate` | Generates quiz questions using syllabus grounding & adaptive weighting |
| `GET` | `/api/quizzes` | Paginated quiz history with mode/status filters |
| `GET` | `/api/quizzes/:id` | Retrieves quiz (sanitizes answer keys if quiz is active) |
| `POST` | `/api/quizzes/:id/start` | Starts quiz and initiates server timer |
| `POST` | `/api/quizzes/:id/answers` | Saves student response; returns immediate explanation in practice mode |
| `POST` | `/api/quizzes/:id/submit` | Evaluates submission, logs `LearningEvent`s, and recalibrates mastery |
| `GET` | `/api/quizzes/:id/results` | Retrieves full post-exam review with explanations |
| `POST` | `/api/quizzes/:id/regenerate` | Generates mistake-recovery quiz focusing on missed questions |
| `DELETE` | `/api/quizzes/:id` | Deletes quiz and associated answers |

---

## 7. Desktop UI

* **Sidebar**: `['quiz', '📝', 'Quiz']` registered between Adaptive Learning and Memory.
* **`QuizPage.jsx`**:
  * **Dashboard View**: Summary stats (Quizzes Completed, Average Score, Best Score), "+ New Quiz" wizard, filterable history list, and mistake retest triggers.
  * **Taking Quiz View**: Question progress meter, countdown timer, question card with 4 selectable radio options, instant feedback card for practice mode, and submit confirmation dialog.
  * **Results & Review View**: Score hero circle, topic performance breakdown progress bars, and full review accordion showing student selections vs correct answers with detailed explanations.
  * **Action Buttons**: "🎯 Study Weak Topics in Planner", "🔄 Retest Mistakes Only", "🧩 View in Adaptive Learning".
