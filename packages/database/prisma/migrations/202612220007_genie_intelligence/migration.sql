ALTER TABLE "Conversation" ADD COLUMN "constraintMemory" JSONB;
CREATE TABLE "GenieTurn" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "route" TEXT NOT NULL,
  "completed" BOOLEAN NOT NULL,
  "toolCalls" INTEGER NOT NULL,
  "toolFailures" INTEGER NOT NULL,
  "durationMs" INTEGER NOT NULL,
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GenieTurn_userId_createdAt_idx" ON "GenieTurn"("userId","createdAt");
