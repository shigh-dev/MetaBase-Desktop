CREATE TABLE "LegacyTradeEvidence" (
 "id" TEXT NOT NULL PRIMARY KEY,"openingId" TEXT NOT NULL,"reference" TEXT NOT NULL,"lineNumber" INTEGER NOT NULL CHECK("lineNumber">0),"paperDate" DATETIME NOT NULL,
 "productId" TEXT NOT NULL,"productVariantId" TEXT NOT NULL,"warehouseId" TEXT NOT NULL,"unitId" TEXT NOT NULL,"quantityScale" INTEGER NOT NULL CHECK("quantityScale" BETWEEN 0 AND 6),
 "quantityScaled" BIGINT NOT NULL CHECK("quantityScaled">0),"amountMinor" BIGINT NOT NULL CHECK("amountMinor">0),"costMinor" BIGINT NOT NULL CHECK("costMinor">0),"description" TEXT NOT NULL,"evidenceHash" TEXT NOT NULL,
 CONSTRAINT "LegacyTradeEvidence_openingId_fkey" FOREIGN KEY ("openingId") REFERENCES "PartyOpening"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "LegacyTradeEvidence_openingId_reference_lineNumber_key" ON "LegacyTradeEvidence"("openingId","reference","lineNumber");
CREATE TABLE "LegacyTradeReturn" (
 "id" TEXT NOT NULL PRIMARY KEY,"evidenceId" TEXT NOT NULL,"operationId" TEXT NOT NULL,"reference" TEXT NOT NULL,"description" TEXT NOT NULL,
 "quantityScaled" BIGINT NOT NULL CHECK("quantityScaled">0),"amountMinor" BIGINT NOT NULL CHECK("amountMinor">0),"costMinor" BIGINT NOT NULL CHECK("costMinor">0),
 "openingBeforeMinor" BIGINT NOT NULL CHECK("openingBeforeMinor">0),"openingAfterMinor" BIGINT NOT NULL CHECK("openingAfterMinor">=0 AND "openingBeforeMinor"-"openingAfterMinor"="amountMinor"),"journalId" TEXT NOT NULL,"movementId" TEXT NOT NULL,"requestHash" TEXT NOT NULL,"postingHash" TEXT NOT NULL,"actorId" TEXT NOT NULL,"deviceId" TEXT NOT NULL,"postedAt" DATETIME NOT NULL,
 CONSTRAINT "LegacyTradeReturn_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "LegacyTradeEvidence"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "LegacyTradeReturn_operationId_key" ON "LegacyTradeReturn"("operationId");
CREATE UNIQUE INDEX "LegacyTradeReturn_journalId_key" ON "LegacyTradeReturn"("journalId");
CREATE UNIQUE INDEX "LegacyTradeReturn_movementId_key" ON "LegacyTradeReturn"("movementId");
CREATE UNIQUE INDEX "LegacyTradeReturn_evidenceId_reference_key" ON "LegacyTradeReturn"("evidenceId","reference");
CREATE INDEX "LegacyTradeReturn_evidenceId_postedAt_idx" ON "LegacyTradeReturn"("evidenceId","postedAt");
