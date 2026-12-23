CREATE TABLE "LegacyTradeReturnCorrection" (
 "id" TEXT NOT NULL PRIMARY KEY,"returnId" TEXT NOT NULL,"operationId" TEXT NOT NULL,"reference" TEXT NOT NULL,"description" TEXT NOT NULL,
 "openingBeforeMinor" BIGINT NOT NULL CHECK("openingBeforeMinor">=0),"openingAfterMinor" BIGINT NOT NULL CHECK("openingAfterMinor">"openingBeforeMinor"),
 "journalId" TEXT NOT NULL,"movementId" TEXT NOT NULL,"requestHash" TEXT NOT NULL,"postingHash" TEXT NOT NULL,"actorId" TEXT NOT NULL,"deviceId" TEXT NOT NULL,"postedAt" DATETIME NOT NULL,
 CONSTRAINT "LegacyTradeReturnCorrection_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "LegacyTradeReturn"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "LegacyTradeReturnCorrection_returnId_key" ON "LegacyTradeReturnCorrection"("returnId");
CREATE UNIQUE INDEX "LegacyTradeReturnCorrection_operationId_key" ON "LegacyTradeReturnCorrection"("operationId");
CREATE UNIQUE INDEX "LegacyTradeReturnCorrection_journalId_key" ON "LegacyTradeReturnCorrection"("journalId");
CREATE UNIQUE INDEX "LegacyTradeReturnCorrection_movementId_key" ON "LegacyTradeReturnCorrection"("movementId");
