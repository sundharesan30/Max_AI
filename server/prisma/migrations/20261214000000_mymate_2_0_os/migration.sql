-- CreateEnum
CREATE TYPE "ConnectorProvider" AS ENUM ('GOOGLE', 'MICROSOFT');

-- CreateEnum
CREATE TYPE "ConnectorStatus" AS ENUM ('CONNECTED', 'DISCONNECTED', 'ERROR');

-- CreateEnum
CREATE TYPE "RiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "AuditStatus" AS ENUM ('PROPOSED', 'APPROVED', 'EXECUTED', 'FAILED', 'CANCELLED', 'DENIED');

-- AlterEnum
ALTER TYPE "MemoryCategory" ADD VALUE IF NOT EXISTS 'PERSONAL';
ALTER TYPE "MemoryCategory" ADD VALUE IF NOT EXISTS 'WORK';
ALTER TYPE "MemoryCategory" ADD VALUE IF NOT EXISTS 'INTEREST';
ALTER TYPE "MemoryCategory" ADD VALUE IF NOT EXISTS 'FINANCE';
ALTER TYPE "MemoryCategory" ADD VALUE IF NOT EXISTS 'HEALTH';
ALTER TYPE "MemoryCategory" ADD VALUE IF NOT EXISTS 'TOOL';

-- AlterTable
ALTER TABLE "AssistantConversation" ADD COLUMN     "projectId" TEXT;

-- AlterTable
ALTER TABLE "AssistantDocument" ADD COLUMN     "projectId" TEXT;

-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "projectId" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "projectId" TEXT;

-- AlterTable
ALTER TABLE "UserMemory" ADD COLUMN     "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "projectId" TEXT,
ADD COLUMN     "source" VARCHAR(80);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" VARCHAR(2000),
    "context" VARCHAR(6000),
    "folderPath" VARCHAR(500),
    "color" VARCHAR(40),
    "status" "CourseStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "defaultProvider" VARCHAR(30) NOT NULL DEFAULT 'auto',
    "defaultModel" VARCHAR(100),
    "memoryEnabled" BOOLEAN NOT NULL DEFAULT true,
    "autoApproveLowRisk" BOOLEAN NOT NULL DEFAULT false,
    "trustedFolders" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowedApps" TEXT[] DEFAULT ARRAY['browser', 'calculator', 'file_explorer', 'notepad', 'settings', 'vscode']::TEXT[],
    "defaultMailProvider" VARCHAR(20) NOT NULL DEFAULT 'gmail',
    "defaultMailAccount" VARCHAR(254),
    "voiceRepliesEnabled" BOOLEAN NOT NULL DEFAULT true,
    "assistantVoice" VARCHAR(40) NOT NULL DEFAULT 'hannah',
    "theme" VARCHAR(20) NOT NULL DEFAULT 'light',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectedAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "ConnectorProvider" NOT NULL,
    "email" VARCHAR(254),
    "displayName" VARCHAR(150),
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "encryptedTokens" TEXT NOT NULL,
    "status" "ConnectorStatus" NOT NULL DEFAULT 'CONNECTED',
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectedAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesktopActionAudit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actionType" VARCHAR(80) NOT NULL,
    "riskLevel" "RiskLevel" NOT NULL DEFAULT 'LOW',
    "target" VARCHAR(500),
    "payload" JSONB NOT NULL,
    "status" "AuditStatus" NOT NULL DEFAULT 'EXECUTED',
    "resultSummary" VARCHAR(1000),
    "error" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesktopActionAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Project_userId_idx" ON "Project"("userId");

-- CreateIndex
CREATE INDEX "Project_userId_status_idx" ON "Project"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");

-- CreateIndex
CREATE INDEX "ConnectedAccount_userId_idx" ON "ConnectedAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectedAccount_userId_provider_key" ON "ConnectedAccount"("userId", "provider");

-- CreateIndex
CREATE INDEX "DesktopActionAudit_userId_createdAt_idx" ON "DesktopActionAudit"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantConversation_projectId_idx" ON "AssistantConversation"("projectId");

-- CreateIndex
CREATE INDEX "AssistantDocument_projectId_idx" ON "AssistantDocument"("projectId");

-- CreateIndex
CREATE INDEX "Note_projectId_idx" ON "Note"("projectId");

-- CreateIndex
CREATE INDEX "Task_projectId_idx" ON "Task"("projectId");

-- CreateIndex
CREATE INDEX "UserMemory_projectId_idx" ON "UserMemory"("projectId");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectedAccount" ADD CONSTRAINT "ConnectedAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesktopActionAudit" ADD CONSTRAINT "DesktopActionAudit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantConversation" ADD CONSTRAINT "AssistantConversation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantDocument" ADD CONSTRAINT "AssistantDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserMemory" ADD CONSTRAINT "UserMemory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
