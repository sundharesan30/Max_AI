ALTER TABLE "AssistantMessage" ADD COLUMN "sources" JSONB;

CREATE TABLE "AssistantDocument" (
  "id" TEXT NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "mimeType" VARCHAR(100) NOT NULL,
  "byteSize" INTEGER NOT NULL,
  "characterCount" INTEGER NOT NULL,
  "contentHash" VARCHAR(64) NOT NULL,
  "embeddingModel" VARCHAR(50) NOT NULL DEFAULT 'local-hash-v1',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "AssistantDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssistantDocumentChunk" (
  "id" TEXT NOT NULL,
  "chunkIndex" INTEGER NOT NULL,
  "pageStart" INTEGER,
  "pageEnd" INTEGER,
  "content" VARCHAR(6000) NOT NULL,
  "embedding" DOUBLE PRECISION[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "documentId" TEXT NOT NULL,
  CONSTRAINT "AssistantDocumentChunk_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssistantDocument_userId_contentHash_key" ON "AssistantDocument"("userId", "contentHash");
CREATE INDEX "AssistantDocument_userId_createdAt_idx" ON "AssistantDocument"("userId", "createdAt");
CREATE UNIQUE INDEX "AssistantDocumentChunk_documentId_chunkIndex_key" ON "AssistantDocumentChunk"("documentId", "chunkIndex");
CREATE INDEX "AssistantDocumentChunk_documentId_idx" ON "AssistantDocumentChunk"("documentId");

ALTER TABLE "AssistantDocument" ADD CONSTRAINT "AssistantDocument_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssistantDocumentChunk" ADD CONSTRAINT "AssistantDocumentChunk_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "AssistantDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
