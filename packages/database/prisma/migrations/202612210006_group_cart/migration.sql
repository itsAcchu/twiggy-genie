CREATE TABLE "GroupCart" ("id" TEXT NOT NULL PRIMARY KEY, "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE, "city" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL, "importedAt" TIMESTAMP(3));
CREATE INDEX "GroupCart_ownerId_expiresAt_idx" ON "GroupCart"("ownerId","expiresAt");
CREATE TABLE "GroupCartItem" ("id" TEXT NOT NULL PRIMARY KEY, "groupId" TEXT NOT NULL REFERENCES "GroupCart"("id") ON DELETE CASCADE ON UPDATE CASCADE, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE, "dishId" TEXT NOT NULL, "quantity" INTEGER NOT NULL CHECK ("quantity" BETWEEN 1 AND 100));
CREATE UNIQUE INDEX "GroupCartItem_groupId_userId_dishId_key" ON "GroupCartItem"("groupId","userId","dishId");
CREATE INDEX "GroupCartItem_groupId_idx" ON "GroupCartItem"("groupId");
