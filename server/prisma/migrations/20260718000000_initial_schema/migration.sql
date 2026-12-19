CREATE SCHEMA IF NOT EXISTS "public";
CREATE TYPE "Priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "HabitFrequency" AS ENUM ('DAILY', 'SELECTED_DAYS');
CREATE TYPE "ReminderRepeat" AS ENUM ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY');
CREATE TYPE "ActivityType" AS ENUM ('TASK_CREATED', 'TASK_COMPLETED', 'NOTE_CREATED', 'HABIT_COMPLETED', 'REMINDER_CREATED');
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');
CREATE TYPE "ActionStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'FAILED');

CREATE TABLE "User" (
  "id" TEXT NOT NULL, "name" VARCHAR(80) NOT NULL, "email" VARCHAR(254) NOT NULL,
  "passwordHash" TEXT NOT NULL, "timeZone" VARCHAR(80) NOT NULL DEFAULT 'UTC',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Task" (
  "id" TEXT NOT NULL, "title" VARCHAR(150) NOT NULL, "description" VARCHAR(2000), "category" VARCHAR(50),
  "priority" "Priority" NOT NULL DEFAULT 'MEDIUM', "dueDate" TIMESTAMP(3), "completed" BOOLEAN NOT NULL DEFAULT false,
  "completedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  "userId" TEXT NOT NULL, CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Note" (
  "id" TEXT NOT NULL, "title" VARCHAR(150) NOT NULL, "content" VARCHAR(10000) NOT NULL, "category" VARCHAR(50),
  "pinned" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, "userId" TEXT NOT NULL, CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Habit" (
  "id" TEXT NOT NULL, "name" VARCHAR(150) NOT NULL, "frequency" "HabitFrequency" NOT NULL DEFAULT 'DAILY',
  "selectedDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[], "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, "userId" TEXT NOT NULL, CONSTRAINT "Habit_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "HabitCompletion" (
  "id" TEXT NOT NULL, "date" DATE NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "habitId" TEXT NOT NULL, CONSTRAINT "HabitCompletion_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Reminder" (
  "id" TEXT NOT NULL, "title" VARCHAR(150) NOT NULL, "description" VARCHAR(1000), "scheduledAt" TIMESTAMP(3) NOT NULL,
  "repeat" "ReminderRepeat" NOT NULL DEFAULT 'NONE', "enabled" BOOLEAN NOT NULL DEFAULT true,
  "notificationId" VARCHAR(120), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, "userId" TEXT NOT NULL, CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Activity" (
  "id" TEXT NOT NULL, "type" "ActivityType" NOT NULL, "entityId" TEXT, "title" VARCHAR(150) NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "userId" TEXT NOT NULL,
  CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AssistantConversation" (
  "id" TEXT NOT NULL, "title" VARCHAR(150), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, "userId" TEXT NOT NULL, CONSTRAINT "AssistantConversation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AssistantMessage" (
  "id" TEXT NOT NULL, "role" "MessageRole" NOT NULL, "content" VARCHAR(12000) NOT NULL, "proposedAction" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "conversationId" TEXT NOT NULL,
  CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AssistantAction" (
  "id" TEXT NOT NULL, "type" VARCHAR(50) NOT NULL, "payload" JSONB NOT NULL,
  "status" "ActionStatus" NOT NULL DEFAULT 'PENDING', "expiresAt" TIMESTAMP(3) NOT NULL, "executedAt" TIMESTAMP(3),
  "result" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  "userId" TEXT NOT NULL, "conversationId" TEXT NOT NULL, CONSTRAINT "AssistantAction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "Task_userId_idx" ON "Task"("userId");
CREATE INDEX "Task_userId_completed_idx" ON "Task"("userId", "completed");
CREATE INDEX "Task_userId_dueDate_idx" ON "Task"("userId", "dueDate");
CREATE INDEX "Note_userId_idx" ON "Note"("userId");
CREATE INDEX "Note_userId_pinned_idx" ON "Note"("userId", "pinned");
CREATE INDEX "Habit_userId_idx" ON "Habit"("userId");
CREATE INDEX "HabitCompletion_habitId_idx" ON "HabitCompletion"("habitId");
CREATE UNIQUE INDEX "HabitCompletion_habitId_date_key" ON "HabitCompletion"("habitId", "date");
CREATE INDEX "Reminder_userId_idx" ON "Reminder"("userId");
CREATE INDEX "Reminder_userId_scheduledAt_idx" ON "Reminder"("userId", "scheduledAt");
CREATE INDEX "Activity_userId_occurredAt_idx" ON "Activity"("userId", "occurredAt");
CREATE INDEX "AssistantConversation_userId_idx" ON "AssistantConversation"("userId");
CREATE INDEX "AssistantMessage_conversationId_idx" ON "AssistantMessage"("conversationId");
CREATE INDEX "AssistantAction_userId_status_idx" ON "AssistantAction"("userId", "status");
CREATE INDEX "AssistantAction_conversationId_idx" ON "AssistantAction"("conversationId");

ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Note" ADD CONSTRAINT "Note_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HabitCompletion" ADD CONSTRAINT "HabitCompletion_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantConversation" ADD CONSTRAINT "AssistantConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantMessage" ADD CONSTRAINT "AssistantMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantAction" ADD CONSTRAINT "AssistantAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantAction" ADD CONSTRAINT "AssistantAction_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
