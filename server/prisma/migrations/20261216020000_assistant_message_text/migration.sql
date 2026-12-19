-- Allow detailed multi-paragraph AI responses without overflowing VarChar(12000).
ALTER TABLE "AssistantMessage"
  ALTER COLUMN "content" TYPE TEXT;
