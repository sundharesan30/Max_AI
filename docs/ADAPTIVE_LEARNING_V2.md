# Adaptive Learning Engine v2 — Architectural & Implementation Guide

The **Adaptive Learning Engine v2** is a persistent learner model and deterministic calibration engine for **MyMate AI**. It acts as the bridge between academic performance data (study sessions, quiz accuracy, practice results, repeated errors, revisions) and the **AI Study Planner v2**, transforming MyMate AI from *"What should I study?"* to:

> *"What should I study next, how difficult should it be, and how should I study it?"*

---

## 1. System Architecture

```text
                     📚 SYLLABUS TOPICS
                             │
                             ▼
                 ┌───────────────────────┐
                 │     Learner Model     │
                 │ (TopicLearningProfile)│
                 └───────────┬───────────┘
                             ▲
       ┌─────────────────────┼─────────────────────┐
       │                     │                     │
       ▼                     ▼                     ▼
  Study Time          Practice Attempts       Assessment &
(Study Sessions)     (Quizzes / Exercises)     Self-Ratings
       │                     │                     │
       └─────────────────────┼─────────────────────┘
                             ▼
                 ┌───────────────────────┐
                 │    Adaptive Engine    │
                 └───────────┬───────────┘
                             │
       ┌─────────────────────┼─────────────────────┐
       ▼                     ▼                     ▼
    Mastery              Difficulty            Confidence
    (0–100)               (0–100)               (0–100)
       │                     │                     │
       ▼                     ▼                     ▼
    Momentum           Retention Risk        Learning State
(IMPROVING/STABLE)    (LOW/MEDIUM/HIGH)    (STRUGGLING...MASTERED)
       │                     │                     │
       └─────────────────────┼─────────────────────┘
                             ▼
                 ┌───────────────────────┐
                 │    AI Study Planner   │
                 └───────────┬───────────┘
                             ▼
                     Personalized Plan
                (Adaptive Priority & Difficulty)
```

---

## 2. Learner Model & Core Calculations

All metrics are bounded ($0 \le \text{score} \le 100$) and deterministic. The LLM is never allowed to directly manipulate learner statistics.

### 2.1 Mastery Score
Evidence-weighted formula:
$$\text{Mastery} = 0.45 \times \text{Accuracy} + 0.20 \times \text{Practice} + 0.15 \times \text{Consistency} + 0.10 \times \text{Retention} + 0.10 \times \text{StudyProgress}$$

* **Accuracy**: $\frac{\text{Correct}}{\text{Attempts}} \times 100$.
* **Practice**: Scaled by volume of questions completed.
* **Consistency**: Driven by consecutive successful practice streaks.
* **Retention Factor**: Decays with elapsed days since last study/practice; buffered by revision count.
* **Study Progress**: Time spent against benchmark (e.g., 120 minutes per syllabus unit).

> [!IMPORTANT]
> **Neutral Baseline for Unstudied Topics**: Unseen topics receive a mastery score of 0 and a state of `UNSEEN`. The system explicitly does not treat "unstudied" as "bad at the topic".

### 2.2 Confidence Score
Tracks student self-efficacy independently from mastery:
* Evaluates recent streaks, correct ratio, and explicit self-assessment ratings (1–5 scale).
* Detects divergence:
  * **High Mastery + Low Confidence**: Requires confidence-building exercises and reinforcement.
  * **Low Mastery + High Confidence**: Identifies overconfidence risk and recommends diagnostic self-testing.

### 2.3 User-Specific Difficulty Score
Inferred from personal struggle rather than global subject difficulty:
* Driven by error rate ($60\%$), unmet mastery relative to study time ($25\%$), and repeated revision requests ($15\%$).
* Bounded between 0 (Very Easy for user) and 100 (Very Challenging for user).

### 2.4 Learning States
1. `UNSEEN`: No study sessions, events, or attempts recorded.
2. `STRUGGLING`: Mastery $< 35$.
3. `LEARNING`: Mastery $35–59$.
4. `DEVELOPING`: Mastery $60–74$.
5. `STRONG`: Mastery $75–89$.
6. `MASTERED`: Mastery $\ge 90$.

### 2.5 Momentum & Retention Risk
* **Momentum**:
  * $\Delta \ge +5 \implies \text{IMPROVING}$
  * $\Delta \le -5 \implies \text{DECLINING}$
  * Otherwise $\implies \text{STABLE}$
* **Retention Risk**:
  * $\ge 14$ inactive days (revision buffered) $\implies \text{HIGH}$
  * $7–13$ inactive days $\implies \text{MEDIUM}$
  * $< 7$ inactive days $\implies \text{LOW}$

---

## 3. Study Planner Integration

Adaptive metrics flow directly into `rankCandidateTopics` in [`studyPriorityService.js`](file:///c:/Projects/myassisstance/server/src/services/studyPriorityService.js):
* **Struggling Boost**: Topics in `STRUGGLING` state receive $+15$ priority points.
* **Challenging Boost**: `LEARNING` topics with difficulty $\ge 65$ receive $+8$ priority points.
* **Retention Boost**: High retention risk topics receive $+12$ priority points and are slotted into `REVISION` session types.
* **Mastered Dampening**: Mastered topics with low retention risk receive $-15$ priority points to avoid overbooking mastered material.
* **Hard Constraints Respected**: Exam urgency (30%), non-overlapping time slots, and daily study budget caps remain strictly enforced.

---

## 4. Database Schema (PostgreSQL + Prisma)

### Enums
```prisma
enum LearningState {
  UNSEEN
  LEARNING
  STRUGGLING
  DEVELOPING
  STRONG
  MASTERED
}

enum LearningEventKind {
  STUDY_COMPLETED
  PRACTICE_ATTEMPT
  QUIZ_RESULT
  REVISION_COMPLETED
  SELF_ASSESSMENT
  TUTOR_SESSION
}
```

### Models
* **`TopicLearningProfile`**:
  * Persistent learner profile per topic and user (`userId`, `topicId`).
  * Unique constraint on `[userId, topicId]`. Indexes on `[userId]`, `[userId, masteryScore]`, and `[topicId]`.
  * Tracks `masteryScore`, `confidenceScore`, `difficultyScore`, `state`, `attempts`, `correctAttempts`, `totalStudyMinutes`, `revisionCount`, `streak`, `previousMastery`, `momentum`, `retentionRisk`.
* **`LearningEvent`**:
  * Immutable event log (`userId`, `topicId`, `profileId`, `eventKind`, `durationMinutes`, `totalItems`, `correctItems`, `score`, `notes`, `metadata`).

---

## 5. REST API Endpoints

All endpoints are mounted at `/api/adaptive-learning` and require verified JWT authentication:

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/adaptive-learning/profile` | Summary dashboard, mastery distribution, highlights, and recommendations |
| `GET` | `/api/adaptive-learning/topics` | Paginated topic profiles with state, subject, and search filters |
| `GET` | `/api/adaptive-learning/topics/:topicId` | Detailed profile for topic with learning event history |
| `GET` | `/api/adaptive-learning/recommendations` | Ranked recommendations enriched with AI pedagogical coaching |
| `POST` | `/api/adaptive-learning/events` | Record a study, practice, quiz, or revision event and recalibrate |
| `POST` | `/api/adaptive-learning/recalculate` | Re-aggregate metrics across all syllabus topics |

---

## 6. AI & Memory Engine v2 Integration

* **Untrusted Memory Isolation**:
  * Relevant student preferences (e.g., preferred languages, practical analogies, study hours) from **AI Memory Engine v2** are formatted inside `<user_memory>...</user_memory>` delimiters.
  * System prompt forbids user memories from modifying scores, constraints, or security policies.
* **100% Deterministic Fallback**:
  * If the AI provider is unavailable, times out, or returns malformed JSON, complete deterministic recommendations are returned without throwing errors or breaking the UI.

---

## 7. Desktop UI

* **Sidebar**: `['adaptive', '🧩', 'Adaptive']` positioned between Planner and Memory.
* **`AdaptiveLearningPage.jsx`**:
  * Summary cards (Average Mastery, Weak Topics, Strong Topics, Revision Needed).
  * Segmented mastery distribution progress meter.
  * "⚠️ Needs Attention" and "💪 Strong Areas" highlight sections.
  * Topic cards with state pills, accuracy, difficulty, retention risk, and momentum indicator.
  * **[Study Now]** action: Seamlessly opens Study Planner with topic prioritized.
  * **[+ Log Practice Result]** modal: Allows interactive logging of practice questions, quiz results, or self-ratings with live feedback toast.
