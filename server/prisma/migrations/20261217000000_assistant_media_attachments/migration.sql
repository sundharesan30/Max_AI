-- AlterTable
ALTER TABLE "AssistantMessage" ADD COLUMN "attachments" JSONB;

-- CreateTable
CREATE TABLE "AssistantMedia" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT,
    "kind" VARCHAR(40) NOT NULL,
    "filename" VARCHAR(180) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "storagePath" VARCHAR(400) NOT NULL,
    "checksum" VARCHAR(64) NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "prompt" VARCHAR(1000),
    "provider" VARCHAR(40),
    "model" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMedia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantMedia_userId_createdAt_idx" ON "AssistantMedia"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantMedia_conversationId_idx" ON "AssistantMedia"("conversationId");

-- AddForeignKey
ALTER TABLE "AssistantMedia" ADD CONSTRAINT "AssistantMedia_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
