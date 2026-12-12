-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_UserProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "avatarMediaAssetId" TEXT,
    "coverMediaAssetId" TEXT,
    "displayName" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "preferredName" TEXT,
    "headline" TEXT,
    "bio" TEXT,
    "occupation" TEXT,
    "locationText" TEXT,
    "websiteUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "displayNameVisibility" TEXT NOT NULL DEFAULT 'AUTHORIZED',
    "avatarVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "coverVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "bioVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "locationVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "avatarRevision" INTEGER NOT NULL DEFAULT 0,
    "avatarChangedAt" DATETIME,
    "coverRevision" INTEGER NOT NULL DEFAULT 0,
    "coverChangedAt" DATETIME,
    "profileCompletedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserProfile_avatarMediaAssetId_fkey" FOREIGN KEY ("avatarMediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserProfile_coverMediaAssetId_fkey" FOREIGN KEY ("coverMediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
INSERT INTO "new_UserProfile" ("archivedAt", "avatarChangedAt", "avatarMediaAssetId", "avatarRevision", "avatarVisibility", "bio", "bioVisibility", "createdAt", "displayName", "displayNameVisibility", "firstName", "headline", "id", "lastName", "locationText", "locationVisibility", "occupation", "preferredName", "profileCompletedAt", "status", "updatedAt", "userId", "version", "visibility", "websiteUrl") SELECT "archivedAt", "avatarChangedAt", "avatarMediaAssetId", "avatarRevision", "avatarVisibility", "bio", "bioVisibility", "createdAt", "displayName", "displayNameVisibility", "firstName", "headline", "id", "lastName", "locationText", "locationVisibility", "occupation", "preferredName", "profileCompletedAt", "status", "updatedAt", "userId", "version", "visibility", "websiteUrl" FROM "UserProfile";
DROP TABLE "UserProfile";
ALTER TABLE "new_UserProfile" RENAME TO "UserProfile";
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");
CREATE INDEX "UserProfile_status_visibility_idx" ON "UserProfile"("status", "visibility");
CREATE INDEX "UserProfile_displayName_idx" ON "UserProfile"("displayName");
CREATE INDEX "UserProfile_avatarMediaAssetId_idx" ON "UserProfile"("avatarMediaAssetId");
CREATE INDEX "UserProfile_coverMediaAssetId_idx" ON "UserProfile"("coverMediaAssetId");
CREATE INDEX "UserProfile_updatedAt_idx" ON "UserProfile"("updatedAt");
CREATE UNIQUE INDEX "UserProfile_userId_id_key" ON "UserProfile"("userId", "id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
