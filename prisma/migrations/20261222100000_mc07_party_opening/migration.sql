-- Additive: existing PartyAccount balances, all journals and history remain unchanged.
CREATE TABLE "PartyOpening" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyAccountId" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "currencyMinorUnits" INTEGER NOT NULL,
    "baseCurrencyCode" TEXT NOT NULL,
    "baseMinorUnits" INTEGER NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "baseAmountMinor" BIGINT NOT NULL,
    "fxNumerator" BIGINT NOT NULL,
    "fxDenominator" BIGINT NOT NULL,
    "rateReference" TEXT,
    "paperDate" DATETIME NOT NULL,
    "paperReference" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "documentCode" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "rowIndex" INTEGER NOT NULL,
    "requestHash" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "reversesOpeningId" TEXT,
    "createdById" TEXT NOT NULL,
    "originDeviceId" TEXT NOT NULL,
    "postedAt" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "PartyOpening_party_fkey" FOREIGN KEY ("tenantId","partyId") REFERENCES "Party" ("tenantId","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyOpening_legalEntity_fkey" FOREIGN KEY ("tenantId","legalEntityId") REFERENCES "LegalEntity" ("tenantId","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyOpening_branch_fkey" FOREIGN KEY ("tenantId","legalEntityId","branchId") REFERENCES "Branch" ("tenantId","legalEntityId","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyOpening_account_fkey" FOREIGN KEY ("tenantId","legalEntityId","partyId","currencyCode","accountType","partyAccountId") REFERENCES "PartyAccount" ("tenantId","legalEntityId","partyId","currencyCode","accountType","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyOpening_journal_fkey" FOREIGN KEY ("tenantId","legalEntityId","journalEntryId") REFERENCES "JournalEntry" ("tenantId","legalEntityId","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyOpening_reversal_fkey" FOREIGN KEY ("tenantId","legalEntityId","reversesOpeningId") REFERENCES "PartyOpening" ("tenantId","legalEntityId","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CHECK ("amountMinor" > 0 AND "baseAmountMinor" > 0 AND "fxNumerator" > 0 AND "fxDenominator" > 0),
    CHECK ("accountType" IN ('RECEIVABLE','PAYABLE') AND "rowIndex" BETWEEN 0 AND 49 AND "version" = 1),
    CHECK ("currencyMinorUnits" BETWEEN 0 AND 6 AND "baseMinorUnits" BETWEEN 0 AND 6)
);
CREATE UNIQUE INDEX "PartyOpening_tenantId_legalEntityId_id_key" ON "PartyOpening"("tenantId","legalEntityId","id");
CREATE UNIQUE INDEX "PartyOpening_tenantId_legalEntityId_documentCode_key" ON "PartyOpening"("tenantId","legalEntityId","documentCode");
CREATE UNIQUE INDEX "PartyOpening_tenantId_legalEntityId_journalEntryId_key" ON "PartyOpening"("tenantId","legalEntityId","journalEntryId");
CREATE UNIQUE INDEX "PartyOpening_tenantId_legalEntityId_reversesOpeningId_key" ON "PartyOpening"("tenantId","legalEntityId","reversesOpeningId");
CREATE UNIQUE INDEX "PartyOpening_tenantId_operationId_rowIndex_key" ON "PartyOpening"("tenantId","operationId","rowIndex");
CREATE INDEX "PartyOpening_tenantId_legalEntityId_branchId_partyId_postedAt_idx" ON "PartyOpening"("tenantId","legalEntityId","branchId","partyId","postedAt");
CREATE INDEX "PartyOpening_tenantId_legalEntityId_partyAccountId_postedAt_idx" ON "PartyOpening"("tenantId","legalEntityId","partyAccountId","postedAt");

-- Nullable reference for the settlement engine in C; no existing allocations are rewritten.
ALTER TABLE "PaymentAllocation" ADD COLUMN "partyOpeningId" TEXT REFERENCES "PartyOpening"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
    CHECK (("partyOpeningId" IS NULL AND "targetType" <> 'PARTY_OPENING') OR
           ("partyOpeningId" IS NOT NULL AND "targetType" = 'PARTY_OPENING' AND "partyAccountId" IS NOT NULL
            AND "salesInvoiceId" IS NULL AND "purchaseInvoiceId" IS NULL AND "salesReturnId" IS NULL AND "purchaseReturnId" IS NULL));
CREATE INDEX "PaymentAllocation_tenantId_partyOpeningId_status_idx" ON "PaymentAllocation"("tenantId","partyOpeningId","status");
