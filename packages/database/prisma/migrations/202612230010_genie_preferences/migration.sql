CREATE TABLE "GeniePreference" (
    "userId" TEXT NOT NULL,
    "spice" TEXT,
    "replyStyle" TEXT,
    CONSTRAINT "GeniePreference_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "GeniePreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GeniePreference_spice_check" CHECK ("spice" IN ('mild', 'medium', 'hot', 'extra_hot')),
    CONSTRAINT "GeniePreference_replyStyle_check" CHECK ("replyStyle" IN ('brief', 'detailed'))
);
