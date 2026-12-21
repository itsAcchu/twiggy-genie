ALTER TABLE "User" ADD COLUMN "googleSubject" TEXT;
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");
CREATE TABLE "GoogleLoginAttempt" (
  "stateHash" TEXT NOT NULL,
  "browserHash" TEXT NOT NULL,
  "verifier" TEXT NOT NULL,
  "nonce" TEXT NOT NULL,
  "stage" TEXT NOT NULL DEFAULT 'STARTED',
  "subject" TEXT,
  "email" TEXT,
  "linkUserId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoogleLoginAttempt_pkey" PRIMARY KEY ("stateHash")
);
CREATE UNIQUE INDEX "GoogleLoginAttempt_browserHash_key" ON "GoogleLoginAttempt"("browserHash");
CREATE INDEX "GoogleLoginAttempt_expiresAt_idx" ON "GoogleLoginAttempt"("expiresAt");
