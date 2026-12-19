-- CreateTable (additive, idempotent)
CREATE TABLE IF NOT EXISTS "CalendarActivity" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "date" VARCHAR(20) NOT NULL,
    "time" VARCHAR(16),
    "details" VARCHAR(1000),
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarActivity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CalendarActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CalendarActivity_userId_date_idx" ON "CalendarActivity"("userId", "date");
