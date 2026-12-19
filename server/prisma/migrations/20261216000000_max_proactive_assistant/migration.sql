-- MAX 2.0 proactive assistant: durable, user-controlled background work.
CREATE TYPE "ProactiveJobType" AS ENUM ('REMINDER', 'DAILY_BRIEFING', 'PROJECT_CHECK', 'RESEARCH', 'FILE_OPERATION');
CREATE TYPE "ProactiveJobStatus" AS ENUM ('WAITING', 'RUNNING', 'NEEDS_APPROVAL', 'COMPLETED', 'FAILED', 'CANCELLED');

ALTER TABLE "UserPreference"
  ADD COLUMN "backgroundActivityEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "proactiveSuggestionsEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "quietHoursEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "quietHoursStart" VARCHAR(5) NOT NULL DEFAULT '22:00',
  ADD COLUMN "quietHoursEnd" VARCHAR(5) NOT NULL DEFAULT '07:00',
  ADD COLUMN "briefingEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "briefingTime" VARCHAR(5) NOT NULL DEFAULT '08:00',
  ADD COLUMN "briefingCalendar" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "briefingTasks" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "briefingReminders" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "briefingProjects" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "briefingWeather" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "briefingNews" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ProactiveJob" (
  "id" TEXT NOT NULL,
  "type" "ProactiveJobType" NOT NULL,
  "status" "ProactiveJobStatus" NOT NULL DEFAULT 'WAITING',
  "title" VARCHAR(150) NOT NULL,
  "detail" VARCHAR(1000),
  "payload" JSONB NOT NULL DEFAULT '{}',
  "scheduledAt" TIMESTAMP(3),
  "recurrence" VARCHAR(30),
  "dedupeKey" VARCHAR(180),
  "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "lastError" VARCHAR(1000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "ProactiveJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProactiveJob_userId_status_scheduledAt_idx" ON "ProactiveJob"("userId", "status", "scheduledAt");
CREATE UNIQUE INDEX "ProactiveJob_userId_dedupeKey_key" ON "ProactiveJob"("userId", "dedupeKey");
ALTER TABLE "ProactiveJob" ADD CONSTRAINT "ProactiveJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
