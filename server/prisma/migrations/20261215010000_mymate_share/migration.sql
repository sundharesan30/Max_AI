-- CreateEnum (additive, idempotent)
DO $$ BEGIN
    CREATE TYPE "ShareResourceType" AS ENUM ('CONVERSATION', 'MESSAGE', 'DOCUMENT', 'PROJECT_OUTPUT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "ShareAccessMode" AS ENUM ('READ_ONLY_LINK', 'AUTHENTICATED_READ_ONLY');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable (additive, idempotent)
CREATE TABLE IF NOT EXISTS "SharedArtifact" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" VARCHAR(96) NOT NULL,
    "resourceType" "ShareResourceType" NOT NULL,
    "resourceId" VARCHAR(120),
    "title" VARCHAR(180) NOT NULL,
    "accessMode" "ShareAccessMode" NOT NULL DEFAULT 'READ_ONLY_LINK',
    "snapshot" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SharedArtifact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SharedArtifact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "SharedArtifact_token_key" ON "SharedArtifact"("token");
CREATE INDEX IF NOT EXISTS "SharedArtifact_userId_createdAt_idx" ON "SharedArtifact"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "SharedArtifact_token_idx" ON "SharedArtifact"("token");
