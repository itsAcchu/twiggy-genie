CREATE TABLE "McpOAuthClient" (
    "id" TEXT PRIMARY KEY,
    "metadata" JSONB NOT NULL,
    "encryptedSecret" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "McpOAuthFlow" (
    "id" TEXT PRIMARY KEY,
    "clientId" TEXT NOT NULL REFERENCES "McpOAuthClient"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "redirectUri" TEXT NOT NULL,
    "state" TEXT,
    "challenge" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "codeHash" TEXT UNIQUE,
    "userId" TEXT REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "McpOAuthFlow_expiresAt_idx" ON "McpOAuthFlow"("expiresAt");
CREATE INDEX "McpOAuthFlow_userId_idx" ON "McpOAuthFlow"("userId");
CREATE TABLE "McpOAuthGrant" (
    "id" TEXT PRIMARY KEY,
    "clientId" TEXT NOT NULL REFERENCES "McpOAuthClient"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "resource" TEXT NOT NULL,
    "accessHash" TEXT NOT NULL UNIQUE,
    "refreshHash" TEXT NOT NULL UNIQUE,
    "accessExpiresAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "McpOAuthGrant_userId_idx" ON "McpOAuthGrant"("userId");
CREATE INDEX "McpOAuthGrant_expiresAt_idx" ON "McpOAuthGrant"("expiresAt");
