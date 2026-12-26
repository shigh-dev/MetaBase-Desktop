-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_PurchaseInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "supplierPartyId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "invoiceCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "supplierInvoiceNumber" TEXT,
    "supplierInvoiceDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "description" TEXT,
    "internalNotes" TEXT,
    "supplierReference" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "supplierCodeSnapshot" TEXT,
    "supplierNameSnapshot" TEXT NOT NULL,
    "supplierAddressSnapshot" JSONB,
    "supplierTaxIdSnapshot" TEXT,
    "supplierContactSnapshot" JSONB,
    "paymentTermsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "currencyTotalsSnapshot" JSONB,
    "laborFeeMinor" BIGINT NOT NULL DEFAULT 0,
    "laborFeeCurrencyCode" TEXT,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "invoiceDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountingDate" DATETIME,
    "dueDate" DATETIME,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialPayment" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialReceiving" BOOLEAN NOT NULL DEFAULT true,
    "isTaxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "postedLineCount" INTEGER NOT NULL DEFAULT 0,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "voidedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "voidReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "postedAt" DATETIME,
    "voidedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastPaymentAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseInvoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoice_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoice_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoice_tenantId_supplierPartyId_fkey" FOREIGN KEY ("tenantId", "supplierPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoice_tenantId_legalEntityId_branchId_purchaseOrderId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseOrderId") REFERENCES "PurchaseOrder" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
INSERT INTO "new_PurchaseInvoice" ("accountingDate", "allowPartialPayment", "allowPartialReceiving", "approvalReference", "approvedAt", "approvedById", "branchId", "cancellationReasonCode", "cancelledAt", "causationEventId", "correlationId", "createdAt", "createdById", "currencyTotalsSchemaVersion", "currencyTotalsSnapshot", "description", "documentNumber", "dueDate", "expectedLineCount", "externalReference", "id", "idempotencyKey", "internalNotes", "invoiceCode", "invoiceDate", "isSystemGenerated", "isTaxIncluded", "issuerKey", "lastPaymentAt", "lastReconciledAt", "lastSyncedAt", "legalEntityId", "originDeviceId", "paymentTermsSnapshot", "postedAt", "postedById", "postedLineCount", "purchaseOrderId", "rejectedAt", "rejectedById", "rejectionReasonCode", "requestedById", "requiresApproval", "schemaVersion", "seriesKey", "source", "sourceEventId", "sourceKey", "status", "submittedAt", "supplierAddressSnapshot", "supplierCodeSnapshot", "supplierContactSnapshot", "supplierInvoiceDate", "supplierInvoiceNumber", "supplierNameSnapshot", "supplierPartyId", "supplierReference", "supplierTaxIdSnapshot", "taxSummarySnapshot", "tenantId", "updatedAt", "updatedById", "version", "voidReasonCode", "voidedAt", "voidedById") SELECT "accountingDate", "allowPartialPayment", "allowPartialReceiving", "approvalReference", "approvedAt", "approvedById", "branchId", "cancellationReasonCode", "cancelledAt", "causationEventId", "correlationId", "createdAt", "createdById", "currencyTotalsSchemaVersion", "currencyTotalsSnapshot", "description", "documentNumber", "dueDate", "expectedLineCount", "externalReference", "id", "idempotencyKey", "internalNotes", "invoiceCode", "invoiceDate", "isSystemGenerated", "isTaxIncluded", "issuerKey", "lastPaymentAt", "lastReconciledAt", "lastSyncedAt", "legalEntityId", "originDeviceId", "paymentTermsSnapshot", "postedAt", "postedById", "postedLineCount", "purchaseOrderId", "rejectedAt", "rejectedById", "rejectionReasonCode", "requestedById", "requiresApproval", "schemaVersion", "seriesKey", "source", "sourceEventId", "sourceKey", "status", "submittedAt", "supplierAddressSnapshot", "supplierCodeSnapshot", "supplierContactSnapshot", "supplierInvoiceDate", "supplierInvoiceNumber", "supplierNameSnapshot", "supplierPartyId", "supplierReference", "supplierTaxIdSnapshot", "taxSummarySnapshot", "tenantId", "updatedAt", "updatedById", "version", "voidReasonCode", "voidedAt", "voidedById" FROM "PurchaseInvoice";
DROP TABLE "PurchaseInvoice";
ALTER TABLE "new_PurchaseInvoice" RENAME TO "PurchaseInvoice";
CREATE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_status_idx" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "status");
CREATE INDEX "PurchaseInvoice_tenantId_supplierPartyId_status_idx" ON "PurchaseInvoice"("tenantId", "supplierPartyId", "status");
CREATE INDEX "PurchaseInvoice_tenantId_purchaseOrderId_idx" ON "PurchaseInvoice"("tenantId", "purchaseOrderId");
CREATE INDEX "PurchaseInvoice_tenantId_supplierPartyId_supplierInvoiceNumber_idx" ON "PurchaseInvoice"("tenantId", "supplierPartyId", "supplierInvoiceNumber");
CREATE INDEX "PurchaseInvoice_tenantId_status_invoiceDate_idx" ON "PurchaseInvoice"("tenantId", "status", "invoiceDate");
CREATE INDEX "PurchaseInvoice_tenantId_status_accountingDate_idx" ON "PurchaseInvoice"("tenantId", "status", "accountingDate");
CREATE INDEX "PurchaseInvoice_tenantId_status_dueDate_idx" ON "PurchaseInvoice"("tenantId", "status", "dueDate");
CREATE INDEX "PurchaseInvoice_tenantId_source_status_idx" ON "PurchaseInvoice"("tenantId", "source", "status");
CREATE INDEX "PurchaseInvoice_tenantId_sourceKey_externalReference_idx" ON "PurchaseInvoice"("tenantId", "sourceKey", "externalReference");
CREATE INDEX "PurchaseInvoice_tenantId_correlationId_idx" ON "PurchaseInvoice"("tenantId", "correlationId");
CREATE INDEX "PurchaseInvoice_tenantId_status_postedAt_idx" ON "PurchaseInvoice"("tenantId", "status", "postedAt");
CREATE INDEX "PurchaseInvoice_tenantId_lastPaymentAt_idx" ON "PurchaseInvoice"("tenantId", "lastPaymentAt");
CREATE INDEX "PurchaseInvoice_tenantId_lastReconciledAt_idx" ON "PurchaseInvoice"("tenantId", "lastReconciledAt");
CREATE INDEX "PurchaseInvoice_tenantId_lastSyncedAt_idx" ON "PurchaseInvoice"("tenantId", "lastSyncedAt");
CREATE INDEX "PurchaseInvoice_approvedById_idx" ON "PurchaseInvoice"("approvedById");
CREATE INDEX "PurchaseInvoice_postedById_idx" ON "PurchaseInvoice"("postedById");
CREATE INDEX "PurchaseInvoice_voidedById_idx" ON "PurchaseInvoice"("voidedById");
CREATE INDEX "PurchaseInvoice_createdById_idx" ON "PurchaseInvoice"("createdById");
CREATE INDEX "PurchaseInvoice_updatedById_idx" ON "PurchaseInvoice"("updatedById");
CREATE INDEX "PurchaseInvoice_originDeviceId_idx" ON "PurchaseInvoice"("originDeviceId");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_id_key" ON "PurchaseInvoice"("tenantId", "id");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_id_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "id");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_supplierPartyId_id_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "supplierPartyId", "id");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_invoiceCode_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "invoiceCode");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_documentNumber_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "documentNumber");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_branchId_idempotencyKey_key" ON "PurchaseInvoice"("tenantId", "branchId", "idempotencyKey");
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_branchId_sourceEventId_key" ON "PurchaseInvoice"("tenantId", "branchId", "sourceEventId");
CREATE TABLE "new_SalesInvoiceCurrencyTotal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "salesInvoiceId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineCount" INTEGER NOT NULL DEFAULT 0,
    "grossAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "lineDiscountMinor" BIGINT NOT NULL DEFAULT 0,
    "invoiceDiscountMinor" BIGINT NOT NULL DEFAULT 0,
    "totalDiscountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "shippingAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "additionalChargesMinor" BIGINT NOT NULL DEFAULT 0,
    "laborFeeMinor" BIGINT NOT NULL DEFAULT 0,
    "roundingAdjustmentMinor" BIGINT NOT NULL DEFAULT 0,
    "totalAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "roundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "snapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "calculationHash" TEXT,
    "isFinalized" BOOLEAN NOT NULL DEFAULT false,
    "calculatedAt" DATETIME,
    "finalizedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesInvoiceCurrencyTotal_tenantId_legalEntityId_branchId_salesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceCurrencyTotal_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);
INSERT INTO "new_SalesInvoiceCurrencyTotal" ("additionalChargesMinor", "branchId", "calculatedAt", "calculationHash", "calculationVersion", "createdAt", "currencyCode", "finalizedAt", "grossAmountMinor", "id", "invoiceDiscountMinor", "isFinalized", "legalEntityId", "lineCount", "lineDiscountMinor", "roundingAdjustmentMinor", "roundingMode", "salesInvoiceId", "shippingAmountMinor", "snapshotVersion", "taxAmountMinor", "taxIncluded", "taxableAmountMinor", "tenantId", "totalAmountMinor", "totalDiscountMinor", "updatedAt") SELECT "additionalChargesMinor", "branchId", "calculatedAt", "calculationHash", "calculationVersion", "createdAt", "currencyCode", "finalizedAt", "grossAmountMinor", "id", "invoiceDiscountMinor", "isFinalized", "legalEntityId", "lineCount", "lineDiscountMinor", "roundingAdjustmentMinor", "roundingMode", "salesInvoiceId", "shippingAmountMinor", "snapshotVersion", "taxAmountMinor", "taxIncluded", "taxableAmountMinor", "tenantId", "totalAmountMinor", "totalDiscountMinor", "updatedAt" FROM "SalesInvoiceCurrencyTotal";
DROP TABLE "SalesInvoiceCurrencyTotal";
ALTER TABLE "new_SalesInvoiceCurrencyTotal" RENAME TO "SalesInvoiceCurrencyTotal";
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_legalEntityId_branchId_salesInvoiceId_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "legalEntityId", "branchId", "salesInvoiceId");
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_currencyCode_isFinalized_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "currencyCode", "isFinalized");
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_isFinalized_finalizedAt_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "isFinalized", "finalizedAt");
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_calculationHash_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "calculationHash");
CREATE UNIQUE INDEX "SalesInvoiceCurrencyTotal_tenantId_id_key" ON "SalesInvoiceCurrencyTotal"("tenantId", "id");
CREATE UNIQUE INDEX "SalesInvoiceCurrencyTotal_tenantId_salesInvoiceId_currencyCode_key" ON "SalesInvoiceCurrencyTotal"("tenantId", "salesInvoiceId", "currencyCode");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
