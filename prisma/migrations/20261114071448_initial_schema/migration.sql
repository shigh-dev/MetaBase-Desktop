-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT,
    "sourceTemplateRoleId" TEXT,
    "ownerKey" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'TENANT',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isAssignable" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "templateVersion" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Role_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Role_sourceTemplateRoleId_fkey" FOREIGN KEY ("sourceTemplateRoleId") REFERENCES "Role" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "riskLevel" TEXT NOT NULL DEFAULT 'MEDIUM',
    "allowedScope" TEXT NOT NULL DEFAULT 'ANY',
    "isSystemManaged" BOOLEAN NOT NULL DEFAULT true,
    "canUseOffline" BOOLEAN NOT NULL DEFAULT false,
    "requiresFreshAuthentication" BOOLEAN NOT NULL DEFAULT false,
    "requiresOnlineApproval" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deprecatedAt" DATETIME,
    "disabledAt" DATETIME
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roleOwnerKey" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "validFrom" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" DATETIME,
    "grantedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspendedAt" DATETIME,
    "revokedAt" DATETIME,
    "reason" TEXT,
    "revocationReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RolePermission_roleOwnerKey_roleId_fkey" FOREIGN KEY ("roleOwnerKey", "roleId") REFERENCES "Role" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "RoleAssignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "scope" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "validFrom" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" DATETIME,
    "grantedById" TEXT,
    "revokedById" TEXT,
    "grantReason" TEXT,
    "suspensionReason" TEXT,
    "revocationReason" TEXT,
    "grantedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspendedAt" DATETIME,
    "revokedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RoleAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RoleAssignment_tenantId_membershipId_fkey" FOREIGN KEY ("tenantId", "membershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RoleAssignment_tenantId_roleId_fkey" FOREIGN KEY ("tenantId", "roleId") REFERENCES "Role" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RoleAssignment_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RoleAssignment_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RoleAssignment_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RoleAssignment_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "LedgerAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "parentLedgerAccountId" TEXT,
    "currencyCode" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL,
    "normalBalance" TEXT NOT NULL,
    "currencyPolicy" TEXT NOT NULL DEFAULT 'MULTI_CURRENCY',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isPostable" BOOLEAN NOT NULL DEFAULT true,
    "isControlAccount" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowManualPosting" BOOLEAN NOT NULL DEFAULT true,
    "allowAutomaticPosting" BOOLEAN NOT NULL DEFAULT true,
    "requiresPartyAccount" BOOLEAN NOT NULL DEFAULT false,
    "requiresBankReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "allowNegativeBalance" BOOLEAN NOT NULL DEFAULT true,
    "isCashAccount" BOOLEAN NOT NULL DEFAULT false,
    "isBankAccount" BOOLEAN NOT NULL DEFAULT false,
    "isTaxAccount" BOOLEAN NOT NULL DEFAULT false,
    "accountGroupKey" TEXT,
    "accountPath" TEXT,
    "hierarchyDepth" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "reportingCategoryCode" TEXT,
    "financialStatementCode" TEXT,
    "externalAccountCode" TEXT,
    "localization" JSONB,
    "accountSettings" JSONB,
    "accountSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceKey" TEXT,
    "externalReference" TEXT,
    "openingBalanceReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastPostedAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LedgerAccount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LedgerAccount_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LedgerAccount_tenantId_legalEntityId_parentLedgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "parentLedgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LedgerAccount_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "AccountingPeriod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "baseCurrencyCode" TEXT NOT NULL,
    "periodCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "periodNumber" INTEGER NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'REGULAR',
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "allowManualPosting" BOOLEAN NOT NULL DEFAULT true,
    "allowAutomaticPosting" BOOLEAN NOT NULL DEFAULT true,
    "allowBackdatedPosting" BOOLEAN NOT NULL DEFAULT false,
    "requiresCloseApproval" BOOLEAN NOT NULL DEFAULT true,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "expectedEntryCount" BIGINT NOT NULL DEFAULT 0,
    "postedEntryCount" BIGINT NOT NULL DEFAULT 0,
    "lastJournalEntryId" TEXT,
    "lastJournalPostedAt" DATETIME,
    "closeReference" TEXT,
    "closeSnapshotHash" TEXT,
    "openingReference" TEXT,
    "reopeningReference" TEXT,
    "statusReasonCode" TEXT,
    "closingNotes" TEXT,
    "internalNotes" TEXT,
    "openedById" TEXT,
    "softClosedById" TEXT,
    "closedById" TEXT,
    "lockedById" TEXT,
    "reopenedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "openedAt" DATETIME,
    "softClosedAt" DATETIME,
    "closedAt" DATETIME,
    "lockedAt" DATETIME,
    "reopenedAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AccountingPeriod_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AccountingPeriod_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AccountingPeriod_tenantId_legalEntityId_fiscalYearId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "fiscalYearId") REFERENCES "FiscalYear" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AccountingPeriod_baseCurrencyCode_fkey" FOREIGN KEY ("baseCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "accountingPeriodId" TEXT NOT NULL,
    "baseCurrencyCode" TEXT NOT NULL,
    "entryCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "type" TEXT NOT NULL DEFAULT 'AUTOMATIC',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "sourceType" TEXT NOT NULL,
    "postingPurpose" TEXT NOT NULL DEFAULT 'PRIMARY',
    "postingRevision" INTEGER NOT NULL DEFAULT 1,
    "sourceDocumentId" TEXT,
    "sourceDocumentNumber" TEXT,
    "sourceLineKey" TEXT,
    "sourceAggregateVersion" INTEGER,
    "salesInvoiceId" TEXT,
    "salesReturnId" TEXT,
    "purchaseInvoiceId" TEXT,
    "purchaseReturnId" TEXT,
    "paymentId" TEXT,
    "refundId" TEXT,
    "expenseId" TEXT,
    "stockAdjustmentId" TEXT,
    "stockMovementId" TEXT,
    "stockTransferId" TEXT,
    "posSessionCloseId" TEXT,
    "reversesJournalEntryId" TEXT,
    "reversalReasonCode" TEXT,
    "description" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "internalNotes" TEXT,
    "accountingDate" DATETIME NOT NULL,
    "documentDate" DATETIME,
    "effectiveAt" DATETIME,
    "baseDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "baseCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "lineCount" INTEGER NOT NULL DEFAULT 0,
    "postedLineCount" INTEGER NOT NULL DEFAULT 0,
    "sourceCurrencyTotalsSnapshot" JSONB,
    "sourceCurrencyTotalsVersion" INTEGER NOT NULL DEFAULT 1,
    "roundingAdjustmentMinor" BIGINT NOT NULL DEFAULT 0,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "isOfflineOrigin" BOOLEAN NOT NULL DEFAULT false,
    "postingRuleSetKey" TEXT,
    "postingRuleVersion" INTEGER,
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "calculationHash" TEXT,
    "postingHash" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "reversedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JournalEntry_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_accountingPeriodId_baseCurrencyCode_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "accountingPeriodId", "baseCurrencyCode") REFERENCES "AccountingPeriod" ("tenantId", "legalEntityId", "id", "baseCurrencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_baseCurrencyCode_fkey" FOREIGN KEY ("baseCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_salesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_salesReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesReturnId") REFERENCES "SalesReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_purchaseInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId") REFERENCES "PurchaseInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_purchaseReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseReturnId") REFERENCES "PurchaseReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_paymentId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "paymentId") REFERENCES "Payment" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_branchId_refundId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "refundId") REFERENCES "Refund" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalEntry_tenantId_legalEntityId_reversesJournalEntryId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "reversesJournalEntryId") REFERENCES "JournalEntry" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "JournalLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "ledgerAccountId" TEXT NOT NULL,
    "partyAccountId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'POSTING_RULE',
    "description" TEXT,
    "referenceNumber" TEXT,
    "debitMinor" BIGINT NOT NULL DEFAULT 0,
    "creditMinor" BIGINT NOT NULL DEFAULT 0,
    "baseDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "baseCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "fxRateNumerator" BIGINT,
    "fxRateDenominator" BIGINT,
    "fxRateSource" TEXT,
    "fxRateReference" TEXT,
    "fxRateEffectiveAt" DATETIME,
    "fxRoundingAdjustmentMinor" BIGINT NOT NULL DEFAULT 0,
    "accountCodeSnapshot" TEXT NOT NULL,
    "accountNameSnapshot" TEXT,
    "accountTypeSnapshot" TEXT,
    "normalBalanceSnapshot" TEXT,
    "partyAccountCodeSnapshot" TEXT,
    "partyCodeSnapshot" TEXT,
    "partyNameSnapshot" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceLineKey" TEXT,
    "postingRuleId" TEXT,
    "postingRuleSetKey" TEXT,
    "postingRuleVersion" INTEGER,
    "costCenterKey" TEXT,
    "projectKey" TEXT,
    "departmentKey" TEXT,
    "taxCodeSnapshot" TEXT,
    "taxRuleReference" TEXT,
    "allocationReference" TEXT,
    "reconciliationReference" TEXT,
    "isReconciled" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "sourceEventId" TEXT,
    "originDeviceId" TEXT,
    "createdById" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "reconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JournalLine_tenantId_legalEntityId_journalEntryId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "journalEntryId") REFERENCES "JournalEntry" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalLine_tenantId_legalEntityId_ledgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "ledgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalLine_tenantId_legalEntityId_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "JournalLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PostingRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "ledgerAccountId" TEXT,
    "ruleSetKey" TEXT NOT NULL,
    "ruleCode" TEXT NOT NULL,
    "ruleVersion" INTEGER NOT NULL DEFAULT 1,
    "lineNumber" INTEGER NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "sourceType" TEXT NOT NULL,
    "postingPurpose" TEXT NOT NULL DEFAULT 'PRIMARY',
    "side" TEXT NOT NULL,
    "amountSource" TEXT NOT NULL,
    "accountSource" TEXT NOT NULL DEFAULT 'FIXED',
    "currencyBasis" TEXT NOT NULL DEFAULT 'SOURCE_CURRENCY',
    "transactionTypeKey" TEXT,
    "documentSubtypeKey" TEXT,
    "taxCategoryCode" TEXT,
    "paymentMethodCode" TEXT,
    "productCategoryCode" TEXT,
    "appliesToReturns" BOOLEAN NOT NULL DEFAULT false,
    "appliesToReversals" BOOLEAN NOT NULL DEFAULT false,
    "requiresPartyAccount" BOOLEAN NOT NULL DEFAULT false,
    "allowZeroAmount" BOOLEAN NOT NULL DEFAULT false,
    "requireNonNegativeAmount" BOOLEAN NOT NULL DEFAULT true,
    "matchingConditions" JSONB,
    "matchingConditionsVersion" INTEGER NOT NULL DEFAULT 1,
    "calculationSettings" JSONB,
    "calculationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "accountResolutionSettings" JSONB,
    "accountResolutionSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "approvedById" TEXT,
    "approvalReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "statusReasonCode" TEXT,
    "internalNotes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PostingRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PostingRule_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PostingRule_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PostingRule_tenantId_legalEntityId_ledgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "ledgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ApprovalRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "requestedByMembershipId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "requestNumber" TEXT,
    "correlationId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "executionMode" TEXT NOT NULL DEFAULT 'ONLINE_REQUIRED',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "actionCode" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "resourceVersion" INTEGER,
    "resourceFingerprint" TEXT,
    "resourceSnapshotHash" TEXT,
    "resourceLegalEntityId" TEXT,
    "resourceBranchId" TEXT,
    "policyKey" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "policySnapshot" JSONB,
    "policySnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "requestedChangesSnapshot" JSONB,
    "requestedChangesHash" TEXT,
    "requestContextSnapshot" JSONB,
    "requestContextVersion" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "justification" TEXT,
    "reasonCode" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "requiresOnlineVerification" BOOLEAN NOT NULL DEFAULT true,
    "requiresSeparationOfDuties" BOOLEAN NOT NULL DEFAULT true,
    "allowRequesterApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresFreshResourceVersion" BOOLEAN NOT NULL DEFAULT true,
    "requiresRevalidationBeforeApply" BOOLEAN NOT NULL DEFAULT true,
    "minimumApproverCount" INTEGER NOT NULL DEFAULT 1,
    "totalStepCount" INTEGER NOT NULL DEFAULT 0,
    "completedStepCount" INTEGER NOT NULL DEFAULT 0,
    "currentStepOrder" INTEGER NOT NULL DEFAULT 0,
    "verifiedApprovalCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedRejectionCount" INTEGER NOT NULL DEFAULT 0,
    "decisionSnapshotHash" TEXT,
    "finalApprovalReference" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceDocumentVersion" INTEGER,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "causationEventId" TEXT,
    "originDeviceId" TEXT,
    "originBranchId" TEXT,
    "submittedByMembershipId" TEXT,
    "cancelledByMembershipId" TEXT,
    "appliedByMembershipId" TEXT,
    "invalidationReasonCode" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "applicationFailureCode" TEXT,
    "resultEventId" TEXT,
    "resultDocumentType" TEXT,
    "resultDocumentId" TEXT,
    "resultDocumentVersion" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" DATETIME,
    "reviewStartedAt" DATETIME,
    "dueAt" DATETIME,
    "expiresAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "changesRequestedAt" DATETIME,
    "cancelledAt" DATETIME,
    "expiredAt" DATETIME,
    "invalidatedAt" DATETIME,
    "appliedAt" DATETIME,
    "lastEvaluatedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ApprovalRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalRequest_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalRequest_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalRequest_tenantId_requestedByMembershipId_fkey" FOREIGN KEY ("tenantId", "requestedByMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ApprovalStep" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "approvalRequestId" TEXT NOT NULL,
    "stepKey" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "assignmentType" TEXT NOT NULL,
    "decisionPolicy" TEXT NOT NULL DEFAULT 'ANY_ONE',
    "approverRoleId" TEXT,
    "approverRoleOwnerKey" TEXT,
    "assignedMembershipId" TEXT,
    "requiredPermissionCode" TEXT,
    "requiredApprovalCount" INTEGER NOT NULL DEFAULT 1,
    "requiredRejectionCount" INTEGER NOT NULL DEFAULT 1,
    "verifiedApprovalCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedRejectionCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedAbstentionCount" INTEGER NOT NULL DEFAULT 0,
    "totalDecisionCount" INTEGER NOT NULL DEFAULT 0,
    "allowDelegation" BOOLEAN NOT NULL DEFAULT false,
    "allowParallelDecisions" BOOLEAN NOT NULL DEFAULT false,
    "allowDecisionReplacement" BOOLEAN NOT NULL DEFAULT false,
    "requireDistinctApprovers" BOOLEAN NOT NULL DEFAULT true,
    "requireOnlineDecision" BOOLEAN NOT NULL DEFAULT true,
    "requireReasonForRejection" BOOLEAN NOT NULL DEFAULT true,
    "requireEvidence" BOOLEAN NOT NULL DEFAULT false,
    "allowSelfApproval" BOOLEAN NOT NULL DEFAULT false,
    "approverScopeKey" TEXT,
    "permissionScopeKey" TEXT,
    "assignmentSnapshot" JSONB,
    "assignmentSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "conditionSnapshot" JSONB,
    "conditionSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "escalationPolicySnapshot" JSONB,
    "escalationPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "minimumAuthorityLevel" INTEGER,
    "maximumApprovalAmountMinor" BIGINT,
    "approvalCurrencyCode" TEXT,
    "activatedByMembershipId" TEXT,
    "resolvedByMembershipId" TEXT,
    "resolutionReasonCode" TEXT,
    "resolutionReference" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "availableFrom" DATETIME,
    "dueAt" DATETIME,
    "expiresAt" DATETIME,
    "activatedAt" DATETIME,
    "firstDecisionAt" DATETIME,
    "lastDecisionAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "changesRequestedAt" DATETIME,
    "skippedAt" DATETIME,
    "expiredAt" DATETIME,
    "cancelledAt" DATETIME,
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ApprovalStep_tenantId_approvalRequestId_fkey" FOREIGN KEY ("tenantId", "approvalRequestId") REFERENCES "ApprovalRequest" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalStep_approverRoleOwnerKey_approverRoleId_fkey" FOREIGN KEY ("approverRoleOwnerKey", "approverRoleId") REFERENCES "Role" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalStep_tenantId_assignedMembershipId_fkey" FOREIGN KEY ("tenantId", "assignedMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalStep_approvalCurrencyCode_fkey" FOREIGN KEY ("approvalCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ApprovalDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "approvalRequestId" TEXT NOT NULL,
    "approvalStepId" TEXT NOT NULL,
    "decidedByMembershipId" TEXT,
    "decidedByUserId" TEXT,
    "decisionKey" TEXT NOT NULL,
    "decisionSequence" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "origin" TEXT NOT NULL DEFAULT 'INTERACTIVE',
    "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "decisionReasonCode" TEXT,
    "reasonDetail" TEXT,
    "comment" TEXT,
    "evidenceReferences" JSONB,
    "evidenceSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "evidenceHash" TEXT,
    "requestVersionSnapshot" INTEGER NOT NULL,
    "resourceVersionSnapshot" INTEGER,
    "resourceFingerprintSnapshot" TEXT,
    "policyKeySnapshot" TEXT NOT NULL,
    "policyVersionSnapshot" INTEGER NOT NULL,
    "stepVersionSnapshot" INTEGER NOT NULL,
    "approverRoleIdSnapshot" TEXT,
    "approverRoleOwnerKeySnapshot" TEXT,
    "permissionCodeSnapshot" TEXT,
    "authorityScopeSnapshot" JSONB,
    "requiresOnlineVerification" BOOLEAN NOT NULL DEFAULT true,
    "offlineAuthorityReference" TEXT,
    "offlineAuthorityVersion" INTEGER,
    "offlineAuthorityExpiresAt" DATETIME,
    "credentialFingerprint" TEXT,
    "signatureAlgorithm" TEXT,
    "signatureValue" TEXT,
    "signedPayloadHash" TEXT,
    "revokesDecisionId" TEXT,
    "revocationReasonCode" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "originDeviceId" TEXT,
    "originBranchId" TEXT,
    "verificationReference" TEXT,
    "verificationFailureCode" TEXT,
    "recordedByMembershipId" TEXT,
    "verifiedByMembershipId" TEXT,
    "systemPolicyKey" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "decidedAt" DATETIME NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" DATETIME,
    "rejectedAt" DATETIME,
    "invalidatedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApprovalDecision_tenantId_approvalRequestId_fkey" FOREIGN KEY ("tenantId", "approvalRequestId") REFERENCES "ApprovalRequest" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalDecision_tenantId_approvalRequestId_approvalStepId_fkey" FOREIGN KEY ("tenantId", "approvalRequestId", "approvalStepId") REFERENCES "ApprovalStep" ("tenantId", "approvalRequestId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalDecision_tenantId_decidedByMembershipId_fkey" FOREIGN KEY ("tenantId", "decidedByMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalDecision_decidedByUserId_fkey" FOREIGN KEY ("decidedByUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ApprovalDecision_tenantId_approvalRequestId_revokesDecisionId_fkey" FOREIGN KEY ("tenantId", "approvalRequestId", "revokesDecisionId") REFERENCES "ApprovalDecision" ("tenantId", "approvalRequestId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "actorUserId" TEXT,
    "actorMembershipId" TEXT,
    "actorDeviceId" TEXT,
    "actorKind" TEXT NOT NULL,
    "actorServiceKey" TEXT,
    "category" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "actionCode" TEXT NOT NULL,
    "actionName" TEXT,
    "description" TEXT,
    "reasonCode" TEXT,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "resourceVersionBefore" INTEGER,
    "resourceVersionAfter" INTEGER,
    "resourceLegalEntityId" TEXT,
    "resourceBranchId" TEXT,
    "resourceCodeSnapshot" TEXT,
    "resourceNameSnapshot" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceDocumentNumber" TEXT,
    "sourceEventId" TEXT,
    "sourceAggregateVersion" INTEGER,
    "beforeSnapshot" JSONB,
    "afterSnapshot" JSONB,
    "snapshotSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "changedFieldsSnapshot" JSONB,
    "changedFieldsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "beforeStateHash" TEXT,
    "afterStateHash" TEXT,
    "changeSetHash" TEXT,
    "hasFieldChanges" BOOLEAN NOT NULL DEFAULT false,
    "isFinancialEvent" BOOLEAN NOT NULL DEFAULT false,
    "isSecurityRelevant" BOOLEAN NOT NULL DEFAULT false,
    "containsPersonalData" BOOLEAN NOT NULL DEFAULT false,
    "containsSensitiveData" BOOLEAN NOT NULL DEFAULT false,
    "sensitivity" TEXT NOT NULL DEFAULT 'INTERNAL',
    "retentionClass" TEXT NOT NULL DEFAULT 'BUSINESS',
    "redactionPolicyKey" TEXT,
    "redactionPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "payloadRedacted" BOOLEAN NOT NULL DEFAULT true,
    "payloadOmitted" BOOLEAN NOT NULL DEFAULT false,
    "actorDisplaySnapshot" TEXT,
    "actorRoleSnapshot" TEXT,
    "actorPermissionSnapshot" TEXT,
    "authorizationPolicyKey" TEXT,
    "authorizationPolicyVersion" INTEGER,
    "authorizationDecisionReference" TEXT,
    "approvalReference" TEXT,
    "requestId" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "idempotencyKey" TEXT,
    "originNodeKey" TEXT NOT NULL,
    "originBranchId" TEXT,
    "originDeviceId" TEXT,
    "originSequence" BIGINT,
    "chainKey" TEXT NOT NULL,
    "chainSequence" BIGINT NOT NULL,
    "previousEventHash" TEXT,
    "eventHash" TEXT NOT NULL,
    "hashAlgorithm" TEXT NOT NULL DEFAULT 'SHA-256',
    "canonicalizationVersion" INTEGER NOT NULL DEFAULT 1,
    "signatureAlgorithm" TEXT,
    "signatureValue" TEXT,
    "signingKeyFingerprint" TEXT,
    "integrityVerifiedAt" DATETIME,
    "integrityVerificationReference" TEXT,
    "metadata" JSONB,
    "metadataSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReference" TEXT,
    "retentionUntil" DATETIME,
    "archivedAt" DATETIME,
    "archiveReference" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "effectiveAt" DATETIME,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuditEvent_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuditEvent_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuditEvent_tenantId_actorMembershipId_fkey" FOREIGN KEY ("tenantId", "actorMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuditEvent_tenantId_actorDeviceId_fkey" FOREIGN KEY ("tenantId", "actorDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "ownerScopeKey" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorMembershipId" TEXT,
    "subjectUserId" TEXT,
    "actorDeviceId" TEXT,
    "subjectDeviceId" TEXT,
    "actorKind" TEXT NOT NULL DEFAULT 'ANONYMOUS',
    "actorServiceKey" TEXT,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "outcome" TEXT NOT NULL,
    "detectionMethod" TEXT NOT NULL DEFAULT 'APPLICATION',
    "actionCode" TEXT NOT NULL,
    "actionName" TEXT,
    "description" TEXT,
    "reasonCode" TEXT,
    "errorCode" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "subjectType" TEXT,
    "subjectId" TEXT,
    "attemptedIdentityHash" TEXT,
    "attemptedIdentityType" TEXT,
    "authenticationMethodCode" TEXT,
    "authenticationProviderCode" TEXT,
    "sessionId" TEXT,
    "credentialId" TEXT,
    "authenticatorId" TEXT,
    "challengeId" TEXT,
    "permissionCode" TEXT,
    "roleId" TEXT,
    "policyKey" TEXT,
    "policyVersion" INTEGER,
    "authorizationScopeSnapshot" JSONB,
    "authorizationScopeVersion" INTEGER NOT NULL DEFAULT 1,
    "deviceFingerprint" TEXT,
    "devicePublicKeyFingerprint" TEXT,
    "deviceTrustReference" TEXT,
    "networkAddressHash" TEXT,
    "networkAddressMasked" TEXT,
    "networkAddressHashKeyVersion" INTEGER,
    "userAgentHash" TEXT,
    "userAgentSummary" TEXT,
    "clientApplicationCode" TEXT,
    "clientApplicationVersion" TEXT,
    "operatingSystemCode" TEXT,
    "operatingSystemVersion" TEXT,
    "requestMethod" TEXT,
    "requestRouteTemplate" TEXT,
    "responseStatusCode" INTEGER,
    "riskScore" INTEGER,
    "riskSignals" JSONB,
    "riskSignalsVersion" INTEGER NOT NULL DEFAULT 1,
    "detectionRuleKey" TEXT,
    "detectionRuleVersion" INTEGER,
    "isSuspicious" BOOLEAN NOT NULL DEFAULT false,
    "isPolicyViolation" BOOLEAN NOT NULL DEFAULT false,
    "isIntegrityViolation" BOOLEAN NOT NULL DEFAULT false,
    "requiresInvestigation" BOOLEAN NOT NULL DEFAULT false,
    "investigationReference" TEXT,
    "incidentReference" TEXT,
    "mitigationActionCode" TEXT,
    "mitigationReference" TEXT,
    "sensitivity" TEXT NOT NULL DEFAULT 'CONFIDENTIAL',
    "retentionClass" TEXT NOT NULL DEFAULT 'SECURITY',
    "payloadRedacted" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "metadataSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestId" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "originNodeKey" TEXT NOT NULL,
    "originBranchId" TEXT,
    "originDeviceId" TEXT,
    "originSequence" BIGINT,
    "chainKey" TEXT NOT NULL,
    "chainSequence" BIGINT NOT NULL,
    "previousEventHash" TEXT,
    "eventHash" TEXT NOT NULL,
    "hashAlgorithm" TEXT NOT NULL DEFAULT 'SHA-256',
    "canonicalizationVersion" INTEGER NOT NULL DEFAULT 1,
    "signatureAlgorithm" TEXT,
    "signatureValue" TEXT,
    "signingKeyFingerprint" TEXT,
    "integrityVerifiedAt" DATETIME,
    "integrityVerificationReference" TEXT,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReference" TEXT,
    "retentionUntil" DATETIME,
    "archivedAt" DATETIME,
    "archiveReference" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "detectedAt" DATETIME,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SecurityEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SecurityEvent_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SecurityEvent_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SecurityEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SecurityEvent_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SecurityEvent_tenantId_actorMembershipId_fkey" FOREIGN KEY ("tenantId", "actorMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SecurityEvent_tenantId_actorDeviceId_fkey" FOREIGN KEY ("tenantId", "actorDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "FieldChangeEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "auditEventId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "changeIndex" INTEGER NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "resourceVersionBefore" INTEGER,
    "resourceVersionAfter" INTEGER,
    "fieldPath" TEXT NOT NULL,
    "fieldKey" TEXT,
    "operation" TEXT NOT NULL,
    "valueTypeBefore" TEXT,
    "valueTypeAfter" TEXT,
    "beforeValueRedacted" JSONB,
    "afterValueRedacted" JSONB,
    "beforeValueHash" TEXT,
    "afterValueHash" TEXT,
    "valueHashAlgorithm" TEXT NOT NULL DEFAULT 'SHA-256',
    "valueChanged" BOOLEAN NOT NULL DEFAULT true,
    "isSensitiveField" BOOLEAN NOT NULL DEFAULT false,
    "isPersonalData" BOOLEAN NOT NULL DEFAULT false,
    "sensitivity" TEXT NOT NULL DEFAULT 'INTERNAL',
    "beforeValueOmitted" BOOLEAN NOT NULL DEFAULT false,
    "afterValueOmitted" BOOLEAN NOT NULL DEFAULT false,
    "redactionPolicyKey" TEXT,
    "redactionPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "changeReasonCode" TEXT,
    "changeDescription" TEXT,
    "fieldSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "valueEncodingVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceLineKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "originDeviceId" TEXT,
    "sourceEventId" TEXT,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "retentionClass" TEXT NOT NULL DEFAULT 'BUSINESS',
    "retentionUntil" DATETIME,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FieldChangeEvent_tenantId_auditEventId_fkey" FOREIGN KEY ("tenantId", "auditEventId") REFERENCES "AuditEvent" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "FieldChangeEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BusinessProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "logoMediaAssetId" TEXT,
    "displayName" TEXT NOT NULL,
    "shortName" TEXT,
    "tagline" TEXT,
    "description" TEXT,
    "aboutText" TEXT,
    "industryCode" TEXT,
    "industryLabel" TEXT,
    "websiteUrl" TEXT,
    "supportWebsiteUrl" TEXT,
    "publicEmail" TEXT,
    "publicPhone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "isPublicListed" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "verifiedAt" DATETIME,
    "publishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "BusinessProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessProfile_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessProfile_tenantId_logoMediaAssetId_fkey" FOREIGN KEY ("tenantId", "logoMediaAssetId") REFERENCES "MediaAsset" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BranchProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "logoMediaAssetId" TEXT,
    "displayName" TEXT,
    "shortName" TEXT,
    "tagline" TEXT,
    "description" TEXT,
    "aboutText" TEXT,
    "publicEmail" TEXT,
    "publicPhone" TEXT,
    "websiteUrl" TEXT,
    "locationDescription" TEXT,
    "serviceAreaDescription" TEXT,
    "openingHours" JSONB,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "isPublicListed" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "verifiedAt" DATETIME,
    "publishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "BranchProfile_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchProfile_tenantId_logoMediaAssetId_fkey" FOREIGN KEY ("tenantId", "logoMediaAssetId") REFERENCES "MediaAsset" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BusinessAddress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "businessProfileId" TEXT,
    "branchProfileId" TEXT,
    "targetType" TEXT NOT NULL,
    "addressType" TEXT NOT NULL DEFAULT 'OTHER',
    "label" TEXT,
    "recipientName" TEXT,
    "organizationName" TEXT,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "landmark" TEXT,
    "district" TEXT,
    "city" TEXT,
    "province" TEXT,
    "stateOrRegion" TEXT,
    "postalCode" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'AF',
    "latitudeE7" INTEGER,
    "longitudeE7" INTEGER,
    "deliveryInstructions" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "BusinessAddress_tenantId_legalEntityId_businessProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "businessProfileId") REFERENCES "BusinessProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessAddress_tenantId_legalEntityId_branchProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchProfileId") REFERENCES "BranchProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BusinessContact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "businessProfileId" TEXT,
    "branchProfileId" TEXT,
    "targetType" TEXT NOT NULL,
    "contactType" TEXT NOT NULL,
    "label" TEXT,
    "contactValue" TEXT NOT NULL,
    "normalizedValue" TEXT,
    "department" TEXT,
    "contactPersonName" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isPreferred" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "verificationRequestedAt" DATETIME,
    "verificationExpiresAt" DATETIME,
    "verifiedAt" DATETIME,
    "verificationRevokedAt" DATETIME,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "BusinessContact_tenantId_legalEntityId_businessProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "businessProfileId") REFERENCES "BusinessProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessContact_tenantId_legalEntityId_branchProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchProfileId") REFERENCES "BranchProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BusinessSocialLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "businessProfileId" TEXT,
    "branchProfileId" TEXT,
    "targetType" TEXT NOT NULL,
    "platformKey" TEXT NOT NULL,
    "platformName" TEXT,
    "displayLabel" TEXT,
    "username" TEXT,
    "profileUrl" TEXT NOT NULL,
    "normalizedUrl" TEXT,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "BusinessSocialLink_tenantId_legalEntityId_businessProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "businessProfileId") REFERENCES "BusinessProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessSocialLink_tenantId_legalEntityId_branchProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchProfileId") REFERENCES "BranchProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BusinessBranding" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "businessProfileId" TEXT,
    "branchProfileId" TEXT,
    "printDocumentTemplateId" TEXT,
    "targetType" TEXT NOT NULL,
    "brandingKey" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "textDirection" TEXT NOT NULL DEFAULT 'AUTO',
    "primaryColorHex" TEXT,
    "secondaryColorHex" TEXT,
    "accentColorHex" TEXT,
    "backgroundColorHex" TEXT,
    "textColorHex" TEXT,
    "fontFamily" TEXT,
    "headingFontFamily" TEXT,
    "fontScalePercent" INTEGER NOT NULL DEFAULT 100,
    "showLogo" BOOLEAN NOT NULL DEFAULT true,
    "logoPlacement" TEXT NOT NULL DEFAULT 'START',
    "headerText" TEXT,
    "footerText" TEXT,
    "invoiceFooterText" TEXT,
    "receiptFooterText" TEXT,
    "invoiceTerms" TEXT,
    "watermarkText" TEXT,
    "printPageSize" TEXT,
    "printMarginMm" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "publishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "BusinessBranding_tenantId_legalEntityId_businessProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "businessProfileId") REFERENCES "BusinessProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessBranding_tenantId_legalEntityId_branchProfileId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchProfileId") REFERENCES "BranchProfile" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BusinessBranding_tenantId_legalEntityId_printDocumentTemplateId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "printDocumentTemplateId") REFERENCES "DocumentTemplate" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "categoryId" TEXT,
    "brandId" TEXT,
    "baseUnitId" TEXT,
    "taxCategoryId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "shortName" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'STOCK_ITEM',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "hasVariants" BOOLEAN NOT NULL DEFAULT false,
    "isSellable" BOOLEAN NOT NULL DEFAULT true,
    "isPurchasable" BOOLEAN NOT NULL DEFAULT true,
    "isReturnable" BOOLEAN NOT NULL DEFAULT true,
    "trackInventory" BOOLEAN NOT NULL DEFAULT true,
    "trackLots" BOOLEAN NOT NULL DEFAULT false,
    "trackSerialNumbers" BOOLEAN NOT NULL DEFAULT false,
    "requiresExpiryDate" BOOLEAN NOT NULL DEFAULT false,
    "allowFractionalQuantity" BOOLEAN NOT NULL DEFAULT false,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "manufacturerName" TEXT,
    "manufacturerProductCode" TEXT,
    "modelName" TEXT,
    "countryOfOriginCode" TEXT,
    "defaultLocale" TEXT NOT NULL DEFAULT 'fa-AF',
    "searchKeywords" TEXT,
    "tags" JSONB,
    "localization" JSONB,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "discontinuedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Product_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Product_tenantId_categoryId_fkey" FOREIGN KEY ("tenantId", "categoryId") REFERENCES "Category" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Product_tenantId_brandId_fkey" FOREIGN KEY ("tenantId", "brandId") REFERENCES "Brand" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Product_baseUnitId_fkey" FOREIGN KEY ("baseUnitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Product_tenantId_taxCategoryId_fkey" FOREIGN KEY ("tenantId", "taxCategoryId") REFERENCES "TaxCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantKey" TEXT NOT NULL,
    "sku" TEXT,
    "skuNormalized" TEXT,
    "name" TEXT,
    "displayName" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSellable" BOOLEAN NOT NULL DEFAULT true,
    "isPurchasable" BOOLEAN NOT NULL DEFAULT true,
    "isReturnable" BOOLEAN NOT NULL DEFAULT true,
    "attributeSignature" TEXT,
    "optionSummary" TEXT,
    "manufacturerPartNumber" TEXT,
    "modelNumber" TEXT,
    "countryOfOriginCode" TEXT,
    "weightGrams" BIGINT,
    "lengthMm" INTEGER,
    "widthMm" INTEGER,
    "heightMm" INTEGER,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "discontinuedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductVariant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductVariant_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "parentCategoryId" TEXT,
    "code" TEXT NOT NULL,
    "slug" TEXT,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "hierarchyPath" TEXT,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "localization" JSONB,
    "iconKey" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Category_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Category_tenantId_parentCategoryId_fkey" FOREIGN KEY ("tenantId", "parentCategoryId") REFERENCES "Category" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slug" TEXT,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "description" TEXT,
    "manufacturerName" TEXT,
    "websiteUrl" TEXT,
    "countryCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "localization" JSONB,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "activatedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Brand_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ProductBarcode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "value" TEXT NOT NULL,
    "normalizedValue" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'OTHER',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "label" TEXT,
    "description" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isInternal" BOOLEAN NOT NULL DEFAULT false,
    "isSupplierAssigned" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT,
    "externalReference" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "ProductBarcode_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductBarcode_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductBarcode_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ProductAttribute" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "helpText" TEXT,
    "dataType" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'BOTH',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "isVariantDefining" BOOLEAN NOT NULL DEFAULT false,
    "isFilterable" BOOLEAN NOT NULL DEFAULT false,
    "isSearchable" BOOLEAN NOT NULL DEFAULT false,
    "isVisibleOnInvoice" BOOLEAN NOT NULL DEFAULT false,
    "allowMultipleValues" BOOLEAN NOT NULL DEFAULT false,
    "allowCustomOption" BOOLEAN NOT NULL DEFAULT false,
    "decimalScale" INTEGER NOT NULL DEFAULT 6,
    "minimumInteger" BIGINT,
    "maximumInteger" BIGINT,
    "minimumDecimalScaled" BIGINT,
    "maximumDecimalScaled" BIGINT,
    "minLength" INTEGER,
    "maxLength" INTEGER,
    "optionValues" JSONB,
    "validationRules" JSONB,
    "localization" JSONB,
    "displaySettings" JSONB,
    "validationSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "displaySchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "attributeGroupKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "disabledAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductAttribute_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ProductAttributeValue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "attributeId" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "valueText" TEXT,
    "valueTextNormalized" TEXT,
    "valueInteger" BIGINT,
    "valueDecimalScaled" BIGINT,
    "valueBoolean" BOOLEAN,
    "valueDate" DATETIME,
    "valueDateTime" DATETIME,
    "valueJson" JSONB,
    "selectedOptionKey" TEXT,
    "valueFingerprint" TEXT,
    "validationVersion" INTEGER NOT NULL DEFAULT 1,
    "lastValidatedAt" DATETIME,
    "validationErrorCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "effectiveFrom" DATETIME,
    "effectiveUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    CONSTRAINT "ProductAttributeValue_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductAttributeValue_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductAttributeValue_tenantId_attributeId_fkey" FOREIGN KEY ("tenantId", "attributeId") REFERENCES "ProductAttribute" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "CustomFieldDefinition" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "helpText" TEXT,
    "placeholder" TEXT,
    "dataType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "visibility" TEXT NOT NULL DEFAULT 'AUTHORIZED',
    "syncPolicy" TEXT NOT NULL DEFAULT 'AUTHORIZED_BRANCHES',
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "isUnique" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isSensitive" BOOLEAN NOT NULL DEFAULT false,
    "isSearchable" BOOLEAN NOT NULL DEFAULT false,
    "isFilterable" BOOLEAN NOT NULL DEFAULT false,
    "isSortable" BOOLEAN NOT NULL DEFAULT false,
    "isEditable" BOOLEAN NOT NULL DEFAULT true,
    "allowMultipleValues" BOOLEAN NOT NULL DEFAULT false,
    "allowEmptyValue" BOOLEAN NOT NULL DEFAULT true,
    "showInForms" BOOLEAN NOT NULL DEFAULT true,
    "showInLists" BOOLEAN NOT NULL DEFAULT false,
    "showInReports" BOOLEAN NOT NULL DEFAULT false,
    "showInPrint" BOOLEAN NOT NULL DEFAULT false,
    "readPermissionCode" TEXT,
    "writePermissionCode" TEXT,
    "defaultValueSpec" JSONB,
    "minLength" INTEGER,
    "maxLength" INTEGER,
    "minimumInteger" BIGINT,
    "maximumInteger" BIGINT,
    "minimumDecimalScaled" BIGINT,
    "maximumDecimalScaled" BIGINT,
    "decimalScale" INTEGER NOT NULL DEFAULT 6,
    "minimumDate" DATETIME,
    "maximumDate" DATETIME,
    "regexPattern" TEXT,
    "regexFlags" TEXT,
    "allowedMimeTypes" JSONB,
    "validationRules" JSONB,
    "displaySettings" JSONB,
    "localization" JSONB,
    "validationSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "displaySchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "localizationSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "fieldGroupKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "disabledAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CustomFieldDefinition_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "CustomFieldOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "optionKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "normalizedLabel" TEXT,
    "localization" JSONB,
    "displaySettings" JSONB,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "activatedAt" DATETIME,
    "disabledAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CustomFieldOption_tenantId_definitionId_fkey" FOREIGN KEY ("tenantId", "definitionId") REFERENCES "CustomFieldDefinition" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "CustomFieldValue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "occurrenceIndex" INTEGER NOT NULL DEFAULT 0,
    "selectedOptionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "valueText" TEXT,
    "valueTextNormalized" TEXT,
    "valueInteger" BIGINT,
    "valueDecimalScaled" BIGINT,
    "valueBoolean" BOOLEAN,
    "valueDate" DATETIME,
    "valueDateTime" DATETIME,
    "valueJson" JSONB,
    "valueFingerprint" TEXT,
    "sourceReference" TEXT,
    "validationVersion" INTEGER NOT NULL DEFAULT 1,
    "lastValidatedAt" DATETIME,
    "validationErrorCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "effectiveFrom" DATETIME,
    "effectiveUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "invalidatedAt" DATETIME,
    "archivedAt" DATETIME,
    CONSTRAINT "CustomFieldValue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CustomFieldValue_tenantId_definitionId_entityType_fkey" FOREIGN KEY ("tenantId", "definitionId", "entityType") REFERENCES "CustomFieldDefinition" ("tenantId", "id", "entityType") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CustomFieldValue_tenantId_definitionId_selectedOptionId_fkey" FOREIGN KEY ("tenantId", "definitionId", "selectedOptionId") REFERENCES "CustomFieldOption" ("tenantId", "definitionId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Device" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "assignedUserId" TEXT,
    "deviceCode" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'DESKTOP_WORKSTATION',
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "trustStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "installationIdHash" TEXT,
    "hardwareFingerprintHash" TEXT,
    "platform" TEXT,
    "operatingSystem" TEXT,
    "operatingSystemVersion" TEXT,
    "architecture" TEXT,
    "applicationVersion" TEXT,
    "applicationBuild" TEXT,
    "publicKeyFingerprint" TEXT,
    "activeCredentialVersion" INTEGER NOT NULL DEFAULT 0,
    "isManaged" BOOLEAN NOT NULL DEFAULT true,
    "isHub" BOOLEAN NOT NULL DEFAULT false,
    "requiresReauthentication" BOOLEAN NOT NULL DEFAULT false,
    "lastKnownPolicyVersion" INTEGER NOT NULL DEFAULT 0,
    "lastKnownRevocationVersion" INTEGER NOT NULL DEFAULT 0,
    "statusReasonCode" TEXT,
    "trustFailureCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "enrolledAt" DATETIME,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "revokedAt" DATETIME,
    "lostAt" DATETIME,
    "retiredAt" DATETIME,
    "lastSeenAt" DATETIME,
    "lastAuthenticatedAt" DATETIME,
    "lastSyncAt" DATETIME,
    "lastTrustVerifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "Device_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Device_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Device_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "EnrollmentInvitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "createdById" TEXT,
    "issuedFromDeviceId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'BRANCH',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "tokenHash" TEXT NOT NULL,
    "tokenHint" TEXT,
    "expectedDeviceKind" TEXT,
    "expectedDeviceName" TEXT,
    "invitationPurpose" TEXT,
    "invitationNote" TEXT,
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "failedAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "revokedAt" DATETIME,
    "lastAttemptAt" DATETIME,
    "revocationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EnrollmentInvitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentInvitation_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentInvitation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentInvitation_tenantId_issuedFromDeviceId_fkey" FOREIGN KEY ("tenantId", "issuedFromDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "EnrollmentRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "invitationId" TEXT NOT NULL,
    "deviceId" TEXT,
    "requestedByUserId" TEXT,
    "reviewedByUserId" TEXT,
    "requestKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedDeviceCode" TEXT,
    "requestedDeviceName" TEXT NOT NULL,
    "requestedDeviceKind" TEXT NOT NULL,
    "requestedPlatform" TEXT,
    "requestedOperatingSystem" TEXT,
    "requestedOperatingSystemVersion" TEXT,
    "requestedArchitecture" TEXT,
    "requestedApplicationVersion" TEXT,
    "installationIdHash" TEXT,
    "publicKey" TEXT NOT NULL,
    "publicKeyFingerprint" TEXT NOT NULL,
    "keyAlgorithm" TEXT NOT NULL DEFAULT 'ED25519',
    "challengeHash" TEXT,
    "proofSignature" TEXT,
    "proofAlgorithm" TEXT,
    "proofAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxProofAttempts" INTEGER NOT NULL DEFAULT 5,
    "requestIpHash" TEXT,
    "requestUserAgentHash" TEXT,
    "trustEvidenceHash" TEXT,
    "attestationFormat" TEXT,
    "attestationSummary" JSONB,
    "statusReasonCode" TEXT,
    "rejectionReasonCode" TEXT,
    "reviewNote" TEXT,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "challengedAt" DATETIME,
    "challengeExpiresAt" DATETIME,
    "proofVerifiedAt" DATETIME,
    "reviewedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "cancelledAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EnrollmentRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentRequest_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentRequest_tenantId_invitationId_fkey" FOREIGN KEY ("tenantId", "invitationId") REFERENCES "EnrollmentInvitation" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentRequest_tenantId_deviceId_fkey" FOREIGN KEY ("tenantId", "deviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "EnrollmentRequest_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DeviceCredential" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "enrollmentRequestId" TEXT,
    "credentialVersion" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'AUTHENTICATION',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "keyAlgorithm" TEXT NOT NULL DEFAULT 'ED25519',
    "publicKey" TEXT NOT NULL,
    "publicKeyFingerprint" TEXT NOT NULL,
    "certificatePem" TEXT,
    "certificateSerialNumber" TEXT,
    "certificateIssuer" TEXT,
    "attestationFormat" TEXT,
    "attestationEvidenceHash" TEXT,
    "issuerKeyId" TEXT,
    "keyUsage" JSONB,
    "proofOfPossessionVerifiedAt" DATETIME,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validFrom" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME,
    "activatedAt" DATETIME,
    "lastVerifiedAt" DATETIME,
    "lastUsedAt" DATETIME,
    "suspendedAt" DATETIME,
    "supersededAt" DATETIME,
    "revokedAt" DATETIME,
    "revocationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DeviceCredential_tenantId_deviceId_fkey" FOREIGN KEY ("tenantId", "deviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeviceCredential_tenantId_enrollmentRequestId_fkey" FOREIGN KEY ("tenantId", "enrollmentRequestId") REFERENCES "EnrollmentRequest" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DeviceRevocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "credentialId" TEXT,
    "issuedByUserId" TEXT,
    "issuedByDeviceId" TEXT,
    "scope" TEXT NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "reasonDetail" TEXT,
    "idempotencyKey" TEXT,
    "revocationSequence" INTEGER,
    "effectiveAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" DATETIME,
    "lastPublishAttemptAt" DATETIME,
    "publishAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeviceRevocation_tenantId_deviceId_fkey" FOREIGN KEY ("tenantId", "deviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeviceRevocation_tenantId_deviceId_credentialId_fkey" FOREIGN KEY ("tenantId", "deviceId", "credentialId") REFERENCES "DeviceCredential" ("tenantId", "deviceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeviceRevocation_tenantId_issuedByDeviceId_fkey" FOREIGN KEY ("tenantId", "issuedByDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DocumentTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "supersedesTemplateId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'TENANT',
    "scopeKey" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "templateFamilyKey" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "documentType" TEXT NOT NULL,
    "renderFormat" TEXT NOT NULL DEFAULT 'PDF',
    "engine" TEXT NOT NULL DEFAULT 'STRUCTURED_LAYOUT',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "locale" TEXT NOT NULL DEFAULT 'fa-AF',
    "textDirection" TEXT NOT NULL DEFAULT 'RTL',
    "paperType" TEXT NOT NULL DEFAULT 'A4',
    "paperWidthMm" INTEGER,
    "paperHeightMm" INTEGER,
    "marginTopMm" INTEGER NOT NULL DEFAULT 10,
    "marginBottomMm" INTEGER NOT NULL DEFAULT 10,
    "marginLeftMm" INTEGER NOT NULL DEFAULT 10,
    "marginRightMm" INTEGER NOT NULL DEFAULT 10,
    "printDpi" INTEGER NOT NULL DEFAULT 203,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowReprint" BOOLEAN NOT NULL DEFAULT true,
    "allowExport" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflineRendering" BOOLEAN NOT NULL DEFAULT true,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "templateBody" TEXT,
    "layoutSchema" JSONB,
    "styleSheet" TEXT,
    "headerSchema" JSONB,
    "footerSchema" JSONB,
    "variableSchema" JSONB,
    "allowedVariables" JSONB,
    "renderingSettings" JSONB,
    "printerSettings" JSONB,
    "localization" JSONB,
    "layoutSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "variableSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "renderingSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "printerSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "contentHash" TEXT,
    "styleHash" TEXT,
    "approvedContentHash" TEXT,
    "approvedLayoutHash" TEXT,
    "rendererVersion" TEXT,
    "minimumRendererVersion" TEXT,
    "logoMediaAssetId" TEXT,
    "watermarkMediaAssetId" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "approvedById" TEXT,
    "activatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "statusReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "effectiveFrom" DATETIME,
    "effectiveUntil" DATETIME,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DocumentTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentTemplate_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentTemplate_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentTemplate_tenantId_supersedesTemplateId_fkey" FOREIGN KEY ("tenantId", "supersedesTemplateId") REFERENCES "DocumentTemplate" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "mediaAssetId" TEXT,
    "attachmentKey" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MEDIA_ASSET',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "visibility" TEXT NOT NULL DEFAULT 'AUTHORIZED',
    "scanStatus" TEXT NOT NULL DEFAULT 'NOT_SCANNED',
    "fileName" TEXT NOT NULL,
    "originalFileName" TEXT,
    "displayName" TEXT,
    "fileExtension" TEXT,
    "declaredMimeType" TEXT,
    "detectedMimeType" TEXT,
    "sizeBytes" BIGINT,
    "contentSha256" TEXT,
    "externalFileReference" TEXT,
    "externalStorageProviderKey" TEXT,
    "externalStorageObjectVersion" TEXT,
    "encryptionKeyReference" TEXT,
    "encryptionVersion" INTEGER,
    "isEncrypted" BOOLEAN NOT NULL DEFAULT false,
    "isCompressed" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isTemporary" BOOLEAN NOT NULL DEFAULT false,
    "containsPersonalData" BOOLEAN NOT NULL DEFAULT false,
    "containsSensitiveData" BOOLEAN NOT NULL DEFAULT false,
    "allowDownload" BOOLEAN NOT NULL DEFAULT true,
    "allowPreview" BOOLEAN NOT NULL DEFAULT true,
    "allowPrint" BOOLEAN NOT NULL DEFAULT true,
    "requiresAccessAudit" BOOLEAN NOT NULL DEFAULT false,
    "classificationCode" TEXT,
    "retentionPolicyKey" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "metadata" JSONB,
    "metadataSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "externalReference" TEXT,
    "uploadedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "scanEngineKey" TEXT,
    "scanEngineVersion" TEXT,
    "scanResultReference" TEXT,
    "quarantineReasonCode" TEXT,
    "blockReasonCode" TEXT,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReference" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "uploadedAt" DATETIME,
    "scannedAt" DATETIME,
    "availableAt" DATETIME,
    "quarantinedAt" DATETIME,
    "blockedAt" DATETIME,
    "expiresAt" DATETIME,
    "retentionUntil" DATETIME,
    "archivedAt" DATETIME,
    "lastAccessedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Attachment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Attachment_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Attachment_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Attachment_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DocumentAttachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "attachmentId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentVersion" INTEGER,
    "linkKey" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'SUPPORTING_DOCUMENT',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "title" TEXT,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "isEvidence" BOOLEAN NOT NULL DEFAULT false,
    "isImmutableReference" BOOLEAN NOT NULL DEFAULT false,
    "documentStatusSnapshot" TEXT,
    "documentNumberSnapshot" TEXT,
    "attachmentHashSnapshot" TEXT,
    "attachmentVersionSnapshot" INTEGER,
    "accessPolicyKey" TEXT,
    "accessPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "linkedById" TEXT,
    "revokedById" TEXT,
    "supersededById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "linkedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" DATETIME,
    "revokedAt" DATETIME,
    "archivedAt" DATETIME,
    "revocationReasonCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DocumentAttachment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentAttachment_tenantId_attachmentId_fkey" FOREIGN KEY ("tenantId", "attachmentId") REFERENCES "Attachment" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PrintJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "documentTemplateId" TEXT,
    "salesInvoiceId" TEXT,
    "purchaseInvoiceId" TEXT,
    "printerDeviceId" TEXT,
    "reprintOfJobId" TEXT,
    "jobKey" TEXT NOT NULL,
    "jobNumber" TEXT,
    "type" TEXT NOT NULL DEFAULT 'PRINT',
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "documentType" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentVersion" INTEGER,
    "documentNumberSnapshot" TEXT,
    "documentStatusSnapshot" TEXT,
    "documentContentHash" TEXT,
    "documentSnapshotHash" TEXT,
    "templateKeySnapshot" TEXT,
    "templateRevisionSnapshot" INTEGER,
    "templateContentHashSnapshot" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'fa-AF',
    "textDirection" TEXT NOT NULL DEFAULT 'RTL',
    "renderFormat" TEXT NOT NULL DEFAULT 'PDF',
    "paperType" TEXT NOT NULL DEFAULT 'A4',
    "printerKey" TEXT,
    "printerNameSnapshot" TEXT,
    "printerEndpointAlias" TEXT,
    "rendererVersion" TEXT,
    "rendererSettingsSnapshot" JSONB,
    "printerSettingsSnapshot" JSONB,
    "requestedCopies" INTEGER NOT NULL DEFAULT 1,
    "completedCopies" INTEGER NOT NULL DEFAULT 0,
    "totalAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "maximumAttemptCount" INTEGER NOT NULL DEFAULT 5,
    "allowRetry" BOOLEAN NOT NULL DEFAULT true,
    "requiresOnlineRendering" BOOLEAN NOT NULL DEFAULT false,
    "isOfflineSpool" BOOLEAN NOT NULL DEFAULT false,
    "spoolReference" TEXT,
    "spoolContentHash" TEXT,
    "renderedArtifactReference" TEXT,
    "renderedArtifactHash" TEXT,
    "renderedSizeBytes" BIGINT,
    "spoolEncryptionKeyReference" TEXT,
    "spoolEncryptionVersion" INTEGER,
    "isSpoolEncrypted" BOOLEAN NOT NULL DEFAULT false,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "cancelledById" TEXT,
    "originDeviceId" TEXT,
    "originNodeKey" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "approvalReference" TEXT,
    "lastErrorCode" TEXT,
    "lastErrorDetail" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "queuedAt" DATETIME,
    "renderingStartedAt" DATETIME,
    "renderedAt" DATETIME,
    "spoolCreatedAt" DATETIME,
    "printingStartedAt" DATETIME,
    "firstAttemptAt" DATETIME,
    "lastAttemptAt" DATETIME,
    "nextRetryAt" DATETIME,
    "completedAt" DATETIME,
    "failedAt" DATETIME,
    "blockedAt" DATETIME,
    "cancelledAt" DATETIME,
    "expiresAt" DATETIME,
    "spoolRetentionUntil" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PrintJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_documentTemplateId_fkey" FOREIGN KEY ("tenantId", "documentTemplateId") REFERENCES "DocumentTemplate" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_legalEntityId_branchId_salesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_legalEntityId_branchId_purchaseInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId") REFERENCES "PurchaseInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_printerDeviceId_fkey" FOREIGN KEY ("tenantId", "printerDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PrintJob_tenantId_reprintOfJobId_fkey" FOREIGN KEY ("tenantId", "reprintOfJobId") REFERENCES "PrintJob" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DocumentPrintHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "printJobId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "confirmationLevel" TEXT NOT NULL DEFAULT 'NONE',
    "printerKey" TEXT,
    "printerNameSnapshot" TEXT,
    "printerDeviceId" TEXT,
    "originDeviceId" TEXT,
    "documentTypeSnapshot" TEXT NOT NULL,
    "documentIdSnapshot" TEXT NOT NULL,
    "documentVersionSnapshot" INTEGER,
    "documentContentHashSnapshot" TEXT,
    "templateKeySnapshot" TEXT,
    "templateRevisionSnapshot" INTEGER,
    "templateContentHashSnapshot" TEXT,
    "renderFormatSnapshot" TEXT NOT NULL,
    "localeSnapshot" TEXT NOT NULL,
    "requestedCopies" INTEGER NOT NULL DEFAULT 1,
    "acceptedCopies" INTEGER NOT NULL DEFAULT 0,
    "reportedPrintedCopies" INTEGER NOT NULL DEFAULT 0,
    "spoolReference" TEXT,
    "spoolContentHash" TEXT,
    "renderedArtifactHash" TEXT,
    "transportReference" TEXT,
    "printerJobReference" TEXT,
    "printerResponseCode" TEXT,
    "printerResponseHash" TEXT,
    "confirmationReference" TEXT,
    "isOfflineAttempt" BOOLEAN NOT NULL DEFAULT false,
    "isReprintAttempt" BOOLEAN NOT NULL DEFAULT false,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "errorCode" TEXT,
    "errorDetail" TEXT,
    "requestedById" TEXT,
    "dispatchedById" TEXT,
    "confirmedById" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchStartedAt" DATETIME,
    "dispatchedAt" DATETIME,
    "acknowledgedAt" DATETIME,
    "reportedCompletedAt" DATETIME,
    "operatorConfirmedAt" DATETIME,
    "failedAt" DATETIME,
    "timedOutAt" DATETIME,
    "cancelledAt" DATETIME,
    CONSTRAINT "DocumentPrintHistory_tenantId_printJobId_fkey" FOREIGN KEY ("tenantId", "printJobId") REFERENCES "PrintJob" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "parentCategoryId" TEXT,
    "defaultLedgerAccountId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'OPERATING',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isTaxDeductibleByDefault" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresReceipt" BOOLEAN NOT NULL DEFAULT false,
    "requiresPayee" BOOLEAN NOT NULL DEFAULT false,
    "allowEmployeeClaims" BOOLEAN NOT NULL DEFAULT true,
    "allowDirectPayments" BOOLEAN NOT NULL DEFAULT true,
    "allowPayables" BOOLEAN NOT NULL DEFAULT true,
    "requiresCostCenter" BOOLEAN NOT NULL DEFAULT false,
    "requiresProjectReference" BOOLEAN NOT NULL DEFAULT false,
    "approvalPolicyKey" TEXT,
    "categoryGroupKey" TEXT,
    "categoryPath" TEXT,
    "hierarchyDepth" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "defaultTaxCategoryCode" TEXT,
    "defaultTaxTreatmentCode" TEXT,
    "localization" JSONB,
    "validationSettings" JSONB,
    "displaySettings" JSONB,
    "validationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "displaySettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExpenseCategory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseCategory_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseCategory_tenantId_parentCategoryId_fkey" FOREIGN KEY ("tenantId", "parentCategoryId") REFERENCES "ExpenseCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseCategory_tenantId_legalEntityId_defaultLedgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "defaultLedgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "defaultCategoryId" TEXT,
    "payeePartyId" TEXT,
    "expenseCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "settlementType" TEXT NOT NULL DEFAULT 'IMMEDIATE_PAYMENT',
    "settlementStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "paymentResponsibility" TEXT NOT NULL DEFAULT 'COMPANY',
    "currencyMode" TEXT NOT NULL DEFAULT 'SINGLE_CURRENCY',
    "primaryCurrencyCode" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "businessPurpose" TEXT,
    "internalNotes" TEXT,
    "supplierInvoiceNumber" TEXT,
    "supplierInvoiceDate" DATETIME,
    "supplierReference" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "payeeCodeSnapshot" TEXT,
    "payeeNameSnapshot" TEXT,
    "payeeAddressSnapshot" JSONB,
    "payeeTaxIdSnapshot" TEXT,
    "payeeContactSnapshot" JSONB,
    "employeeId" TEXT,
    "employeeNameSnapshot" TEXT,
    "employeeClaimReference" TEXT,
    "departmentKey" TEXT,
    "costCenterKey" TEXT,
    "projectKey" TEXT,
    "expenseDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountingDate" DATETIME,
    "dueDate" DATETIME,
    "servicePeriodStart" DATETIME,
    "servicePeriodEnd" DATETIME,
    "paymentTermsSnapshot" JSONB,
    "currencyTotalsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "withholdingSummarySnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresReceipt" BOOLEAN NOT NULL DEFAULT false,
    "requiresPayment" BOOLEAN NOT NULL DEFAULT true,
    "isReimbursable" BOOLEAN NOT NULL DEFAULT false,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "isTaxDeductible" BOOLEAN NOT NULL DEFAULT false,
    "hasRecoverableTax" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialPayment" BOOLEAN NOT NULL DEFAULT true,
    "allowMultipleCurrencies" BOOLEAN NOT NULL DEFAULT false,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "approvedLineCount" INTEGER NOT NULL DEFAULT 0,
    "postedLineCount" INTEGER NOT NULL DEFAULT 0,
    "currencyCount" INTEGER NOT NULL DEFAULT 0,
    "attachmentCount" INTEGER NOT NULL DEFAULT 0,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "accountingPeriodId" TEXT,
    "journalPostingReference" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "voidedById" TEXT,
    "cancelledById" TEXT,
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
    "firstPaymentAt" DATETIME,
    "lastPaymentAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Expense_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Expense_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Expense_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Expense_tenantId_defaultCategoryId_fkey" FOREIGN KEY ("tenantId", "defaultCategoryId") REFERENCES "ExpenseCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Expense_tenantId_payeePartyId_fkey" FOREIGN KEY ("tenantId", "payeePartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Expense_primaryCurrencyCode_fkey" FOREIGN KEY ("primaryCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ExpenseLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "ledgerAccountId" TEXT,
    "productId" TEXT,
    "productVariantId" TEXT,
    "unitId" TEXT,
    "unitOwnerKey" TEXT,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "description" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "internalNotes" TEXT,
    "categoryCodeSnapshot" TEXT,
    "categoryNameSnapshot" TEXT,
    "ledgerAccountCodeSnapshot" TEXT,
    "ledgerAccountNameSnapshot" TEXT,
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT,
    "variantKeySnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "quantityScaled" BIGINT NOT NULL DEFAULT 1000000,
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "grossAmountMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "recoverableTaxMinor" BIGINT NOT NULL DEFAULT 0,
    "nonRecoverableTaxMinor" BIGINT NOT NULL DEFAULT 0,
    "withholdingAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "additionalChargeMinor" BIGINT NOT NULL DEFAULT 0,
    "roundingAdjustmentMinor" BIGINT NOT NULL DEFAULT 0,
    "lineTotalMinor" BIGINT NOT NULL,
    "isTaxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "isTaxDeductible" BOOLEAN NOT NULL DEFAULT false,
    "isReimbursable" BOOLEAN NOT NULL DEFAULT false,
    "taxCategoryCodeSnapshot" TEXT,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateNumeratorSnapshot" BIGINT,
    "taxRateDenominatorSnapshot" BIGINT,
    "taxCalculationSnapshot" JSONB,
    "withholdingCalculationSnapshot" JSONB,
    "discountSnapshot" JSONB,
    "costCenterKey" TEXT,
    "projectKey" TEXT,
    "departmentKey" TEXT,
    "allocationReference" TEXT,
    "receiptReference" TEXT,
    "supplierLineReference" TEXT,
    "servicePeriodStart" DATETIME,
    "servicePeriodEnd" DATETIME,
    "paymentResponsibility" TEXT NOT NULL DEFAULT 'COMPANY',
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresReceipt" BOOLEAN NOT NULL DEFAULT false,
    "sourceEventId" TEXT,
    "sourceLineReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExpenseLine_tenantId_legalEntityId_branchId_expenseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "expenseId") REFERENCES "Expense" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseLine_tenantId_categoryId_fkey" FOREIGN KEY ("tenantId", "categoryId") REFERENCES "ExpenseCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseLine_tenantId_legalEntityId_ledgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "ledgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExpenseLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT,
    "usernameNormalized" TEXT,
    "email" TEXT,
    "emailNormalized" TEXT,
    "phoneE164" TEXT,
    "emailVerifiedAt" DATETIME,
    "phoneVerifiedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'INVITED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "lastLoginAt" DATETIME,
    "lastActiveAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "disabledAt" DATETIME,
    "anonymizedAt" DATETIME
);

-- CreateTable
CREATE TABLE "UserCredential" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "hashAlgorithm" TEXT NOT NULL DEFAULT 'ARGON2ID',
    "hashParameters" JSONB,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "credentialVersion" INTEGER NOT NULL DEFAULT 1,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "failedAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "passwordSetAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "passwordChangedAt" DATETIME,
    "passwordExpiresAt" DATETIME,
    "passwordRehashRequiredAt" DATETIME,
    "lockedUntil" DATETIME,
    "lastVerifiedAt" DATETIME,
    "lastFailedAt" DATETIME,
    "revokedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserMembership" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "memberCode" TEXT,
    "displayAlias" TEXT,
    "status" TEXT NOT NULL DEFAULT 'INVITED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "invitedById" TEXT,
    "approvedById" TEXT,
    "revokedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "invitedAt" DATETIME,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "revokedAt" DATETIME,
    "leftAt" DATETIME,
    "expiresAt" DATETIME,
    "statusReasonCode" TEXT,
    "statusNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserMembership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserMembership_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserMembership_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserMembership_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserMembership_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserMembership_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "membershipId" TEXT,
    "employeeCode" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "legalName" TEXT,
    "preferredName" TEXT,
    "workEmail" TEXT,
    "workPhoneE164" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "hiredAt" DATETIME,
    "lastWorkingAt" DATETIME,
    "terminatedAt" DATETIME,
    "terminationReasonCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "Employee_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employee_tenantId_membershipId_fkey" FOREIGN KEY ("tenantId", "membershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employee_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employee_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employee_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Employment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "employmentCode" TEXT,
    "employmentType" TEXT NOT NULL DEFAULT 'FULL_TIME',
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "jobTitle" TEXT,
    "departmentCode" TEXT,
    "departmentName" TEXT,
    "positionCode" TEXT,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveTo" DATETIME,
    "probationEndsAt" DATETIME,
    "confirmedAt" DATETIME,
    "suspendedAt" DATETIME,
    "terminatedAt" DATETIME,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isManager" BOOLEAN NOT NULL DEFAULT false,
    "contractReference" TEXT,
    "terminationReasonCode" TEXT,
    "statusReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "Employment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employment_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employment_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employment_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employment_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Employment_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BackupManifest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "parentBackupManifestId" TEXT,
    "syncCheckpointId" TEXT,
    "backupKey" TEXT NOT NULL,
    "backupSequence" BIGINT NOT NULL,
    "databaseEngine" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "verificationStatus" TEXT NOT NULL DEFAULT 'NOT_VERIFIED',
    "sourceInstanceId" TEXT NOT NULL,
    "sourceDatabaseIdentityHash" TEXT NOT NULL,
    "sourceDatabaseNameHash" TEXT,
    "sourceNodeKey" TEXT NOT NULL,
    "sourceDeviceId" TEXT,
    "sourceBranchId" TEXT,
    "sourceApplicationVersion" TEXT NOT NULL,
    "sourceSchemaVersion" INTEGER NOT NULL,
    "sourcePrismaMigrationHash" TEXT,
    "sourceSchemaFingerprint" TEXT,
    "sourceDatabaseVersion" TEXT,
    "sourceDatabasePageSize" INTEGER,
    "sourceDatabaseSizeBytes" BIGINT,
    "sourceDatabaseIntegrityHash" TEXT,
    "sourceEventWatermark" TEXT,
    "sourceSyncSequence" BIGINT,
    "sourceJournalWatermark" TEXT,
    "sourceStockWatermark" TEXT,
    "sourceCheckpointHash" TEXT,
    "parentBackupContentHash" TEXT,
    "backupChainDepth" INTEGER NOT NULL DEFAULT 0,
    "storageType" TEXT NOT NULL,
    "storageProviderKey" TEXT,
    "storageObjectReference" TEXT,
    "storageObjectVersion" TEXT,
    "backupFileName" TEXT,
    "backupFileExtension" TEXT,
    "artifactSizeBytes" BIGINT,
    "artifactContentSha256" TEXT,
    "artifactCiphertextSha256" TEXT,
    "artifactManifestHash" TEXT,
    "backupChainHash" TEXT,
    "encryptionAlgorithm" TEXT,
    "encryptionKeyReference" TEXT,
    "encryptionKeyVersion" INTEGER,
    "encryptionNonceReference" TEXT,
    "encryptionMetadata" JSONB,
    "encryptionMetadataVersion" INTEGER NOT NULL DEFAULT 1,
    "isEncrypted" BOOLEAN NOT NULL DEFAULT true,
    "isCompressed" BOOLEAN NOT NULL DEFAULT false,
    "compressionAlgorithm" TEXT,
    "compressionLevel" INTEGER,
    "requiresParentBackup" BOOLEAN NOT NULL DEFAULT false,
    "isConsistentSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "databaseIntegrityVerified" BOOLEAN NOT NULL DEFAULT false,
    "artifactIntegrityVerified" BOOLEAN NOT NULL DEFAULT false,
    "chainIntegrityVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedSchemaVersion" INTEGER,
    "verifiedApplicationVersion" TEXT,
    "verificationMethod" TEXT,
    "verificationReference" TEXT,
    "verificationReport" JSONB,
    "verificationReportVersion" INTEGER NOT NULL DEFAULT 1,
    "backupSettingsSnapshot" JSONB,
    "backupSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "description" TEXT,
    "reasonCode" TEXT,
    "internalNotes" TEXT,
    "errorCode" TEXT,
    "errorDetail" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "requestedById" TEXT,
    "verifiedById" TEXT,
    "createdById" TEXT,
    "originDeviceId" TEXT,
    "retentionPolicyKey" TEXT,
    "retentionUntil" DATETIME,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReference" TEXT,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "isRestoreSafetyBackup" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "manifestSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "snapshotStartedAt" DATETIME,
    "snapshotCompletedAt" DATETIME,
    "storageStartedAt" DATETIME,
    "storedAt" DATETIME,
    "verificationStartedAt" DATETIME,
    "verifiedAt" DATETIME,
    "failedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastIntegrityCheckAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BackupManifest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackupManifest_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackupManifest_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackupManifest_tenantId_sourceDeviceId_fkey" FOREIGN KEY ("tenantId", "sourceDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackupManifest_tenantId_parentBackupManifestId_fkey" FOREIGN KEY ("tenantId", "parentBackupManifestId") REFERENCES "BackupManifest" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackupManifest_tenantId_syncCheckpointId_fkey" FOREIGN KEY ("tenantId", "syncCheckpointId") REFERENCES "SyncCheckpoint" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "RestoreOperation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "sourceBackupManifestId" TEXT NOT NULL,
    "safetyBackupManifestId" TEXT,
    "recoverySyncCheckpointId" TEXT,
    "requestedByMembershipId" TEXT NOT NULL,
    "restoreKey" TEXT NOT NULL,
    "restoreNumber" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'VERIFY_ONLY',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "identityPolicy" TEXT NOT NULL DEFAULT 'DISCONNECT_UNTIL_REENROLLED',
    "verificationStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "targetInstanceId" TEXT NOT NULL,
    "targetDatabaseIdentityHash" TEXT NOT NULL,
    "expectedTargetDatabaseIdentityHash" TEXT,
    "expectedTargetSchemaVersion" INTEGER,
    "targetNodeKey" TEXT NOT NULL,
    "targetDeviceId" TEXT,
    "targetBranchId" TEXT,
    "targetDatabaseEngine" TEXT NOT NULL,
    "targetApplicationVersion" TEXT,
    "targetDatabaseVersion" TEXT,
    "targetStorageReference" TEXT,
    "resultingInstanceId" TEXT,
    "resultingDatabaseIdentityHash" TEXT,
    "sourceBackupContentHashSnapshot" TEXT,
    "sourceBackupManifestHashSnapshot" TEXT,
    "sourceBackupChainHashSnapshot" TEXT,
    "sourceBackupSchemaVersionSnapshot" INTEGER,
    "sourceBackupInstanceIdSnapshot" TEXT,
    "sourceBackupDatabaseIdentityHashSnapshot" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "requiresExclusiveAccess" BOOLEAN NOT NULL DEFAULT true,
    "requiresSafetyBackup" BOOLEAN NOT NULL DEFAULT true,
    "requiresBackupVerification" BOOLEAN NOT NULL DEFAULT true,
    "requiresSchemaCompatibilityCheck" BOOLEAN NOT NULL DEFAULT true,
    "requiresIdentityVerification" BOOLEAN NOT NULL DEFAULT true,
    "requiresSyncSuspension" BOOLEAN NOT NULL DEFAULT true,
    "requiresDeviceReenrollment" BOOLEAN NOT NULL DEFAULT true,
    "requiresPostRestoreReconciliation" BOOLEAN NOT NULL DEFAULT true,
    "allowOverwriteExisting" BOOLEAN NOT NULL DEFAULT false,
    "allowRestoreToNewInstance" BOOLEAN NOT NULL DEFAULT false,
    "targetIdentityVerified" BOOLEAN NOT NULL DEFAULT false,
    "sourceBackupVerified" BOOLEAN NOT NULL DEFAULT false,
    "schemaCompatibilityVerified" BOOLEAN NOT NULL DEFAULT false,
    "backupChainVerified" BOOLEAN NOT NULL DEFAULT false,
    "exclusiveAccessAcquired" BOOLEAN NOT NULL DEFAULT false,
    "syncSuspended" BOOLEAN NOT NULL DEFAULT false,
    "safetyBackupVerified" BOOLEAN NOT NULL DEFAULT false,
    "databaseIntegrityVerified" BOOLEAN NOT NULL DEFAULT false,
    "financialIntegrityVerified" BOOLEAN NOT NULL DEFAULT false,
    "stockIntegrityVerified" BOOLEAN NOT NULL DEFAULT false,
    "syncIdentityRotated" BOOLEAN NOT NULL DEFAULT false,
    "syncReenrollmentCompleted" BOOLEAN NOT NULL DEFAULT false,
    "restoreSettingsSnapshot" JSONB,
    "restoreSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "verificationReport" JSONB,
    "verificationReportVersion" INTEGER NOT NULL DEFAULT 1,
    "reconciliationReport" JSONB,
    "reconciliationReportVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceEventWatermarkSnapshot" TEXT,
    "restoredEventWatermark" TEXT,
    "restoredJournalWatermark" TEXT,
    "restoredStockWatermark" TEXT,
    "recoveryCheckpointHash" TEXT,
    "reasonCode" TEXT NOT NULL,
    "description" TEXT,
    "internalNotes" TEXT,
    "explicitAuthorizationReference" TEXT,
    "approvalReference" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "startedById" TEXT,
    "completedById" TEXT,
    "rolledBackById" TEXT,
    "originDeviceId" TEXT,
    "rejectionReasonCode" TEXT,
    "failureReasonCode" TEXT,
    "failureDetail" TEXT,
    "cancellationReasonCode" TEXT,
    "rollbackReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "validationStartedAt" DATETIME,
    "validationCompletedAt" DATETIME,
    "exclusiveAccessAcquiredAt" DATETIME,
    "syncSuspendedAt" DATETIME,
    "safetyBackupCompletedAt" DATETIME,
    "restoreStartedAt" DATETIME,
    "restoreCompletedAt" DATETIME,
    "verificationStartedAt" DATETIME,
    "verificationCompletedAt" DATETIME,
    "reconciliationCompletedAt" DATETIME,
    "syncReinitializedAt" DATETIME,
    "completedAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "rolledBackAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RestoreOperation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_tenantId_sourceBackupManifestId_fkey" FOREIGN KEY ("tenantId", "sourceBackupManifestId") REFERENCES "BackupManifest" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_tenantId_safetyBackupManifestId_fkey" FOREIGN KEY ("tenantId", "safetyBackupManifestId") REFERENCES "BackupManifest" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_tenantId_recoverySyncCheckpointId_fkey" FOREIGN KEY ("tenantId", "recoverySyncCheckpointId") REFERENCES "SyncCheckpoint" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_tenantId_requestedByMembershipId_fkey" FOREIGN KEY ("tenantId", "requestedByMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RestoreOperation_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BackgroundJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "ownerScopeKey" TEXT NOT NULL,
    "parentJobId" TEXT,
    "jobKey" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "trigger" TEXT NOT NULL DEFAULT 'SYSTEM',
    "queueKey" TEXT NOT NULL DEFAULT 'DEFAULT',
    "workerTypeKey" TEXT,
    "name" TEXT,
    "description" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "payload" JSONB,
    "payloadSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "payloadHash" TEXT,
    "result" JSONB,
    "resultSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "resultHash" TEXT,
    "progressCurrent" BIGINT NOT NULL DEFAULT 0,
    "progressTotal" BIGINT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maximumAttemptCount" INTEGER NOT NULL DEFAULT 5,
    "retryBaseDelaySeconds" INTEGER NOT NULL DEFAULT 30,
    "retryMaximumDelaySeconds" INTEGER NOT NULL DEFAULT 3600,
    "retryBackoffMultiplier" INTEGER NOT NULL DEFAULT 2,
    "retryJitterEnabled" BOOLEAN NOT NULL DEFAULT true,
    "timeoutSeconds" INTEGER,
    "leaseDurationSeconds" INTEGER NOT NULL DEFAULT 300,
    "scheduledAt" DATETIME,
    "availableAt" DATETIME,
    "dependencyCount" INTEGER NOT NULL DEFAULT 0,
    "completedDependencyCount" INTEGER NOT NULL DEFAULT 0,
    "dependencyReferences" JSONB,
    "dependencySchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requiresOnlineAccess" BOOLEAN NOT NULL DEFAULT false,
    "requiresExclusiveExecution" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "isFinancialJob" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowManualRetry" BOOLEAN NOT NULL DEFAULT true,
    "allowAutomaticRetry" BOOLEAN NOT NULL DEFAULT true,
    "workerNodeKey" TEXT,
    "workerDeviceId" TEXT,
    "leaseTokenHash" TEXT,
    "leaseOwnerKey" TEXT,
    "leaseVersion" INTEGER NOT NULL DEFAULT 0,
    "leaseAcquiredAt" DATETIME,
    "leaseExpiresAt" DATETIME,
    "lastHeartbeatAt" DATETIME,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "originNodeKey" TEXT,
    "originDeviceId" TEXT,
    "lastErrorCode" TEXT,
    "lastErrorClass" TEXT,
    "lastErrorDetail" TEXT,
    "cancellationReasonCode" TEXT,
    "deadLetterReasonCode" TEXT,
    "createdById" TEXT,
    "cancelledById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "queuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstStartedAt" DATETIME,
    "lastStartedAt" DATETIME,
    "nextRetryAt" DATETIME,
    "completedAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "deadLetteredAt" DATETIME,
    "lastAttemptFinishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BackgroundJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackgroundJob_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BackgroundJob_ownerScopeKey_parentJobId_fkey" FOREIGN KEY ("ownerScopeKey", "parentJobId") REFERENCES "BackgroundJob" ("ownerScopeKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "JobAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerScopeKey" TEXT NOT NULL,
    "backgroundJobId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STARTED',
    "workerNodeKey" TEXT NOT NULL,
    "workerDeviceId" TEXT,
    "workerInstanceKey" TEXT,
    "workerVersion" TEXT,
    "leaseVersion" INTEGER NOT NULL,
    "leaseTokenHash" TEXT,
    "executionTokenHash" TEXT,
    "executionReference" TEXT,
    "inputPayloadHash" TEXT,
    "outputResultHash" TEXT,
    "progressCurrent" BIGINT NOT NULL DEFAULT 0,
    "progressTotal" BIGINT,
    "processedItemCount" BIGINT NOT NULL DEFAULT 0,
    "succeededItemCount" BIGINT NOT NULL DEFAULT 0,
    "failedItemCount" BIGINT NOT NULL DEFAULT 0,
    "resultSummary" JSONB,
    "resultSummaryVersion" INTEGER NOT NULL DEFAULT 1,
    "failureClass" TEXT,
    "errorCode" TEXT,
    "errorDetail" TEXT,
    "retryable" BOOLEAN NOT NULL DEFAULT false,
    "retryDelaySeconds" INTEGER,
    "timeoutSeconds" INTEGER,
    "cancellationRequested" BOOLEAN NOT NULL DEFAULT false,
    "cancellationReasonCode" TEXT,
    "sourceEventId" TEXT,
    "correlationId" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastHeartbeatAt" DATETIME,
    "leaseExpiresAt" DATETIME,
    "finishedAt" DATETIME,
    "failedAt" DATETIME,
    "timedOutAt" DATETIME,
    "abortedAt" DATETIME,
    "leaseLostAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JobAttempt_ownerScopeKey_backgroundJobId_fkey" FOREIGN KEY ("ownerScopeKey", "backgroundJobId") REFERENCES "BackgroundJob" ("ownerScopeKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "ownerUserId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "productId" TEXT,
    "productVariantId" TEXT,
    "ownershipScope" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'PENDING_UPLOAD',
    "scanStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "originalFileName" TEXT,
    "displayName" TEXT,
    "description" TEXT,
    "caption" TEXT,
    "altText" TEXT,
    "mimeType" TEXT,
    "fileExtension" TEXT,
    "sizeBytes" BIGINT,
    "sha256" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" BIGINT,
    "frameCount" INTEGER,
    "hasAlphaChannel" BOOLEAN,
    "orientationNormalized" BOOLEAN NOT NULL DEFAULT false,
    "metadataStripped" BOOLEAN NOT NULL DEFAULT false,
    "contentRevision" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "scanCompletedAt" DATETIME,
    "scanFailureCode" TEXT,
    "processedAt" DATETIME,
    "lastIntegrityCheckedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    "deletedAt" DATETIME,
    "purgeAfter" DATETIME,
    CONSTRAINT "MediaAsset_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaAsset_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "MediaVariant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mediaAssetId" TEXT NOT NULL,
    "createdById" TEXT,
    "originDeviceId" TEXT,
    "variantKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "mimeType" TEXT,
    "fileExtension" TEXT,
    "codec" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "sizeBytes" BIGINT,
    "sha256" TEXT,
    "quality" INTEGER,
    "transformSpec" JSONB,
    "sourceRevision" INTEGER NOT NULL DEFAULT 1,
    "recipeVersion" INTEGER NOT NULL DEFAULT 1,
    "processorVersion" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "processingStartedAt" DATETIME,
    "processedAt" DATETIME,
    "lastAttemptAt" DATETIME,
    CONSTRAINT "MediaVariant_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaVariant_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaVariant_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "MediaStorageLocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT,
    "mediaAssetId" TEXT NOT NULL,
    "mediaVariantId" TEXT,
    "deviceId" TEXT,
    "createdById" TEXT,
    "backend" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "locatorKey" TEXT NOT NULL,
    "storageNamespace" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageRegion" TEXT,
    "bucketName" TEXT,
    "contentRevision" INTEGER NOT NULL DEFAULT 1,
    "contentSha256" TEXT,
    "sizeBytes" BIGINT,
    "storageEtag" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isEncrypted" BOOLEAN NOT NULL DEFAULT false,
    "encryptionKeyRef" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastErrorCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "availableAt" DATETIME,
    "lastVerifiedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "lastAccessedAt" DATETIME,
    "deletedAt" DATETIME,
    CONSTRAINT "MediaStorageLocation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaStorageLocation_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaStorageLocation_mediaVariantId_fkey" FOREIGN KEY ("mediaVariantId") REFERENCES "MediaVariant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaStorageLocation_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "MediaStorageLocation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "notificationKey" TEXT,
    "idempotencyKey" TEXT,
    "type" TEXT NOT NULL DEFAULT 'GENERAL',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "body" TEXT,
    "summary" TEXT,
    "locale" TEXT,
    "templateKey" TEXT,
    "templateVersion" INTEGER,
    "payload" JSONB,
    "payloadSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "sourceModule" TEXT,
    "sourceEventId" TEXT,
    "sourceAggregateType" TEXT,
    "sourceAggregateId" TEXT,
    "sourceAggregateVersion" INTEGER,
    "actionType" TEXT,
    "actionTargetType" TEXT,
    "actionTargetId" TEXT,
    "actionRoute" TEXT,
    "isSensitive" BOOLEAN NOT NULL DEFAULT false,
    "requiresAcknowledgement" BOOLEAN NOT NULL DEFAULT false,
    "allowExternalDelivery" BOOLEAN NOT NULL DEFAULT false,
    "scheduledAt" DATETIME,
    "publishedAt" DATETIME,
    "expiresAt" DATETIME,
    "cancelledAt" DATETIME,
    "archivedAt" DATETIME,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Notification_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Notification_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Notification_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "NotificationRecipient" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "membershipId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "isMuted" BOOLEAN NOT NULL DEFAULT false,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "requiresAcknowledgement" BOOLEAN NOT NULL DEFAULT false,
    "deliveredAt" DATETIME,
    "firstSeenAt" DATETIME,
    "readAt" DATETIME,
    "acknowledgedAt" DATETIME,
    "dismissedAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "expiresAt" DATETIME,
    "lastDeliveryAttemptAt" DATETIME,
    "deliveryAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "failureReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NotificationRecipient_tenantId_notificationId_fkey" FOREIGN KEY ("tenantId", "notificationId") REFERENCES "Notification" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "NotificationRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "NotificationRecipient_tenantId_membershipId_fkey" FOREIGN KEY ("tenantId", "membershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "notificationType" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "allowLowPriority" BOOLEAN NOT NULL DEFAULT true,
    "allowNormalPriority" BOOLEAN NOT NULL DEFAULT true,
    "allowHighPriority" BOOLEAN NOT NULL DEFAULT true,
    "allowCriticalPriority" BOOLEAN NOT NULL DEFAULT true,
    "muteUntil" DATETIME,
    "quietHoursEnabled" BOOLEAN NOT NULL DEFAULT false,
    "quietHoursStartMinute" INTEGER,
    "quietHoursEndMinute" INTEGER,
    "quietHoursTimeZone" TEXT,
    "digestEnabled" BOOLEAN NOT NULL DEFAULT false,
    "digestIntervalMinutes" INTEGER,
    "digestTimeZone" TEXT,
    "allowSensitiveContent" BOOLEAN NOT NULL DEFAULT false,
    "showPreview" BOOLEAN NOT NULL DEFAULT true,
    "playSound" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NotificationPreference_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "NotificationDeliveryAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "idempotencyKey" TEXT,
    "providerKey" TEXT,
    "providerMessageId" TEXT,
    "providerRequestId" TEXT,
    "destinationHash" TEXT,
    "destinationHint" TEXT,
    "errorType" TEXT,
    "errorCode" TEXT,
    "errorMessageSafe" TEXT,
    "responseStatusCode" INTEGER,
    "retryable" BOOLEAN NOT NULL DEFAULT false,
    "scheduledAt" DATETIME,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "deliveredAt" DATETIME,
    "nextRetryAt" DATETIME,
    "expiresAt" DATETIME,
    "durationMs" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "NotificationDeliveryAttempt_tenantId_recipientId_fkey" FOREIGN KEY ("tenantId", "recipientId") REFERENCES "NotificationRecipient" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROVISIONING',
    CONSTRAINT "Tenant_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Tenant_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Tenant_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "LegalEntity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "tenantId" TEXT NOT NULL,
    "legalName" TEXT,
    "registrationNumber" TEXT,
    "taxId" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'AF',
    "establishedAt" DATETIME,
    "closedAt" DATETIME,
    CONSTRAINT "LegalEntity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LegalEntity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LegalEntity_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LegalEntity_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchGroupId" TEXT,
    "branchType" TEXT NOT NULL DEFAULT 'OTHER',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "openedAt" DATETIME,
    "closedAt" DATETIME,
    CONSTRAINT "Branch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Branch_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Branch_tenantId_branchGroupId_fkey" FOREIGN KEY ("tenantId", "branchGroupId") REFERENCES "BranchGroup" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Branch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Branch_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Branch_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BranchGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "tenantId" TEXT NOT NULL,
    CONSTRAINT "BranchGroup_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchGroup_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchGroup_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchGroup_originDeviceId_fkey" FOREIGN KEY ("originDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Party" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "privacyLevel" TEXT NOT NULL DEFAULT 'TENANT',
    "displayName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "legalName" TEXT,
    "tradingName" TEXT,
    "shortName" TEXT,
    "firstName" TEXT,
    "middleName" TEXT,
    "lastName" TEXT,
    "preferredName" TEXT,
    "organizationRegistrationNumber" TEXT,
    "taxIdentificationNumber" TEXT,
    "organizationType" TEXT,
    "countryCode" TEXT,
    "preferredLocale" TEXT,
    "preferredCurrencyCode" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "tags" JSONB,
    "isSensitive" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "mergedIntoPartyId" TEXT,
    "mergeReasonCode" TEXT,
    "mergedAt" DATETIME,
    "verificationReference" TEXT,
    "verifiedAt" DATETIME,
    "verificationExpiresAt" DATETIME,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "blockedAt" DATETIME,
    "archivedAt" DATETIME,
    CONSTRAINT "Party_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Party_tenantId_mergedIntoPartyId_fkey" FOREIGN KEY ("tenantId", "mergedIntoPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyContact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "contactType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "label" TEXT,
    "value" TEXT NOT NULL,
    "normalizedValue" TEXT,
    "contactPersonName" TEXT,
    "department" TEXT,
    "extensionNumber" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isPreferred" BOOLEAN NOT NULL DEFAULT false,
    "isBillingContact" BOOLEAN NOT NULL DEFAULT false,
    "isSalesContact" BOOLEAN NOT NULL DEFAULT false,
    "isPurchasingContact" BOOLEAN NOT NULL DEFAULT false,
    "privacyLevel" TEXT NOT NULL DEFAULT 'TENANT',
    "verificationRequestedAt" DATETIME,
    "verificationExpiresAt" DATETIME,
    "verifiedAt" DATETIME,
    "verificationRevokedAt" DATETIME,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "PartyContact_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyAddress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "addressType" TEXT NOT NULL DEFAULT 'OTHER',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "label" TEXT,
    "recipientName" TEXT,
    "organizationName" TEXT,
    "contactPersonName" TEXT,
    "contactPhone" TEXT,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "landmark" TEXT,
    "district" TEXT,
    "city" TEXT,
    "province" TEXT,
    "stateOrRegion" TEXT,
    "postalCode" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'AF',
    "latitudeE7" INTEGER,
    "longitudeE7" INTEGER,
    "deliveryInstructions" TEXT,
    "internalNotes" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultBilling" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultShipping" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "privacyLevel" TEXT NOT NULL DEFAULT 'TENANT',
    "verifiedAt" DATETIME,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "PartyAddress_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyRole" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "roleType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "roleCode" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "isPreferred" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspendedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PartyRole_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyRelationship" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "sourcePartyId" TEXT NOT NULL,
    "targetPartyId" TEXT NOT NULL,
    "relationshipType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "relationshipCode" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "validFrom" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" DATETIME,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" DATETIME,
    "sourceReference" TEXT,
    "supportingDocumentReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "suspendedAt" DATETIME,
    "endedAt" DATETIME,
    "revokedAt" DATETIME,
    CONSTRAINT "PartyRelationship_tenantId_sourcePartyId_fkey" FOREIGN KEY ("tenantId", "sourcePartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyRelationship_tenantId_targetPartyId_fkey" FOREIGN KEY ("tenantId", "targetPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "ledgerAccountId" TEXT,
    "accountCode" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "name" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "allowPartialSettlement" BOOLEAN NOT NULL DEFAULT true,
    "allowOverpayment" BOOLEAN NOT NULL DEFAULT false,
    "requireCreditApproval" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "openingBalanceMinor" BIGINT NOT NULL DEFAULT 0,
    "openingBalanceDate" DATETIME,
    "openingBalanceReference" TEXT,
    "lastActivityAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastReconciliationReference" TEXT,
    "statusReasonCode" TEXT,
    "holdReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" DATETIME,
    "suspendedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PartyAccount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyAccount_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyAccount_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyAccount_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyAccount_tenantId_legalEntityId_ledgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "ledgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyCreditTerm" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyAccountId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "termCode" TEXT NOT NULL,
    "name" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "dueRule" TEXT NOT NULL DEFAULT 'INVOICE_DATE',
    "paymentDueDays" INTEGER NOT NULL DEFAULT 0,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 0,
    "fixedDueDayOfMonth" INTEGER,
    "creditLimitMinor" BIGINT,
    "maximumOverdueMinor" BIGINT,
    "maximumOverdueDays" INTEGER,
    "allowPartialPayment" BOOLEAN NOT NULL DEFAULT true,
    "allowEarlyPayment" BOOLEAN NOT NULL DEFAULT true,
    "allowOverLimitWithApproval" BOOLEAN NOT NULL DEFAULT false,
    "requireApprovalForNewCredit" BOOLEAN NOT NULL DEFAULT false,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "expiredAt" DATETIME,
    "revokedAt" DATETIME,
    "archivedAt" DATETIME,
    "approvalReference" TEXT,
    "statusReasonCode" TEXT,
    "internalNotes" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PartyCreditTerm_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyCreditTerm_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyCreditTerm_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyCreditTerm_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyCreditTerm_tenantId_legalEntityId_partyId_currencyCode_accountType_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyBalanceSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyAccountId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BUILDING',
    "asOfAt" DATETIME NOT NULL,
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "openingDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "openingCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "periodDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "periodCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "closingDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "closingCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "closingNetBalanceMinor" BIGINT NOT NULL DEFAULT 0,
    "outstandingMinor" BIGINT NOT NULL DEFAULT 0,
    "overdueMinor" BIGINT NOT NULL DEFAULT 0,
    "notYetDueMinor" BIGINT NOT NULL DEFAULT 0,
    "unappliedPaymentMinor" BIGINT NOT NULL DEFAULT 0,
    "openDocumentCount" INTEGER NOT NULL DEFAULT 0,
    "overdueDocumentCount" INTEGER NOT NULL DEFAULT 0,
    "sourceLedgerWatermark" TEXT,
    "sourceAllocationWatermark" TEXT,
    "sourceEventWatermark" TEXT,
    "sourceDocumentCount" INTEGER NOT NULL DEFAULT 0,
    "sourceJournalLineCount" INTEGER NOT NULL DEFAULT 0,
    "sourceAllocationCount" INTEGER NOT NULL DEFAULT 0,
    "sourceCutoffAt" DATETIME,
    "calculatedAt" DATETIME,
    "lastValidatedAt" DATETIME,
    "invalidatedAt" DATETIME,
    "failureReasonCode" TEXT,
    "calculationHash" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PartyBalanceSnapshot_tenantId_legalEntityId_partyId_currencyCode_accountType_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyBalanceSnapshot_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PartyStatementSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyAccountId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BUILDING',
    "periodStartAt" DATETIME NOT NULL,
    "periodEndAt" DATETIME NOT NULL,
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "openingDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "openingCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "openingNetBalanceMinor" BIGINT NOT NULL DEFAULT 0,
    "periodDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "periodCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "closingDebitMinor" BIGINT NOT NULL DEFAULT 0,
    "closingCreditMinor" BIGINT NOT NULL DEFAULT 0,
    "closingNetBalanceMinor" BIGINT NOT NULL DEFAULT 0,
    "outstandingMinor" BIGINT NOT NULL DEFAULT 0,
    "overdueMinor" BIGINT NOT NULL DEFAULT 0,
    "unappliedPaymentMinor" BIGINT NOT NULL DEFAULT 0,
    "transactionCount" INTEGER NOT NULL DEFAULT 0,
    "documentCount" INTEGER NOT NULL DEFAULT 0,
    "paymentCount" INTEGER NOT NULL DEFAULT 0,
    "allocationCount" INTEGER NOT NULL DEFAULT 0,
    "earliestTransactionAt" DATETIME,
    "latestTransactionAt" DATETIME,
    "sourceLedgerWatermark" TEXT,
    "sourceAllocationWatermark" TEXT,
    "sourceEventWatermark" TEXT,
    "sourceCutoffAt" DATETIME,
    "calculatedAt" DATETIME,
    "lastValidatedAt" DATETIME,
    "invalidatedAt" DATETIME,
    "calculationHash" TEXT,
    "failureReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PartyStatementSnapshot_tenantId_legalEntityId_partyId_currencyCode_accountType_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PartyStatementSnapshot_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "partyId" TEXT,
    "partyAccountId" TEXT,
    "paymentMethodId" TEXT NOT NULL,
    "bankAccountId" TEXT,
    "posTerminalId" TEXT,
    "posSessionId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "paymentCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "settlementStatus" TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    "amountMinor" BIGINT NOT NULL,
    "feeAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "allocatedAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "unallocatedAmountMinor" BIGINT NOT NULL DEFAULT 0,
    "isAdvancePayment" BOOLEAN NOT NULL DEFAULT false,
    "isOfflineCaptured" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresClearance" BOOLEAN NOT NULL DEFAULT false,
    "payerNameSnapshot" TEXT,
    "payeeNameSnapshot" TEXT,
    "partyCodeSnapshot" TEXT,
    "partyNameSnapshot" TEXT,
    "partyAccountCodeSnapshot" TEXT,
    "paymentMethodCodeSnapshot" TEXT,
    "paymentMethodNameSnapshot" TEXT,
    "bankAccountCodeSnapshot" TEXT,
    "referenceNumber" TEXT,
    "externalReference" TEXT,
    "providerName" TEXT,
    "providerTransactionId" TEXT,
    "providerReference" TEXT,
    "bankTransferReference" TEXT,
    "depositReference" TEXT,
    "chequeNumber" TEXT,
    "chequeDate" DATETIME,
    "description" TEXT,
    "internalNotes" TEXT,
    "failureReasonCode" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceLineKey" TEXT,
    "reversesPaymentId" TEXT,
    "reversalReasonCode" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "reversedById" TEXT,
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
    "paymentDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveAt" DATETIME,
    "requestedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "initiatedAt" DATETIME,
    "clearedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "voidedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastAllocatedAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Payment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_legalEntityId_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_paymentMethodId_fkey" FOREIGN KEY ("tenantId", "paymentMethodId") REFERENCES "PaymentMethod" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_legalEntityId_bankAccountId_currencyCode_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "bankAccountId", "currencyCode") REFERENCES "BankAccount" ("tenantId", "legalEntityId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_legalEntityId_branchId_posTerminalId_posSessionId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "posTerminalId", "posSessionId") REFERENCES "PosSession" ("tenantId", "legalEntityId", "branchId", "posTerminalId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Payment_tenantId_reversesPaymentId_fkey" FOREIGN KEY ("tenantId", "reversesPaymentId") REFERENCES "Payment" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "partyAccountId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "allocationKey" TEXT NOT NULL,
    "allocationNumber" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'APPLY',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "targetType" TEXT NOT NULL,
    "salesInvoiceId" TEXT,
    "purchaseInvoiceId" TEXT,
    "salesReturnId" TEXT,
    "purchaseReturnId" TEXT,
    "reversesAllocationId" TEXT,
    "amountMinor" BIGINT NOT NULL,
    "targetDocumentNumberSnapshot" TEXT,
    "targetDocumentDateSnapshot" DATETIME,
    "targetCurrencyCodeSnapshot" TEXT,
    "targetTotalMinorSnapshot" BIGINT,
    "targetOutstandingBeforeMinor" BIGINT,
    "targetOutstandingAfterMinor" BIGINT,
    "paymentAmountMinorSnapshot" BIGINT,
    "paymentUnallocatedBeforeMinor" BIGINT,
    "paymentUnallocatedAfterMinor" BIGINT,
    "description" TEXT,
    "reasonCode" TEXT,
    "internalNotes" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceLineKey" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "allocatedById" TEXT,
    "postedById" TEXT,
    "cancelledById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "cancellationReasonCode" TEXT,
    "reversalReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "effectiveAt" DATETIME,
    "allocatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PaymentAllocation_tenantId_legalEntityId_branchId_paymentId_currencyCode_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "paymentId", "currencyCode") REFERENCES "Payment" ("tenantId", "legalEntityId", "branchId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_tenantId_legalEntityId_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_tenantId_legalEntityId_branchId_salesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_tenantId_legalEntityId_branchId_purchaseInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId") REFERENCES "PurchaseInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_tenantId_legalEntityId_branchId_salesReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesReturnId") REFERENCES "SalesReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_tenantId_legalEntityId_branchId_purchaseReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseReturnId") REFERENCES "PurchaseReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PaymentAllocation_tenantId_paymentId_reversesAllocationId_fkey" FOREIGN KEY ("tenantId", "paymentId", "reversesAllocationId") REFERENCES "PaymentAllocation" ("tenantId", "paymentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PaymentMethod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowReceipts" BOOLEAN NOT NULL DEFAULT true,
    "allowDisbursements" BOOLEAN NOT NULL DEFAULT true,
    "allowRefunds" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflineCapture" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialPayment" BOOLEAN NOT NULL DEFAULT true,
    "requiresReferenceNumber" BOOLEAN NOT NULL DEFAULT false,
    "requiresBankAccount" BOOLEAN NOT NULL DEFAULT false,
    "requiresExternalConfirmation" BOOLEAN NOT NULL DEFAULT false,
    "requiresClearance" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresCashDrawer" BOOLEAN NOT NULL DEFAULT false,
    "requiresPosSession" BOOLEAN NOT NULL DEFAULT false,
    "isCashEquivalent" BOOLEAN NOT NULL DEFAULT false,
    "isElectronic" BOOLEAN NOT NULL DEFAULT false,
    "providerCode" TEXT,
    "providerName" TEXT,
    "integrationKey" TEXT,
    "integrationSettings" JSONB,
    "integrationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "receiptLabel" TEXT,
    "localization" JSONB,
    "displaySettings" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "disabledAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PaymentMethod_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "ledgerAccountId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'BUSINESS',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "bankName" TEXT NOT NULL,
    "bankCode" TEXT,
    "branchName" TEXT,
    "bankBranchCode" TEXT,
    "countryCode" TEXT,
    "swiftBic" TEXT,
    "accountHolderName" TEXT NOT NULL,
    "accountNumberCiphertext" TEXT,
    "accountNumberLast4" TEXT,
    "accountNumberFingerprint" TEXT,
    "ibanCiphertext" TEXT,
    "ibanLast4" TEXT,
    "ibanFingerprint" TEXT,
    "encryptedDetailsVersion" INTEGER NOT NULL DEFAULT 1,
    "encryptionKeyReference" TEXT,
    "routingNumberCiphertext" TEXT,
    "routingNumberFingerprint" TEXT,
    "mobileWalletProvider" TEXT,
    "mobileWalletIdentifierCiphertext" TEXT,
    "mobileWalletIdentifierFingerprint" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowReceipts" BOOLEAN NOT NULL DEFAULT true,
    "allowDisbursements" BOOLEAN NOT NULL DEFAULT true,
    "allowRefunds" BOOLEAN NOT NULL DEFAULT true,
    "requiresTwoPersonApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresExternalConfirmation" BOOLEAN NOT NULL DEFAULT false,
    "externalReference" TEXT,
    "integrationKey" TEXT,
    "reconciliationSettings" JSONB,
    "reconciliationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "lastStatementAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastTransactionAt" DATETIME,
    "openedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "closedAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "closingReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BankAccount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BankAccount_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BankAccount_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BankAccount_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BankAccount_tenantId_legalEntityId_ledgerAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "ledgerAccountId") REFERENCES "LedgerAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "partyId" TEXT,
    "partyAccountId" TEXT,
    "originalPaymentId" TEXT,
    "executionPaymentId" TEXT,
    "salesReturnId" TEXT,
    "purchaseReturnId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "refundCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "source" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'OTHER',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "direction" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "originalPaymentAmountMinorSnapshot" BIGINT,
    "originalPaymentRefundedMinorSnapshot" BIGINT,
    "sourceDocumentTotalMinorSnapshot" BIGINT,
    "sourceDocumentRefundedMinorSnapshot" BIGINT,
    "partyNameSnapshot" TEXT,
    "partyAccountCodeSnapshot" TEXT,
    "originalPaymentReferenceSnapshot" TEXT,
    "executionPaymentReferenceSnapshot" TEXT,
    "referenceNumber" TEXT,
    "externalReference" TEXT,
    "providerRefundReference" TEXT,
    "description" TEXT,
    "reasonDetail" TEXT,
    "internalNotes" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "requiresOriginalPayment" BOOLEAN NOT NULL DEFAULT false,
    "requiresReturnDocument" BOOLEAN NOT NULL DEFAULT false,
    "isOfflineRequested" BOOLEAN NOT NULL DEFAULT false,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "processedById" TEXT,
    "postedById" TEXT,
    "cancelledById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "failureReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "refundDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveAt" DATETIME,
    "requestedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "processingStartedAt" DATETIME,
    "processedAt" DATETIME,
    "postedAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Refund_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_partyId_fkey" FOREIGN KEY ("tenantId", "partyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_partyAccountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "partyAccountId") REFERENCES "PartyAccount" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_branchId_originalPaymentId_currencyCode_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "originalPaymentId", "currencyCode") REFERENCES "Payment" ("tenantId", "legalEntityId", "branchId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_branchId_executionPaymentId_currencyCode_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "executionPaymentId", "currencyCode") REFERENCES "Payment" ("tenantId", "legalEntityId", "branchId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_branchId_salesReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesReturnId") REFERENCES "SalesReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Refund_tenantId_legalEntityId_branchId_purchaseReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseReturnId") REFERENCES "PurchaseReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PosTerminal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "defaultWarehouseId" TEXT,
    "defaultCurrencyCode" TEXT,
    "defaultPriceListId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'FIXED',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "deviceId" TEXT,
    "deviceFingerprint" TEXT,
    "deviceBindingVersion" INTEGER NOT NULL DEFAULT 1,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isOfflineEnabled" BOOLEAN NOT NULL DEFAULT true,
    "requiresDeviceBinding" BOOLEAN NOT NULL DEFAULT true,
    "requiresCashierAuthentication" BOOLEAN NOT NULL DEFAULT true,
    "allowsCashPayments" BOOLEAN NOT NULL DEFAULT true,
    "allowsNonCashPayments" BOOLEAN NOT NULL DEFAULT true,
    "allowsCreditSales" BOOLEAN NOT NULL DEFAULT false,
    "allowsReturns" BOOLEAN NOT NULL DEFAULT true,
    "allowsPriceOverride" BOOLEAN NOT NULL DEFAULT false,
    "allowsManualDiscount" BOOLEAN NOT NULL DEFAULT false,
    "requiresSessionOpening" BOOLEAN NOT NULL DEFAULT true,
    "requiresSessionClosing" BOOLEAN NOT NULL DEFAULT true,
    "requiresCloseApproval" BOOLEAN NOT NULL DEFAULT false,
    "allowMultipleOpenSessions" BOOLEAN NOT NULL DEFAULT false,
    "allowNegativeCashDrawer" BOOLEAN NOT NULL DEFAULT false,
    "requiresReceiptPrinting" BOOLEAN NOT NULL DEFAULT false,
    "allowsReprinting" BOOLEAN NOT NULL DEFAULT true,
    "sessionSequence" BIGINT NOT NULL DEFAULT 0,
    "lastDocumentSequence" BIGINT NOT NULL DEFAULT 0,
    "receiptPrinterKey" TEXT,
    "cashDrawerDeviceKey" TEXT,
    "barcodeScannerKey" TEXT,
    "customerDisplayKey" TEXT,
    "terminalSettings" JSONB,
    "terminalSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "receiptSettings" JSONB,
    "receiptSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "paymentSettings" JSONB,
    "paymentSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "activatedById" TEXT,
    "originDeviceId" TEXT,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "disabledAt" DATETIME,
    "retiredAt" DATETIME,
    "archivedAt" DATETIME,
    "lastOnlineAt" DATETIME,
    "lastSessionOpenedAt" DATETIME,
    "lastSessionClosedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "statusReasonCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PosTerminal_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosTerminal_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosTerminal_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosTerminal_tenantId_legalEntityId_branchId_defaultWarehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "defaultWarehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PosSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "posTerminalId" TEXT NOT NULL,
    "sessionKey" TEXT NOT NULL,
    "sessionNumber" TEXT,
    "shiftNumber" TEXT,
    "businessDate" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPENING',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "cashierUserId" TEXT,
    "cashierMembershipId" TEXT,
    "cashierEmployeeId" TEXT,
    "openingCashSummarySnapshot" JSONB,
    "openingCashSummaryVersion" INTEGER NOT NULL DEFAULT 1,
    "expectedCurrencyCount" INTEGER NOT NULL DEFAULT 0,
    "closingCurrencyCount" INTEGER NOT NULL DEFAULT 0,
    "finalizedCurrencyCount" INTEGER NOT NULL DEFAULT 0,
    "expectedCashMovementCount" BIGINT NOT NULL DEFAULT 0,
    "postedCashMovementCount" BIGINT NOT NULL DEFAULT 0,
    "salesInvoiceCount" INTEGER NOT NULL DEFAULT 0,
    "voidedInvoiceCount" INTEGER NOT NULL DEFAULT 0,
    "refundCount" INTEGER NOT NULL DEFAULT 0,
    "requiresCloseApproval" BOOLEAN NOT NULL DEFAULT false,
    "allowCashDrawerAccess" BOOLEAN NOT NULL DEFAULT true,
    "allowNewSales" BOOLEAN NOT NULL DEFAULT true,
    "isOfflineSession" BOOLEAN NOT NULL DEFAULT false,
    "isRecoverySession" BOOLEAN NOT NULL DEFAULT false,
    "requiresReconciliation" BOOLEAN NOT NULL DEFAULT true,
    "lastMovementSequence" BIGINT NOT NULL DEFAULT 0,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "openingReference" TEXT,
    "closingReference" TEXT,
    "reconciliationReference" TEXT,
    "description" TEXT,
    "openingNotes" TEXT,
    "closingNotes" TEXT,
    "internalNotes" TEXT,
    "suspensionReasonCode" TEXT,
    "forceCloseReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "openedById" TEXT,
    "suspendedById" TEXT,
    "resumedById" TEXT,
    "closingRequestedById" TEXT,
    "closedById" TEXT,
    "forceClosedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "openedAt" DATETIME,
    "suspendedAt" DATETIME,
    "resumedAt" DATETIME,
    "closingRequestedAt" DATETIME,
    "closedAt" DATETIME,
    "forceClosedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastCashMovementAt" DATETIME,
    "lastSaleAt" DATETIME,
    "lastRefundAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PosSession_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosSession_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosSession_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosSession_tenantId_legalEntityId_branchId_posTerminalId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "posTerminalId") REFERENCES "PosTerminal" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosSession_tenantId_cashierEmployeeId_fkey" FOREIGN KEY ("tenantId", "cashierEmployeeId") REFERENCES "Employee" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "CashDrawerMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "posTerminalId" TEXT NOT NULL,
    "posSessionId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "movementKey" TEXT NOT NULL,
    "movementSequence" BIGINT NOT NULL,
    "type" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "amountMinor" BIGINT NOT NULL,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceLineKey" TEXT,
    "paymentId" TEXT,
    "refundId" TEXT,
    "salesInvoiceId" TEXT,
    "salesReturnId" TEXT,
    "reversesMovementId" TEXT,
    "reversalReasonCode" TEXT,
    "counterpartyNameSnapshot" TEXT,
    "referenceNumber" TEXT,
    "externalReference" TEXT,
    "description" TEXT,
    "reasonCode" TEXT,
    "internalNotes" TEXT,
    "cashDrawerOpenRequired" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "approvalReference" TEXT,
    "actorUserId" TEXT,
    "originDeviceId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "effectiveAt" DATETIME NOT NULL,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CashDrawerMovement_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CashDrawerMovement_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CashDrawerMovement_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CashDrawerMovement_tenantId_legalEntityId_branchId_posTerminalId_posSessionId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "posTerminalId", "posSessionId") REFERENCES "PosSession" ("tenantId", "legalEntityId", "branchId", "posTerminalId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CashDrawerMovement_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CashDrawerMovement_tenantId_posSessionId_reversesMovementId_fkey" FOREIGN KEY ("tenantId", "posSessionId", "reversesMovementId") REFERENCES "CashDrawerMovement" ("tenantId", "posSessionId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PosSessionClose" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "posTerminalId" TEXT NOT NULL,
    "posSessionId" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "closeBatchKey" TEXT NOT NULL,
    "closeReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "varianceStatus" TEXT NOT NULL DEFAULT 'NOT_COUNTED',
    "openingFloatMinor" BIGINT NOT NULL DEFAULT 0,
    "cashSalesMinor" BIGINT NOT NULL DEFAULT 0,
    "cashRefundsMinor" BIGINT NOT NULL DEFAULT 0,
    "cashInMinor" BIGINT NOT NULL DEFAULT 0,
    "cashOutMinor" BIGINT NOT NULL DEFAULT 0,
    "cashDropsMinor" BIGINT NOT NULL DEFAULT 0,
    "cashTransfersInMinor" BIGINT NOT NULL DEFAULT 0,
    "cashTransfersOutMinor" BIGINT NOT NULL DEFAULT 0,
    "cashCorrectionsInMinor" BIGINT NOT NULL DEFAULT 0,
    "cashCorrectionsOutMinor" BIGINT NOT NULL DEFAULT 0,
    "cashReversalsInMinor" BIGINT NOT NULL DEFAULT 0,
    "cashReversalsOutMinor" BIGINT NOT NULL DEFAULT 0,
    "expectedCashMinor" BIGINT NOT NULL DEFAULT 0,
    "countedCashMinor" BIGINT,
    "varianceMinor" BIGINT,
    "acceptedVarianceMinor" BIGINT,
    "unresolvedVarianceMinor" BIGINT,
    "countedDenominationsSnapshot" JSONB,
    "countSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "movementCount" BIGINT NOT NULL DEFAULT 0,
    "sourceEventWatermark" TEXT,
    "sourceMovementSequence" BIGINT,
    "lastSourceMovementId" TEXT,
    "lastSourceMovementAt" DATETIME,
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "calculationHash" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "varianceRequiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "varianceReasonCode" TEXT,
    "varianceExplanation" TEXT,
    "reconciliationReference" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "countedById" TEXT,
    "reviewedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "finalizedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "voidReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "countStartedAt" DATETIME,
    "countedAt" DATETIME,
    "reviewedAt" DATETIME,
    "submittedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "finalizedAt" DATETIME,
    "voidedAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PosSessionClose_tenantId_legalEntityId_branchId_posTerminalId_posSessionId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "posTerminalId", "posSessionId") REFERENCES "PosSession" ("tenantId", "legalEntityId", "branchId", "posTerminalId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PosSessionClose_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'DARI',
    "locale" TEXT NOT NULL DEFAULT 'fa-AF',
    "textDirection" TEXT NOT NULL DEFAULT 'AUTO',
    "theme" TEXT NOT NULL DEFAULT 'SYSTEM',
    "accentColorKey" TEXT,
    "highContrastEnabled" BOOLEAN NOT NULL DEFAULT false,
    "reducedMotionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "compactModeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "fontScalePercent" INTEGER NOT NULL DEFAULT 100,
    "interfaceDensity" TEXT NOT NULL DEFAULT 'comfortable',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "calendarType" TEXT NOT NULL DEFAULT 'GREGORIAN',
    "dateFormat" TEXT NOT NULL DEFAULT 'MEDIUM',
    "timeFormat" TEXT NOT NULL DEFAULT 'HOUR_12',
    "numberingSystem" TEXT NOT NULL DEFAULT 'LATIN',
    "firstDayOfWeek" INTEGER NOT NULL DEFAULT 6,
    "defaultPageSize" INTEGER NOT NULL DEFAULT 25,
    "autoRefreshEnabled" BOOLEAN NOT NULL DEFAULT true,
    "autoRefreshIntervalSeconds" INTEGER NOT NULL DEFAULT 60,
    "confirmDestructiveActions" BOOLEAN NOT NULL DEFAULT true,
    "confirmFinancialPosting" BOOLEAN NOT NULL DEFAULT true,
    "showHelpfulTips" BOOLEAN NOT NULL DEFAULT true,
    "showKeyboardShortcuts" BOOLEAN NOT NULL DEFAULT true,
    "notificationSoundEnabled" BOOLEAN NOT NULL DEFAULT true,
    "desktopNotificationEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSelectedWorkspaceKey" TEXT,
    "lastOpenedModule" TEXT,
    "customSettings" JSONB,
    "settingsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserDashboardLayout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "workspaceKey" TEXT NOT NULL DEFAULT 'PERSONAL',
    "dashboardKey" TEXT NOT NULL,
    "layoutKey" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "deviceClass" TEXT NOT NULL DEFAULT 'DESKTOP',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "layout" JSONB NOT NULL,
    "widgetSettings" JSONB,
    "filterSettings" JSONB,
    "displaySettings" JSONB,
    "layoutSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "widgetSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "lastOpenedAt" DATETIME,
    "lastModifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserDashboardLayout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserSavedView" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "moduleKey" TEXT NOT NULL,
    "resourceKey" TEXT NOT NULL,
    "viewKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "filters" JSONB NOT NULL,
    "sorting" JSONB,
    "columns" JSONB,
    "grouping" JSONB,
    "searchSettings" JSONB,
    "displaySettings" JSONB,
    "filterSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "viewSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "lastUsedAt" DATETIME,
    "lastModifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserSavedView_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserSavedView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ProfilePrivacySetting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "defaultVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "allowDirectoryListing" BOOLEAN NOT NULL DEFAULT false,
    "allowProfileSearch" BOOLEAN NOT NULL DEFAULT false,
    "allowContactRequests" BOOLEAN NOT NULL DEFAULT false,
    "allowProfilePhotoHistoryViewing" BOOLEAN NOT NULL DEFAULT false,
    "allowManagerViewPersonalContacts" BOOLEAN NOT NULL DEFAULT false,
    "displayNameVisibility" TEXT NOT NULL DEFAULT 'AUTHORIZED',
    "avatarVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "bioVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "occupationVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "locationVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "addressVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "contactVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "socialLinksVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "fieldVisibility" JSONB,
    "audienceRules" JSONB,
    "restrictedFieldKeys" JSONB,
    "privacySchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "lastReviewedAt" DATETIME,
    "restrictedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProfilePrivacySetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PriceList" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'RETAIL',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "customerGroupKey" TEXT,
    "contractReference" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "taxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "roundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
    "effectiveFrom" DATETIME,
    "effectiveUntil" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "expiredAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PriceList_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceList_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceList_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PriceListItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "priceListId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "compareAtPriceScaled" BIGINT,
    "minimumAllowedPriceScaled" BIGINT,
    "maximumAllowedPriceScaled" BIGINT,
    "minimumQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "taxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "allowDiscount" BOOLEAN NOT NULL DEFAULT true,
    "requiresApprovalBelowMinimum" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sourceReference" TEXT,
    "internalNotes" TEXT,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PriceListItem_tenantId_priceListId_currencyCode_fkey" FOREIGN KEY ("tenantId", "priceListId", "currencyCode") REFERENCES "PriceList" ("tenantId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceListItem_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceListItem_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceListItem_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceListItem_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BranchPrice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "sourcePriceListItemId" TEXT,
    "targetKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "compareAtPriceScaled" BIGINT,
    "minimumAllowedPriceScaled" BIGINT,
    "maximumAllowedPriceScaled" BIGINT,
    "minimumQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "taxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "allowDiscount" BOOLEAN NOT NULL DEFAULT true,
    "requiresApprovalBelowMinimum" BOOLEAN NOT NULL DEFAULT true,
    "isManualOverride" BOOLEAN NOT NULL DEFAULT false,
    "isBranchManaged" BOOLEAN NOT NULL DEFAULT true,
    "isPromotional" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "sourceReference" TEXT,
    "changeReasonCode" TEXT,
    "internalNotes" TEXT,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BranchPrice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchPrice_tenantId_sourcePriceListItemId_currencyCode_fkey" FOREIGN KEY ("tenantId", "sourcePriceListItemId", "currencyCode") REFERENCES "PriceListItem" ("tenantId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PriceChange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "priceListItemId" TEXT,
    "branchPriceId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "changeType" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'MANUAL',
    "oldUnitPriceScaled" BIGINT,
    "newUnitPriceScaled" BIGINT,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "oldCompareAtPriceScaled" BIGINT,
    "newCompareAtPriceScaled" BIGINT,
    "oldMinimumAllowedPriceScaled" BIGINT,
    "newMinimumAllowedPriceScaled" BIGINT,
    "oldTaxIncluded" BOOLEAN,
    "newTaxIncluded" BOOLEAN,
    "oldStatus" TEXT,
    "newStatus" TEXT,
    "effectiveAt" DATETIME NOT NULL,
    "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" TEXT,
    "originDeviceId" TEXT,
    "reasonDetail" TEXT,
    "approvalReference" TEXT,
    "sourceEventId" TEXT,
    "sourceReference" TEXT,
    "idempotencyKey" TEXT,
    "aggregateVersion" INTEGER,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceChange_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_tenantId_priceListItemId_currencyCode_fkey" FOREIGN KEY ("tenantId", "priceListItemId", "currencyCode") REFERENCES "PriceListItem" ("tenantId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PriceChange_tenantId_legalEntityId_branchId_branchPriceId_currencyCode_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "branchPriceId", "currencyCode") REFERENCES "BranchPrice" ("tenantId", "legalEntityId", "branchId", "id", "currencyCode") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DiscountRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "productId" TEXT,
    "productVariantId" TEXT,
    "currencyCode" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'TENANT',
    "target" TEXT NOT NULL DEFAULT 'ALL_PRODUCTS',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "discountType" TEXT NOT NULL,
    "stackPolicy" TEXT NOT NULL DEFAULT 'EXCLUSIVE',
    "percentageBasisPoints" INTEGER,
    "fixedAmountMinor" BIGINT,
    "minimumSubtotalMinor" BIGINT,
    "maximumDiscountMinor" BIGINT,
    "minimumQuantityScaled" BIGINT,
    "maximumQuantityScaled" BIGINT,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "isAutomatic" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "isCouponRequired" BOOLEAN NOT NULL DEFAULT false,
    "couponCode" TEXT,
    "customerGroupKey" TEXT,
    "appliesBeforeTax" BOOLEAN NOT NULL DEFAULT true,
    "allowOnSaleItems" BOOLEAN NOT NULL DEFAULT true,
    "allowWithManualDiscount" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "expiredAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "approvalReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DiscountRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DiscountRule_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DiscountRule_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DiscountRule_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DiscountRule_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DiscountRule_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "receivingWarehouseId" TEXT,
    "supplierPartyId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "supplierReference" TEXT,
    "supplierQuotationNumber" TEXT,
    "supplierInvoiceReference" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "termsAndConditions" TEXT,
    "deliveryInstructions" TEXT,
    "orderDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedDeliveryAt" DATETIME,
    "requestedDeliveryAt" DATETIME,
    "supplierContactSnapshot" JSONB,
    "supplierAddressSnapshot" JSONB,
    "deliveryAddressSnapshot" JSONB,
    "paymentTermsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "currencyTotalsSnapshot" JSONB,
    "requireApproval" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowOverReceiving" BOOLEAN NOT NULL DEFAULT false,
    "allowDirectInvoicing" BOOLEAN NOT NULL DEFAULT true,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "approvedLineCount" INTEGER NOT NULL DEFAULT 0,
    "receivedLineCount" INTEGER NOT NULL DEFAULT 0,
    "cancelledLineCount" INTEGER NOT NULL DEFAULT 0,
    "receiptCount" INTEGER NOT NULL DEFAULT 0,
    "invoiceCount" INTEGER NOT NULL DEFAULT 0,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "cancelledById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "closingReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "sentAt" DATETIME,
    "firstReceivedAt" DATETIME,
    "lastReceivedAt" DATETIME,
    "cancelledAt" DATETIME,
    "closedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrder_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrder_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrder_tenantId_legalEntityId_branchId_receivingWarehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "receivingWarehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrder_tenantId_supplierPartyId_fkey" FOREIGN KEY ("tenantId", "supplierPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "supplierProductCode" TEXT,
    "supplierBarcodeSnapshot" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "orderedQuantityScaled" BIGINT NOT NULL,
    "approvedQuantityScaled" BIGINT,
    "receivedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "acceptedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "cancelledQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "orderedBaseQuantityScaled" BIGINT NOT NULL,
    "approvedBaseQuantityScaled" BIGINT,
    "receivedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "acceptedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "subtotalMinor" BIGINT,
    "lineTotalMinor" BIGINT,
    "taxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateSnapshot" JSONB,
    "priceSourceReference" TEXT,
    "discountReference" TEXT,
    "requiresLotTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresExpiryDate" BOOLEAN NOT NULL DEFAULT false,
    "requiresQualityInspection" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialReceipt" BOOLEAN NOT NULL DEFAULT true,
    "allowOverReceiving" BOOLEAN NOT NULL DEFAULT false,
    "expectedDeliveryAt" DATETIME,
    "requestedDeliveryAt" DATETIME,
    "sourceEventId" TEXT,
    "originDeviceId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "firstReceivedAt" DATETIME,
    "lastReceivedAt" DATETIME,
    "cancelledAt" DATETIME,
    "closedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseOrderLine_tenantId_legalEntityId_branchId_purchaseOrderId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseOrderId") REFERENCES "PurchaseOrder" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrderLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrderLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrderLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseOrderLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "receiptCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'PURCHASE_ORDER',
    "supplierPartyId" TEXT,
    "supplierNameSnapshot" TEXT,
    "supplierReference" TEXT,
    "supplierDeliveryNoteNumber" TEXT,
    "supplierInvoiceNumber" TEXT,
    "description" TEXT,
    "deliveryNotes" TEXT,
    "internalNotes" TEXT,
    "carrierName" TEXT,
    "carrierReference" TEXT,
    "trackingNumber" TEXT,
    "vehicleReference" TEXT,
    "deliveryAddressSnapshot" JSONB,
    "supplierDocumentSnapshot" JSONB,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "countedLineCount" INTEGER NOT NULL DEFAULT 0,
    "acceptedLineCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "postedLineCount" INTEGER NOT NULL DEFAULT 0,
    "requiresInspection" BOOLEAN NOT NULL DEFAULT false,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialReceipt" BOOLEAN NOT NULL DEFAULT true,
    "inspectionReference" TEXT,
    "approvalReference" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "receivedById" TEXT,
    "inspectedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "expectedAt" DATETIME,
    "physicallyReceivedAt" DATETIME,
    "inspectionStartedAt" DATETIME,
    "inspectedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "firstPostedAt" DATETIME,
    "postedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GoodsReceipt_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceipt_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceipt_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceipt_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceipt_tenantId_legalEntityId_branchId_purchaseOrderId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseOrderId") REFERENCES "PurchaseOrder" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "GoodsReceiptLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "goodsReceiptId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "purchaseOrderLineId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "supplierProductCodeSnapshot" TEXT,
    "supplierBarcodeSnapshot" TEXT,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "expectedQuantityScaled" BIGINT,
    "physicallyReceivedQuantityScaled" BIGINT NOT NULL,
    "acceptedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quarantinedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "expectedBaseQuantityScaled" BIGINT,
    "physicallyReceivedBaseQuantityScaled" BIGINT NOT NULL,
    "acceptedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quarantinedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "unitCostScaled" BIGINT,
    "unitCostScale" INTEGER,
    "acceptedValueMinor" BIGINT,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "lotNumberSnapshot" TEXT,
    "batchNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "manufacturingDateSnapshot" DATETIME,
    "expiryDateSnapshot" DATETIME,
    "requiresLotTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresQualityInspection" BOOLEAN NOT NULL DEFAULT false,
    "qualityInspectionPassed" BOOLEAN,
    "qualityInspectionReference" TEXT,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "description" TEXT,
    "discrepancyReasonCode" TEXT,
    "rejectionReasonCode" TEXT,
    "damageReasonCode" TEXT,
    "internalNotes" TEXT,
    "countedById" TEXT,
    "inspectedById" TEXT,
    "approvedById" TEXT,
    "postedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "firstCountedAt" DATETIME,
    "lastCountedAt" DATETIME,
    "inspectedAt" DATETIME,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "rejectedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GoodsReceiptLine_tenantId_legalEntityId_branchId_warehouseId_goodsReceiptId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "goodsReceiptId") REFERENCES "GoodsReceipt" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_tenantId_legalEntityId_branchId_purchaseOrderId_purchaseOrderLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseOrderId", "purchaseOrderLineId") REFERENCES "PurchaseOrderLine" ("tenantId", "legalEntityId", "branchId", "purchaseOrderId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "GoodsReceiptLine_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PurchaseInvoice" (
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

-- CreateTable
CREATE TABLE "PurchaseInvoiceLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "purchaseInvoiceId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "purchaseOrderLineId" TEXT,
    "warehouseId" TEXT,
    "goodsReceiptId" TEXT,
    "goodsReceiptLineId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "supplierProductCodeSnapshot" TEXT,
    "supplierBarcodeSnapshot" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "isStockItem" BOOLEAN NOT NULL DEFAULT true,
    "requiresStockMovement" BOOLEAN NOT NULL DEFAULT false,
    "isTaxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "invoicedQuantityScaled" BIGINT NOT NULL,
    "invoicedBaseQuantityScaled" BIGINT NOT NULL,
    "receivedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "grossAmountMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "lineTotalMinor" BIGINT NOT NULL,
    "taxCategoryCodeSnapshot" TEXT,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateNumeratorSnapshot" BIGINT,
    "taxRateDenominatorSnapshot" BIGINT,
    "taxCalculationSnapshot" JSONB,
    "discountSnapshot" JSONB,
    "costBasisMinor" BIGINT,
    "valuationMethodSnapshot" TEXT,
    "lotNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "expiryDateSnapshot" DATETIME,
    "sourceEventId" TEXT,
    "sourceLineReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseInvoiceLine_tenantId_legalEntityId_branchId_purchaseInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId") REFERENCES "PurchaseInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_tenantId_legalEntityId_branchId_purchaseOrderId_purchaseOrderLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseOrderId", "purchaseOrderLineId") REFERENCES "PurchaseOrderLine" ("tenantId", "legalEntityId", "branchId", "purchaseOrderId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_tenantId_legalEntityId_branchId_warehouseId_goodsReceiptId_goodsReceiptLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "goodsReceiptId", "goodsReceiptLineId") REFERENCES "GoodsReceiptLine" ("tenantId", "legalEntityId", "branchId", "warehouseId", "goodsReceiptId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseInvoiceLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PurchaseReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "supplierPartyId" TEXT NOT NULL,
    "originalPurchaseInvoiceId" TEXT NOT NULL,
    "returnCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL DEFAULT 'OTHER',
    "returnDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountingDate" DATETIME,
    "supplierReturnReference" TEXT,
    "supplierCreditNoteNumber" TEXT,
    "supplierCreditNoteDate" DATETIME,
    "description" TEXT,
    "reasonDetail" TEXT,
    "internalNotes" TEXT,
    "supplierNameSnapshot" TEXT NOT NULL,
    "supplierAddressSnapshot" JSONB,
    "supplierTaxIdSnapshot" TEXT,
    "currencyTotalsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "settlementSummarySnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "requiresStockIssue" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialReturn" BOOLEAN NOT NULL DEFAULT true,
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
    "lastSettledAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseReturn_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturn_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturn_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturn_tenantId_supplierPartyId_fkey" FOREIGN KEY ("tenantId", "supplierPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturn_tenantId_legalEntityId_branchId_supplierPartyId_originalPurchaseInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "supplierPartyId", "originalPurchaseInvoiceId") REFERENCES "PurchaseInvoice" ("tenantId", "legalEntityId", "branchId", "supplierPartyId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "PurchaseReturnLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "purchaseReturnId" TEXT NOT NULL,
    "originalPurchaseInvoiceId" TEXT NOT NULL,
    "originalPurchaseInvoiceLineId" TEXT NOT NULL,
    "warehouseId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL DEFAULT 'OTHER',
    "disposition" TEXT NOT NULL DEFAULT 'RETURN_TO_SUPPLIER',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "description" TEXT,
    "reasonDetail" TEXT,
    "internalNotes" TEXT,
    "isStockItem" BOOLEAN NOT NULL DEFAULT true,
    "requiresStockMovement" BOOLEAN NOT NULL DEFAULT true,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "returnedQuantityScaled" BIGINT NOT NULL,
    "returnedBaseQuantityScaled" BIGINT NOT NULL,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "originalUnitPriceScaled" BIGINT NOT NULL,
    "returnUnitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "grossAmountMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "lineTotalMinor" BIGINT NOT NULL,
    "taxCategoryCodeSnapshot" TEXT,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateNumeratorSnapshot" BIGINT,
    "taxRateDenominatorSnapshot" BIGINT,
    "taxCalculationSnapshot" JSONB,
    "originalInvoiceCurrencyCode" TEXT NOT NULL,
    "lotNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "expiryDateSnapshot" DATETIME,
    "supplierReturnReasonCode" TEXT,
    "sourceEventId" TEXT,
    "sourceLineReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseReturnLine_tenantId_legalEntityId_branchId_originalPurchaseInvoiceId_purchaseReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "originalPurchaseInvoiceId", "purchaseReturnId") REFERENCES "PurchaseReturn" ("tenantId", "legalEntityId", "branchId", "originalPurchaseInvoiceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturnLine_tenantId_legalEntityId_branchId_originalPurchaseInvoiceId_originalPurchaseInvoiceLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "originalPurchaseInvoiceId", "originalPurchaseInvoiceLineId") REFERENCES "PurchaseInvoiceLine" ("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturnLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturnLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturnLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturnLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "PurchaseReturnLine_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SavedReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "ownerMembershipId" TEXT NOT NULL,
    "reportKey" TEXT NOT NULL,
    "reportCode" TEXT,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "dataSource" TEXT NOT NULL,
    "calculationBasis" TEXT NOT NULL DEFAULT 'POSTED_ONLY',
    "isSystemReport" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "allowManualExecution" BOOLEAN NOT NULL DEFAULT true,
    "allowScheduling" BOOLEAN NOT NULL DEFAULT true,
    "allowExport" BOOLEAN NOT NULL DEFAULT true,
    "allowSharing" BOOLEAN NOT NULL DEFAULT false,
    "requiresLivePermissionCheck" BOOLEAN NOT NULL DEFAULT true,
    "requiresFreshData" BOOLEAN NOT NULL DEFAULT false,
    "containsFinancialData" BOOLEAN NOT NULL DEFAULT false,
    "containsPersonalData" BOOLEAN NOT NULL DEFAULT false,
    "containsSensitiveData" BOOLEAN NOT NULL DEFAULT false,
    "requiresReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "reportDefinition" JSONB NOT NULL,
    "reportDefinitionVersion" INTEGER NOT NULL DEFAULT 1,
    "filterDefinition" JSONB,
    "filterDefinitionVersion" INTEGER NOT NULL DEFAULT 1,
    "parameterSchema" JSONB,
    "parameterSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "columnDefinition" JSONB,
    "columnDefinitionVersion" INTEGER NOT NULL DEFAULT 1,
    "groupingDefinition" JSONB,
    "sortingDefinition" JSONB,
    "aggregationDefinition" JSONB,
    "calculationDefinition" JSONB,
    "layoutDefinition" JSONB,
    "layoutDefinitionVersion" INTEGER NOT NULL DEFAULT 1,
    "visualizationSettings" JSONB,
    "visualizationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "allowedScopeDefinition" JSONB,
    "allowedScopeVersion" INTEGER NOT NULL DEFAULT 1,
    "permissionPolicyKey" TEXT,
    "permissionPolicyVersion" INTEGER,
    "requiredPermissionCodes" JSONB,
    "authorizedRoleKeys" JSONB,
    "defaultCurrencyCode" TEXT,
    "defaultLocale" TEXT NOT NULL DEFAULT 'fa-AF',
    "defaultTimeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "defaultOutputFormat" TEXT NOT NULL DEFAULT 'PDF',
    "currencyPresentationSettings" JSONB,
    "datePresentationSettings" JSONB,
    "maximumRows" INTEGER,
    "executionTimeoutSeconds" INTEGER,
    "definitionHash" TEXT,
    "filterDefinitionHash" TEXT,
    "sourceKey" TEXT,
    "externalReference" TEXT,
    "lastSnapshotId" TEXT,
    "lastSnapshotHash" TEXT,
    "lastExecutionStatus" TEXT,
    "lastExecutionErrorCode" TEXT,
    "lastExecutionAt" DATETIME,
    "lastSuccessfulExecutionAt" DATETIME,
    "lastSourceSyncAt" DATETIME,
    "lastSourceReconciledAt" DATETIME,
    "executionCount" BIGINT NOT NULL DEFAULT 0,
    "successfulExecutionCount" BIGINT NOT NULL DEFAULT 0,
    "failedExecutionCount" BIGINT NOT NULL DEFAULT 0,
    "scheduleCount" INTEGER NOT NULL DEFAULT 0,
    "exportCount" BIGINT NOT NULL DEFAULT 0,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "approvedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "suspensionReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SavedReport_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SavedReport_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SavedReport_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SavedReport_tenantId_ownerMembershipId_fkey" FOREIGN KEY ("tenantId", "ownerMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SavedReport_defaultCurrencyCode_fkey" FOREIGN KEY ("defaultCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ReportSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "savedReportId" TEXT NOT NULL,
    "generatedByMembershipId" TEXT,
    "snapshotKey" TEXT NOT NULL,
    "snapshotNumber" BIGINT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "consistency" TEXT NOT NULL DEFAULT 'NOT_CHECKED',
    "dataSource" TEXT NOT NULL,
    "calculationBasis" TEXT NOT NULL DEFAULT 'POSTED_ONLY',
    "reportDefinitionVersionSnapshot" INTEGER NOT NULL,
    "reportDefinitionHash" TEXT NOT NULL,
    "reportVersionSnapshot" INTEGER NOT NULL,
    "reportNameSnapshot" TEXT NOT NULL,
    "filterSnapshot" JSONB,
    "filterSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "parameterSnapshot" JSONB,
    "parameterSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "scopeSnapshot" JSONB,
    "scopeSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "permissionSnapshot" JSONB,
    "permissionSnapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "queryPlanHash" TEXT,
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "reportPeriodStart" DATETIME,
    "reportPeriodEnd" DATETIME,
    "dataAsOfAt" DATETIME,
    "sourceCutoffAt" DATETIME,
    "sourceLedgerWatermark" TEXT,
    "sourceJournalWatermark" TEXT,
    "sourceStockMovementWatermark" TEXT,
    "sourceSalesWatermark" TEXT,
    "sourcePurchaseWatermark" TEXT,
    "sourcePaymentWatermark" TEXT,
    "sourceSyncCheckpointId" TEXT,
    "sourceSyncCheckpointHash" TEXT,
    "sourceLedgerReconciledAt" DATETIME,
    "sourceStockReconciledAt" DATETIME,
    "sourceLastSyncedAt" DATETIME,
    "sourceHasPendingEvents" BOOLEAN NOT NULL DEFAULT false,
    "sourceHasUnresolvedConflicts" BOOLEAN NOT NULL DEFAULT false,
    "isFinanciallyReconciled" BOOLEAN NOT NULL DEFAULT false,
    "isStockReconciled" BOOLEAN NOT NULL DEFAULT false,
    "hasPartialData" BOOLEAN NOT NULL DEFAULT false,
    "hasStaleData" BOOLEAN NOT NULL DEFAULT false,
    "rowCount" BIGINT NOT NULL DEFAULT 0,
    "columnCount" INTEGER NOT NULL DEFAULT 0,
    "sourceRecordCount" BIGINT,
    "processedRecordCount" BIGINT NOT NULL DEFAULT 0,
    "currencyTotalsSnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "aggregateResultsSnapshot" JSONB,
    "aggregateResultsVersion" INTEGER NOT NULL DEFAULT 1,
    "resultPreview" JSONB,
    "resultPreviewVersion" INTEGER NOT NULL DEFAULT 1,
    "resultStorageReference" TEXT,
    "resultStorageProviderKey" TEXT,
    "resultContentHash" TEXT,
    "resultSizeBytes" BIGINT,
    "snapshotManifest" JSONB,
    "snapshotManifestVersion" INTEGER NOT NULL DEFAULT 1,
    "snapshotHash" TEXT,
    "manifestHash" TEXT,
    "hashAlgorithm" TEXT NOT NULL DEFAULT 'SHA-256',
    "canonicalizationVersion" INTEGER NOT NULL DEFAULT 1,
    "isEncrypted" BOOLEAN NOT NULL DEFAULT true,
    "encryptionKeyReference" TEXT,
    "encryptionVersion" INTEGER,
    "isImmutable" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "requiresReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "executionReference" TEXT,
    "backgroundJobId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "originNodeKey" TEXT,
    "originDeviceId" TEXT,
    "failureCode" TEXT,
    "failureDetail" TEXT,
    "invalidationReasonCode" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generationStartedAt" DATETIME,
    "generatedAt" DATETIME,
    "consistencyCheckedAt" DATETIME,
    "reconciledAt" DATETIME,
    "finalizedAt" DATETIME,
    "invalidatedAt" DATETIME,
    "failedAt" DATETIME,
    "expiresAt" DATETIME,
    "retentionUntil" DATETIME,
    "archivedAt" DATETIME,
    "lastVerifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReportSnapshot_tenantId_savedReportId_fkey" FOREIGN KEY ("tenantId", "savedReportId") REFERENCES "SavedReport" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportSnapshot_tenantId_generatedByMembershipId_fkey" FOREIGN KEY ("tenantId", "generatedByMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ReportSchedule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "savedReportId" TEXT NOT NULL,
    "ownerMembershipId" TEXT NOT NULL,
    "scheduleKey" TEXT NOT NULL,
    "scheduleCode" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "frequency" TEXT NOT NULL,
    "cronExpression" TEXT,
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "scheduledHour" INTEGER,
    "scheduledMinute" INTEGER,
    "dayOfWeek" INTEGER,
    "dayOfMonth" INTEGER,
    "monthOfYear" INTEGER,
    "intervalValue" INTEGER NOT NULL DEFAULT 1,
    "scheduleStartAt" DATETIME,
    "scheduleEndAt" DATETIME,
    "nextRunAt" DATETIME,
    "lastRunAt" DATETIME,
    "lastSuccessfulRunAt" DATETIME,
    "lastSnapshotId" TEXT,
    "lastExportId" TEXT,
    "outputFormat" TEXT NOT NULL DEFAULT 'PDF',
    "destination" TEXT NOT NULL DEFAULT 'SECURE_DOWNLOAD',
    "destinationSettings" JSONB,
    "destinationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "filterOverride" JSONB,
    "filterOverrideVersion" INTEGER NOT NULL DEFAULT 1,
    "parameterOverride" JSONB,
    "parameterOverrideVersion" INTEGER NOT NULL DEFAULT 1,
    "executionScopeSnapshot" JSONB,
    "executionScopeVersion" INTEGER NOT NULL DEFAULT 1,
    "requiredPermissionCodes" JSONB,
    "requireFreshPermissionCheck" BOOLEAN NOT NULL DEFAULT true,
    "requireFreshData" BOOLEAN NOT NULL DEFAULT false,
    "requireFinancialReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "requireStockReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialData" BOOLEAN NOT NULL DEFAULT false,
    "allowStaleData" BOOLEAN NOT NULL DEFAULT false,
    "requireEncryptedExport" BOOLEAN NOT NULL DEFAULT true,
    "requireAuthorizedDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflineGeneration" BOOLEAN NOT NULL DEFAULT false,
    "allowAutomaticRetry" BOOLEAN NOT NULL DEFAULT true,
    "maximumRetryCount" INTEGER NOT NULL DEFAULT 3,
    "retryDelaySeconds" INTEGER NOT NULL DEFAULT 300,
    "executionTimeoutSeconds" INTEGER,
    "maximumRows" INTEGER,
    "maximumExportSizeBytes" BIGINT,
    "consecutiveFailureCount" INTEGER NOT NULL DEFAULT 0,
    "runCount" BIGINT NOT NULL DEFAULT 0,
    "successfulRunCount" BIGINT NOT NULL DEFAULT 0,
    "failedRunCount" BIGINT NOT NULL DEFAULT 0,
    "lastErrorCode" TEXT,
    "lastErrorDetail" TEXT,
    "lastRunKey" TEXT,
    "lastExecutionReference" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "pausedById" TEXT,
    "resumedById" TEXT,
    "originDeviceId" TEXT,
    "statusReasonCode" TEXT,
    "internalNotes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "pausedAt" DATETIME,
    "resumedAt" DATETIME,
    "suspendedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReportSchedule_tenantId_savedReportId_fkey" FOREIGN KEY ("tenantId", "savedReportId") REFERENCES "SavedReport" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportSchedule_tenantId_ownerMembershipId_fkey" FOREIGN KEY ("tenantId", "ownerMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ReportExport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "savedReportId" TEXT NOT NULL,
    "reportSnapshotId" TEXT NOT NULL,
    "reportScheduleId" TEXT,
    "requestedByMembershipId" TEXT,
    "requestedByUserId" TEXT,
    "parentExportId" TEXT,
    "exportKey" TEXT NOT NULL,
    "exportNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "format" TEXT NOT NULL DEFAULT 'PDF',
    "destination" TEXT NOT NULL DEFAULT 'SECURE_DOWNLOAD',
    "classification" TEXT NOT NULL DEFAULT 'CONFIDENTIAL',
    "fileName" TEXT,
    "fileExtension" TEXT,
    "mimeType" TEXT,
    "fileSizeBytes" BIGINT,
    "fileContentSha256" TEXT,
    "storageProviderKey" TEXT,
    "storageObjectReference" TEXT,
    "storageObjectVersion" TEXT,
    "storageRegionCode" TEXT,
    "isEncrypted" BOOLEAN NOT NULL DEFAULT true,
    "encryptionAlgorithm" TEXT,
    "encryptionKeyReference" TEXT,
    "encryptionVersion" INTEGER,
    "isCompressed" BOOLEAN NOT NULL DEFAULT false,
    "compressionAlgorithm" TEXT,
    "signedDownloadReference" TEXT,
    "downloadTokenHash" TEXT,
    "allowDownload" BOOLEAN NOT NULL DEFAULT true,
    "allowSharing" BOOLEAN NOT NULL DEFAULT false,
    "requireAuthentication" BOOLEAN NOT NULL DEFAULT true,
    "requireFreshPermissionCheck" BOOLEAN NOT NULL DEFAULT true,
    "requireDownloadAudit" BOOLEAN NOT NULL DEFAULT true,
    "containsFinancialData" BOOLEAN NOT NULL DEFAULT false,
    "containsPersonalData" BOOLEAN NOT NULL DEFAULT false,
    "containsSensitiveData" BOOLEAN NOT NULL DEFAULT false,
    "sourceReportDefinitionHash" TEXT,
    "sourceSnapshotHash" TEXT,
    "sourceDataAsOfAt" DATETIME,
    "sourceLastSyncedAt" DATETIME,
    "sourceConsistency" TEXT NOT NULL DEFAULT 'NOT_CHECKED',
    "isPartialData" BOOLEAN NOT NULL DEFAULT false,
    "isStaleData" BOOLEAN NOT NULL DEFAULT false,
    "rowCount" BIGINT,
    "columnCount" INTEGER,
    "currencyTotalsSnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "locale" TEXT NOT NULL DEFAULT 'fa-AF',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "renderSettingsSnapshot" JSONB,
    "renderSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "exportManifest" JSONB,
    "exportManifestVersion" INTEGER NOT NULL DEFAULT 1,
    "manifestHash" TEXT,
    "deliveryReference" TEXT,
    "deliveryStatusCode" TEXT,
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "maximumDownloadCount" INTEGER,
    "lastDownloadedByMembershipId" TEXT,
    "backgroundJobId" TEXT,
    "executionReference" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "originDeviceId" TEXT,
    "originNodeKey" TEXT,
    "failureCode" TEXT,
    "failureDetail" TEXT,
    "cancellationReasonCode" TEXT,
    "expirationReasonCode" TEXT,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReference" TEXT,
    "retentionPolicyKey" TEXT,
    "retentionUntil" DATETIME,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "queuedAt" DATETIME,
    "generationStartedAt" DATETIME,
    "generatedAt" DATETIME,
    "readyAt" DATETIME,
    "deliveryRequestedAt" DATETIME,
    "deliveredAt" DATETIME,
    "firstDownloadedAt" DATETIME,
    "lastDownloadedAt" DATETIME,
    "expiresAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "archivedAt" DATETIME,
    "lastVerifiedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReportExport_tenantId_savedReportId_fkey" FOREIGN KEY ("tenantId", "savedReportId") REFERENCES "SavedReport" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportExport_tenantId_savedReportId_reportSnapshotId_fkey" FOREIGN KEY ("tenantId", "savedReportId", "reportSnapshotId") REFERENCES "ReportSnapshot" ("tenantId", "savedReportId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportExport_tenantId_savedReportId_reportScheduleId_fkey" FOREIGN KEY ("tenantId", "savedReportId", "reportScheduleId") REFERENCES "ReportSchedule" ("tenantId", "savedReportId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportExport_tenantId_requestedByMembershipId_fkey" FOREIGN KEY ("tenantId", "requestedByMembershipId") REFERENCES "UserMembership" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportExport_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ReportExport_tenantId_parentExportId_fkey" FOREIGN KEY ("tenantId", "parentExportId") REFERENCES "ReportExport" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SalesOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerPartyId" TEXT NOT NULL,
    "fulfillmentWarehouseId" TEXT,
    "orderCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "fulfillmentPolicy" TEXT NOT NULL DEFAULT 'RESERVE_BEFORE_DELIVERY',
    "customerReference" TEXT,
    "quotationReference" TEXT,
    "purchaseOrderReference" TEXT,
    "customerCodeSnapshot" TEXT,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerContactSnapshot" JSONB,
    "customerBillingAddressSnapshot" JSONB,
    "customerShippingAddressSnapshot" JSONB,
    "customerTaxIdSnapshot" TEXT,
    "description" TEXT,
    "customerNotes" TEXT,
    "deliveryInstructions" TEXT,
    "internalNotes" TEXT,
    "paymentTermsSnapshot" JSONB,
    "creditTermsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "currencyTotalsSnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "orderDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestedDeliveryAt" DATETIME,
    "promisedDeliveryAt" DATETIME,
    "expiresAt" DATETIME,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresCreditCheck" BOOLEAN NOT NULL DEFAULT false,
    "creditCheckPassed" BOOLEAN,
    "creditApprovalReference" TEXT,
    "allowPartialDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialInvoicing" BOOLEAN NOT NULL DEFAULT true,
    "allowBackorder" BOOLEAN NOT NULL DEFAULT false,
    "allowPriceOverride" BOOLEAN NOT NULL DEFAULT false,
    "isTaxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "confirmedLineCount" INTEGER NOT NULL DEFAULT 0,
    "reservedLineCount" INTEGER NOT NULL DEFAULT 0,
    "deliveredLineCount" INTEGER NOT NULL DEFAULT 0,
    "invoicedLineCount" INTEGER NOT NULL DEFAULT 0,
    "cancelledLineCount" INTEGER NOT NULL DEFAULT 0,
    "deliveryNoteCount" INTEGER NOT NULL DEFAULT 0,
    "invoiceCount" INTEGER NOT NULL DEFAULT 0,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "confirmedById" TEXT,
    "cancelledById" TEXT,
    "closedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "closingReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "confirmedAt" DATETIME,
    "firstReservedAt" DATETIME,
    "lastReservedAt" DATETIME,
    "firstDeliveredAt" DATETIME,
    "lastDeliveredAt" DATETIME,
    "firstInvoicedAt" DATETIME,
    "lastInvoicedAt" DATETIME,
    "cancelledAt" DATETIME,
    "closedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrder_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrder_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrder_tenantId_customerPartyId_fkey" FOREIGN KEY ("tenantId", "customerPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrder_tenantId_legalEntityId_branchId_fulfillmentWarehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "fulfillmentWarehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SalesOrderLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "barcodeSnapshot" TEXT,
    "description" TEXT,
    "customerNotes" TEXT,
    "internalNotes" TEXT,
    "isStockItem" BOOLEAN NOT NULL DEFAULT true,
    "requiresStockReservation" BOOLEAN NOT NULL DEFAULT true,
    "requiresDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowBackorder" BOOLEAN NOT NULL DEFAULT false,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "orderedQuantityScaled" BIGINT NOT NULL,
    "confirmedQuantityScaled" BIGINT,
    "reservedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "allocatedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "deliveredQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "invoicedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "cancelledQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "returnedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "orderedBaseQuantityScaled" BIGINT NOT NULL,
    "confirmedBaseQuantityScaled" BIGINT,
    "reservedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "deliveredBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "invoicedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "grossAmountMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "lineTotalMinor" BIGINT NOT NULL,
    "taxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "taxCategoryCodeSnapshot" TEXT,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateNumeratorSnapshot" BIGINT,
    "taxRateDenominatorSnapshot" BIGINT,
    "taxCalculationSnapshot" JSONB,
    "priceSourceReference" TEXT,
    "priceListItemIdSnapshot" TEXT,
    "discountSnapshot" JSONB,
    "requiresLotTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresExpiryCheck" BOOLEAN NOT NULL DEFAULT false,
    "preferredLotId" TEXT,
    "preferredSerialNumberId" TEXT,
    "expectedDeliveryAt" DATETIME,
    "promisedDeliveryAt" DATETIME,
    "sourceEventId" TEXT,
    "sourceLineReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "confirmedAt" DATETIME,
    "firstReservedAt" DATETIME,
    "lastReservedAt" DATETIME,
    "firstDeliveredAt" DATETIME,
    "lastDeliveredAt" DATETIME,
    "firstInvoicedAt" DATETIME,
    "lastInvoicedAt" DATETIME,
    "cancelledAt" DATETIME,
    "closedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesOrderLine_tenantId_legalEntityId_branchId_salesOrderId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesOrderId") REFERENCES "SalesOrder" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrderLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrderLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrderLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesOrderLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DeliveryNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "customerPartyId" TEXT NOT NULL,
    "salesOrderId" TEXT,
    "deliveryCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'SALES_ORDER',
    "deliveryMethod" TEXT NOT NULL DEFAULT 'CUSTOMER_PICKUP',
    "customerReference" TEXT,
    "salesReference" TEXT,
    "shippingReference" TEXT,
    "customerCodeSnapshot" TEXT,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerContactSnapshot" JSONB,
    "deliveryAddressSnapshot" JSONB,
    "description" TEXT,
    "deliveryInstructions" TEXT,
    "driverInstructions" TEXT,
    "internalNotes" TEXT,
    "carrierName" TEXT,
    "carrierReference" TEXT,
    "trackingNumber" TEXT,
    "vehicleReference" TEXT,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "packageCount" INTEGER,
    "grossWeightGrams" BIGINT,
    "deliveryContactName" TEXT,
    "deliveryContactPhone" TEXT,
    "proofOfDeliveryReference" TEXT,
    "receiverName" TEXT,
    "receiverContact" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresProofOfDelivery" BOOLEAN NOT NULL DEFAULT false,
    "allowPartialDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowSubstitution" BOOLEAN NOT NULL DEFAULT false,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "pickedLineCount" INTEGER NOT NULL DEFAULT 0,
    "packedLineCount" INTEGER NOT NULL DEFAULT 0,
    "postedLineCount" INTEGER NOT NULL DEFAULT 0,
    "deliveredLineCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "pickedById" TEXT,
    "packedById" TEXT,
    "approvedById" TEXT,
    "postedById" TEXT,
    "dispatchedById" TEXT,
    "deliveredById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "scheduledDeliveryAt" DATETIME,
    "promisedDeliveryAt" DATETIME,
    "pickingStartedAt" DATETIME,
    "pickedAt" DATETIME,
    "packedAt" DATETIME,
    "approvedAt" DATETIME,
    "firstPostedAt" DATETIME,
    "postedAt" DATETIME,
    "dispatchedAt" DATETIME,
    "estimatedArrivalAt" DATETIME,
    "deliveredAt" DATETIME,
    "proofOfDeliveryCapturedAt" DATETIME,
    "returnedAt" DATETIME,
    "cancelledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DeliveryNote_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNote_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNote_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNote_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNote_tenantId_customerPartyId_fkey" FOREIGN KEY ("tenantId", "customerPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNote_tenantId_legalEntityId_branchId_customerPartyId_salesOrderId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "customerPartyId", "salesOrderId") REFERENCES "SalesOrder" ("tenantId", "legalEntityId", "branchId", "customerPartyId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DeliveryNoteLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "deliveryNoteId" TEXT NOT NULL,
    "salesOrderId" TEXT,
    "salesOrderLineId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "barcodeSnapshot" TEXT,
    "description" TEXT,
    "deliveryNotes" TEXT,
    "internalNotes" TEXT,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "requestedQuantityScaled" BIGINT NOT NULL,
    "pickedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "packedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "postedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "deliveredQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "returnedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "requestedBaseQuantityScaled" BIGINT NOT NULL,
    "pickedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "postedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "deliveredBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "lotId" TEXT,
    "serialNumberId" TEXT,
    "lotNumberSnapshot" TEXT,
    "batchNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "expiryDateSnapshot" DATETIME,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "requiresLotTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresExpiryCheck" BOOLEAN NOT NULL DEFAULT false,
    "requiresQualityInspection" BOOLEAN NOT NULL DEFAULT false,
    "qualityInspectionPassed" BOOLEAN,
    "qualityInspectionReference" TEXT,
    "proofOfDeliveryReference" TEXT,
    "sourceStockMovementId" TEXT,
    "sourceStockMovementEventId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "discrepancyReasonCode" TEXT,
    "rejectionReasonCode" TEXT,
    "damageReasonCode" TEXT,
    "pickedById" TEXT,
    "packedById" TEXT,
    "approvedById" TEXT,
    "postedById" TEXT,
    "deliveredById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "firstPickedAt" DATETIME,
    "lastPickedAt" DATETIME,
    "packedAt" DATETIME,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "deliveredAt" DATETIME,
    "rejectedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DeliveryNoteLine_tenantId_legalEntityId_branchId_warehouseId_deliveryNoteId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "deliveryNoteId") REFERENCES "DeliveryNote" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNoteLine_tenantId_legalEntityId_branchId_salesOrderId_salesOrderLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesOrderId", "salesOrderLineId") REFERENCES "SalesOrderLine" ("tenantId", "legalEntityId", "branchId", "salesOrderId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNoteLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNoteLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DeliveryNoteLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SalesInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerPartyId" TEXT,
    "salesOrderId" TEXT,
    "deliveryNoteId" TEXT,
    "invoiceCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "type" TEXT NOT NULL DEFAULT 'RETAIL',
    "customerReference" TEXT,
    "purchaseOrderReference" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "customerCodeSnapshot" TEXT,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerAddressSnapshot" JSONB,
    "customerContactSnapshot" JSONB,
    "customerTaxIdSnapshot" TEXT,
    "billingAddressSnapshot" JSONB,
    "shippingAddressSnapshot" JSONB,
    "description" TEXT,
    "customerNotes" TEXT,
    "internalNotes" TEXT,
    "termsAndConditions" TEXT,
    "paymentTermsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "discountSummarySnapshot" JSONB,
    "currencyTotalsSnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "invoiceDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountingDate" DATETIME,
    "dueDate" DATETIME,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "requiresCreditCheck" BOOLEAN NOT NULL DEFAULT false,
    "creditCheckPassed" BOOLEAN,
    "allowPartialPayment" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialDelivery" BOOLEAN NOT NULL DEFAULT true,
    "isTaxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "postedLineCount" INTEGER NOT NULL DEFAULT 0,
    "currencyTotalCount" INTEGER NOT NULL DEFAULT 0,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "posSessionId" TEXT,
    "posTerminalId" TEXT,
    "cashierUserId" TEXT,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "voidedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "creditApprovalReference" TEXT,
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
    "firstPaymentAt" DATETIME,
    "lastPaymentAt" DATETIME,
    "lastReturnAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesInvoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoice_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoice_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoice_tenantId_customerPartyId_fkey" FOREIGN KEY ("tenantId", "customerPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoice_tenantId_legalEntityId_branchId_salesOrderId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesOrderId") REFERENCES "SalesOrder" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoice_tenantId_legalEntityId_branchId_deliveryNoteId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "deliveryNoteId") REFERENCES "DeliveryNote" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SalesInvoiceLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "salesInvoiceId" TEXT NOT NULL,
    "salesOrderId" TEXT,
    "salesOrderLineId" TEXT,
    "deliveryNoteId" TEXT,
    "deliveryNoteLineId" TEXT,
    "warehouseId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "barcodeSnapshot" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "isStockItem" BOOLEAN NOT NULL DEFAULT true,
    "requiresStockMovement" BOOLEAN NOT NULL DEFAULT true,
    "isTaxIncluded" BOOLEAN NOT NULL DEFAULT false,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "invoicedQuantityScaled" BIGINT NOT NULL,
    "invoicedBaseQuantityScaled" BIGINT NOT NULL,
    "deliveredQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "returnedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "unitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "grossAmountMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "lineTotalMinor" BIGINT NOT NULL,
    "taxCategoryCodeSnapshot" TEXT,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateNumeratorSnapshot" BIGINT,
    "taxRateDenominatorSnapshot" BIGINT,
    "taxCalculationSnapshot" JSONB,
    "priceSourceReference" TEXT,
    "priceListItemIdSnapshot" TEXT,
    "discountSnapshot" JSONB,
    "costBasisMinor" BIGINT,
    "costCurrencyCode" TEXT,
    "valuationMethodSnapshot" TEXT,
    "lotNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "expiryDateSnapshot" DATETIME,
    "requiresLotTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresExpiryCheck" BOOLEAN NOT NULL DEFAULT false,
    "sourceEventId" TEXT,
    "sourceLineReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesInvoiceLine_tenantId_legalEntityId_branchId_salesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_tenantId_legalEntityId_branchId_salesOrderId_salesOrderLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesOrderId", "salesOrderLineId") REFERENCES "SalesOrderLine" ("tenantId", "legalEntityId", "branchId", "salesOrderId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_tenantId_legalEntityId_branchId_deliveryNoteId_deliveryNoteLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "deliveryNoteId", "deliveryNoteLineId") REFERENCES "DeliveryNoteLine" ("tenantId", "legalEntityId", "branchId", "deliveryNoteId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesInvoiceLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SalesInvoiceCurrencyTotal" (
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

-- CreateTable
CREATE TABLE "SalesReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "originalSalesInvoiceId" TEXT NOT NULL,
    "customerPartyId" TEXT,
    "returnCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL DEFAULT 'OTHER',
    "returnDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountingDate" DATETIME,
    "customerReference" TEXT,
    "customerReturnReference" TEXT,
    "description" TEXT,
    "reasonDetail" TEXT,
    "internalNotes" TEXT,
    "customerNameSnapshot" TEXT NOT NULL,
    "customerAddressSnapshot" JSONB,
    "customerTaxIdSnapshot" TEXT,
    "currencyTotalsSnapshot" JSONB,
    "taxSummarySnapshot" JSONB,
    "refundSummarySnapshot" JSONB,
    "currencyTotalsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "requiresOriginalInvoice" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialReturn" BOOLEAN NOT NULL DEFAULT true,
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
    "lastRefundAt" DATETIME,
    "lastSettledAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesReturn_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturn_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturn_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturn_tenantId_customerPartyId_fkey" FOREIGN KEY ("tenantId", "customerPartyId") REFERENCES "Party" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturn_tenantId_legalEntityId_branchId_originalSalesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "originalSalesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SalesReturnLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "salesReturnId" TEXT NOT NULL,
    "originalSalesInvoiceId" TEXT NOT NULL,
    "originalSalesInvoiceLineId" TEXT NOT NULL,
    "warehouseId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "currencyCode" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL DEFAULT 'OTHER',
    "disposition" TEXT NOT NULL DEFAULT 'QUARANTINE',
    "condition" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "variantNameSnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "barcodeSnapshot" TEXT,
    "description" TEXT,
    "reasonDetail" TEXT,
    "internalNotes" TEXT,
    "isStockItem" BOOLEAN NOT NULL DEFAULT true,
    "requiresStockMovement" BOOLEAN NOT NULL DEFAULT false,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "returnedQuantityScaled" BIGINT NOT NULL,
    "acceptedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "restockQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quarantineQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "scrapQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "returnedBaseQuantityScaled" BIGINT NOT NULL,
    "acceptedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "restockBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quarantineBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "scrapBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "originalUnitPriceScaled" BIGINT NOT NULL,
    "returnUnitPriceScaled" BIGINT NOT NULL,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "grossAmountMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "taxableAmountMinor" BIGINT NOT NULL,
    "taxMinor" BIGINT NOT NULL DEFAULT 0,
    "lineTotalMinor" BIGINT NOT NULL,
    "originalInvoiceCurrencyCode" TEXT NOT NULL,
    "taxCategoryCodeSnapshot" TEXT,
    "taxRuleCodeSnapshot" TEXT,
    "taxRateNumeratorSnapshot" BIGINT,
    "taxRateDenominatorSnapshot" BIGINT,
    "taxCalculationSnapshot" JSONB,
    "originalDiscountSnapshot" JSONB,
    "lotNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "expiryDateSnapshot" DATETIME,
    "requiresLotVerification" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialVerification" BOOLEAN NOT NULL DEFAULT false,
    "qualityInspectionRequired" BOOLEAN NOT NULL DEFAULT false,
    "qualityInspectionPassed" BOOLEAN,
    "qualityInspectionReference" TEXT,
    "sourceEventId" TEXT,
    "sourceLineReference" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "inspectedAt" DATETIME,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "reversedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SalesReturnLine_tenantId_legalEntityId_branchId_originalSalesInvoiceId_salesReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "originalSalesInvoiceId", "salesReturnId") REFERENCES "SalesReturn" ("tenantId", "legalEntityId", "branchId", "originalSalesInvoiceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturnLine_tenantId_legalEntityId_branchId_originalSalesInvoiceId_originalSalesInvoiceLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "originalSalesInvoiceId", "originalSalesInvoiceLineId") REFERENCES "SalesInvoiceLine" ("tenantId", "legalEntityId", "branchId", "salesInvoiceId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturnLine_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturnLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturnLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturnLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SalesReturnLine_currencyCode_fkey" FOREIGN KEY ("currencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tenantId" TEXT,
    "deviceId" TEXT,
    "authenticatorId" TEXT,
    "sessionType" TEXT NOT NULL DEFAULT 'DESKTOP',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "accessTokenHash" TEXT,
    "refreshTokenHash" TEXT,
    "refreshTokenFamilyId" TEXT,
    "refreshTokenVersion" INTEGER NOT NULL DEFAULT 1,
    "authenticationMethod" TEXT,
    "authenticationLevel" INTEGER NOT NULL DEFAULT 1,
    "mfaSatisfied" BOOLEAN NOT NULL DEFAULT false,
    "credentialVersion" INTEGER NOT NULL DEFAULT 1,
    "authorizationVersion" INTEGER NOT NULL DEFAULT 1,
    "clientInstanceId" TEXT,
    "clientVersion" TEXT,
    "operatingSystem" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "ipAddressHash" TEXT,
    "lastKnownLocale" TEXT,
    "lastKnownTimeZone" TEXT,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authenticatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastValidatedAt" DATETIME,
    "accessExpiresAt" DATETIME,
    "refreshExpiresAt" DATETIME,
    "absoluteExpiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "revocationReasonCode" TEXT,
    "revokedBySessionId" TEXT,
    "compromisedAt" DATETIME,
    "compromiseReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserSession_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserSession_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserSession_authenticatorId_fkey" FOREIGN KEY ("authenticatorId") REFERENCES "UserAuthenticator" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserSession_revokedBySessionId_fkey" FOREIGN KEY ("revokedBySessionId") REFERENCES "UserSession" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "AuthChallenge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "sessionId" TEXT,
    "deviceId" TEXT,
    "challengeType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "challengeTokenHash" TEXT,
    "verificationCodeHash" TEXT,
    "challengeNonceHash" TEXT,
    "destinationHash" TEXT,
    "destinationHint" TEXT,
    "purposeKey" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "requestId" TEXT,
    "clientInstanceId" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "resendCount" INTEGER NOT NULL DEFAULT 0,
    "maxResends" INTEGER NOT NULL DEFAULT 3,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "lastAttemptAt" DATETIME,
    "lastResentAt" DATETIME,
    "verifiedAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "failureReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "ipAddressHash" TEXT,
    "userAgentHash" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AuthChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuthChallenge_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "UserSession" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "AuthChallenge_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserAuthenticator" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "authenticatorType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "name" TEXT,
    "description" TEXT,
    "credentialId" TEXT,
    "publicKey" TEXT,
    "publicKeyAlgorithm" TEXT,
    "rpId" TEXT,
    "aaguid" TEXT,
    "transports" JSONB,
    "signCount" BIGINT NOT NULL DEFAULT 0,
    "userVerificationRequired" BOOLEAN NOT NULL DEFAULT false,
    "backupEligible" BOOLEAN NOT NULL DEFAULT false,
    "backupState" BOOLEAN NOT NULL DEFAULT false,
    "secretStorageRef" TEXT,
    "secretKeyVersion" INTEGER,
    "issuer" TEXT,
    "accountLabel" TEXT,
    "algorithm" TEXT,
    "digits" INTEGER,
    "periodSeconds" INTEGER,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "registrationChallengeHash" TEXT,
    "registrationExpiresAt" DATETIME,
    "lastUsedAt" DATETIME,
    "lastVerifiedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "revokedAt" DATETIME,
    "revocationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserAuthenticator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "RecoveryCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "generationId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "hashAlgorithm" TEXT NOT NULL DEFAULT 'HMAC-SHA256',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME,
    "usedAt" DATETIME,
    "usedFromDeviceId" TEXT,
    "usedFromSessionId" TEXT,
    "revokedAt" DATETIME,
    "revocationReasonCode" TEXT,
    CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RecoveryCode_usedFromDeviceId_fkey" FOREIGN KEY ("usedFromDeviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "RecoveryCode_userId_usedFromSessionId_fkey" FOREIGN KEY ("userId", "usedFromSessionId") REFERENCES "UserSession" ("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "CredentialEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT,
    "deviceId" TEXT,
    "authenticatorId" TEXT,
    "challengeId" TEXT,
    "eventType" TEXT NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'INFORMATIONAL',
    "eventCode" TEXT,
    "reasonCode" TEXT,
    "credentialVersion" INTEGER,
    "authenticationLevel" INTEGER,
    "ipAddressHash" TEXT,
    "userAgentHash" TEXT,
    "clientInstanceId" TEXT,
    "requestId" TEXT,
    "correlationId" TEXT,
    "metadata" JSONB,
    "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CredentialEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CredentialEvent_userId_sessionId_fkey" FOREIGN KEY ("userId", "sessionId") REFERENCES "UserSession" ("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CredentialEvent_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CredentialEvent_userId_authenticatorId_fkey" FOREIGN KEY ("userId", "authenticatorId") REFERENCES "UserAuthenticator" ("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "CredentialEvent_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "AuthChallenge" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "TenantSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "defaultCurrencyCode" TEXT NOT NULL DEFAULT 'AFN',
    "defaultLocale" TEXT NOT NULL DEFAULT 'fa-AF',
    "defaultTimeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "defaultCountryCode" TEXT NOT NULL DEFAULT 'AF',
    "supportedLocales" JSONB,
    "localeSettingsSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "allowMultiLegalEntity" BOOLEAN NOT NULL DEFAULT true,
    "allowMultiBranch" BOOLEAN NOT NULL DEFAULT true,
    "allowCrossBranchReporting" BOOLEAN NOT NULL DEFAULT true,
    "requireMfaForAdministrators" BOOLEAN NOT NULL DEFAULT false,
    "requireDeviceApproval" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflineOperation" BOOLEAN NOT NULL DEFAULT true,
    "allowPublicProfileDirectory" BOOLEAN NOT NULL DEFAULT false,
    "allowExternalConnections" BOOLEAN NOT NULL DEFAULT false,
    "offlineAuthorizationMaxAgeHours" INTEGER,
    "deviceInvitationExpiryMinutes" INTEGER NOT NULL DEFAULT 60,
    "sessionAbsoluteMaxAgeHours" INTEGER,
    "mediaRetentionDays" INTEGER,
    "auditRetentionDays" INTEGER,
    "inactiveSessionRetentionDays" INTEGER,
    "securityPolicy" JSONB,
    "syncPolicy" JSONB,
    "retentionPolicy" JSONB,
    "featureSettings" JSONB,
    "securityPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "syncPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "retentionPolicyVersion" INTEGER NOT NULL DEFAULT 1,
    "featureSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TenantSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TenantSettings_defaultCurrencyCode_fkey" FOREIGN KEY ("defaultCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "LegalEntitySettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "functionalCurrencyCode" TEXT NOT NULL DEFAULT 'AFN',
    "defaultCurrencyCode" TEXT NOT NULL DEFAULT 'AFN',
    "defaultLocale" TEXT NOT NULL DEFAULT 'fa-AF',
    "defaultTimeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "fiscalCalendarType" TEXT NOT NULL DEFAULT 'GREGORIAN',
    "fiscalYearStartMonth" INTEGER NOT NULL DEFAULT 1,
    "fiscalYearStartDay" INTEGER NOT NULL DEFAULT 1,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "unitPriceScale" INTEGER NOT NULL DEFAULT 6,
    "moneyRoundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
    "taxRoundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
    "inventoryValuationMethod" TEXT NOT NULL DEFAULT 'WEIGHTED_AVERAGE',
    "allowNegativeStock" BOOLEAN NOT NULL DEFAULT false,
    "allowCrossBranchTransfers" BOOLEAN NOT NULL DEFAULT true,
    "allowBackdatedPosting" BOOLEAN NOT NULL DEFAULT false,
    "requireApprovalForReturns" BOOLEAN NOT NULL DEFAULT false,
    "requireApprovalForStockAdjustments" BOOLEAN NOT NULL DEFAULT true,
    "allowMultiCurrencyInvoices" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialPayments" BOOLEAN NOT NULL DEFAULT true,
    "allowOverpayments" BOOLEAN NOT NULL DEFAULT false,
    "allowAutomaticCurrencyConversion" BOOLEAN NOT NULL DEFAULT false,
    "requireBalancedJournalEntries" BOOLEAN NOT NULL DEFAULT true,
    "requireOpenAccountingPeriod" BOOLEAN NOT NULL DEFAULT true,
    "requireStockMovementForTrackedProducts" BOOLEAN NOT NULL DEFAULT true,
    "defaultInvoiceNumberWidth" INTEGER NOT NULL DEFAULT 6,
    "requireBranchCodeInDocumentNumber" BOOLEAN NOT NULL DEFAULT true,
    "requireIssuerCodeInOfflineDocumentNumber" BOOLEAN NOT NULL DEFAULT true,
    "taxSettings" JSONB,
    "accountingSettings" JSONB,
    "inventorySettings" JSONB,
    "documentSettings" JSONB,
    "taxSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "accountingSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "inventorySettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "documentSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LegalEntitySettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LegalEntitySettings_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LegalEntitySettings_functionalCurrencyCode_fkey" FOREIGN KEY ("functionalCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "LegalEntitySettings_defaultCurrencyCode_fkey" FOREIGN KEY ("defaultCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "BranchSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "defaultCurrencyCode" TEXT,
    "defaultLocale" TEXT,
    "defaultTimeZone" TEXT,
    "allowOfflineSales" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflinePurchases" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflinePayments" BOOLEAN NOT NULL DEFAULT true,
    "allowOfflineStockMovements" BOOLEAN NOT NULL DEFAULT true,
    "allowBranchPriceOverride" BOOLEAN NOT NULL DEFAULT true,
    "requireManagerForPriceOverride" BOOLEAN NOT NULL DEFAULT false,
    "requireManagerForDiscount" BOOLEAN NOT NULL DEFAULT false,
    "requireManagerForReturns" BOOLEAN NOT NULL DEFAULT false,
    "allowNegativeStockOverride" BOOLEAN NOT NULL DEFAULT false,
    "requireStockAvailabilityCheck" BOOLEAN NOT NULL DEFAULT true,
    "requireOpenPosSession" BOOLEAN NOT NULL DEFAULT true,
    "requireCashDrawerReconciliation" BOOLEAN NOT NULL DEFAULT true,
    "allowMultiplePosTerminals" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialDelivery" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialGoodsReceipt" BOOLEAN NOT NULL DEFAULT true,
    "autoPrintSalesReceipt" BOOLEAN NOT NULL DEFAULT false,
    "autoPrintPurchaseReceipt" BOOLEAN NOT NULL DEFAULT false,
    "businessDayCutoverMinutes" INTEGER NOT NULL DEFAULT 0,
    "offlineGracePeriodMinutes" INTEGER,
    "receiptSettings" JSONB,
    "posSettings" JSONB,
    "inventorySettings" JSONB,
    "notificationSettings" JSONB,
    "dashboardSettings" JSONB,
    "receiptSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "posSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "inventorySettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "notificationSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "dashboardSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BranchSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchSettings_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchSettings_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "BranchSettings_defaultCurrencyCode_fkey" FOREIGN KEY ("defaultCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Currency" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "numericCode" TEXT,
    "name" TEXT NOT NULL,
    "nativeName" TEXT,
    "symbol" TEXT,
    "narrowSymbol" TEXT,
    "minorUnits" INTEGER NOT NULL DEFAULT 2,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isIso4217" BOOLEAN NOT NULL DEFAULT true,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "introducedAt" DATETIME,
    "retiredAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "baseCurrencyCode" TEXT NOT NULL,
    "quoteCurrencyCode" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "sourceName" TEXT,
    "sourceReference" TEXT,
    "sourceType" TEXT NOT NULL DEFAULT 'MANUAL',
    "rateNumerator" BIGINT NOT NULL,
    "rateDenominator" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "observedAt" DATETIME,
    "approvedAt" DATETIME,
    "supersededAt" DATETIME,
    "revokedAt" DATETIME,
    "approvalReference" TEXT,
    "revocationReasonCode" TEXT,
    "description" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExchangeRate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExchangeRate_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExchangeRate_baseCurrencyCode_fkey" FOREIGN KEY ("baseCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ExchangeRate_quoteCurrencyCode_fkey" FOREIGN KEY ("quoteCurrencyCode") REFERENCES "Currency" ("code") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "DocumentSequence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "fiscalYearId" TEXT,
    "documentType" TEXT NOT NULL,
    "seriesKey" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL DEFAULT 'ALL',
    "issuerKey" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "suffix" TEXT NOT NULL DEFAULT '',
    "separator" TEXT NOT NULL DEFAULT '-',
    "numberWidth" INTEGER NOT NULL DEFAULT 6,
    "nextValue" BIGINT NOT NULL DEFAULT 1,
    "increment" INTEGER NOT NULL DEFAULT 1,
    "resetPolicy" TEXT NOT NULL DEFAULT 'NEVER',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "allowManualOverride" BOOLEAN NOT NULL DEFAULT false,
    "lastIssuedAt" DATETIME,
    "lastIssuedDocumentId" TEXT,
    "lastIssuedDocumentNumber" TEXT,
    "activatedAt" DATETIME,
    "pausedAt" DATETIME,
    "closedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DocumentSequence_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentSequence_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentSequence_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "DocumentSequence_tenantId_legalEntityId_fiscalYearId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "fiscalYearId") REFERENCES "FiscalYear" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "FiscalYear" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "calendarType" TEXT NOT NULL DEFAULT 'GREGORIAN',
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kabul',
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "allowAdjustments" BOOLEAN NOT NULL DEFAULT false,
    "allowBackdatedPosting" BOOLEAN NOT NULL DEFAULT false,
    "openedAt" DATETIME,
    "closingStartedAt" DATETIME,
    "closedAt" DATETIME,
    "lockedAt" DATETIME,
    "reopenedAt" DATETIME,
    "closingReference" TEXT,
    "closingNote" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FiscalYear_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "FiscalYear_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "lotId" TEXT,
    "serialNumberId" TEXT,
    "movementType" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceEventId" TEXT NOT NULL,
    "sourceDocumentId" TEXT NOT NULL,
    "sourceLineKey" TEXT NOT NULL,
    "movementIndex" INTEGER NOT NULL DEFAULT 0,
    "sourceAggregateVersion" INTEGER,
    "sourceDocumentNumber" TEXT,
    "salesInvoiceId" TEXT,
    "salesReturnId" TEXT,
    "purchaseInvoiceId" TEXT,
    "purchaseReturnId" TEXT,
    "goodsReceiptId" TEXT,
    "stockTransferId" TEXT,
    "stockAdjustmentId" TEXT,
    "stockCountId" TEXT,
    "quantityDeltaScaled" BIGINT NOT NULL,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityDeltaScaled" BIGINT NOT NULL,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "unitCostScaled" BIGINT,
    "unitCostScale" INTEGER,
    "totalCostMinor" BIGINT,
    "costCurrencyCode" TEXT,
    "valuationMethodSnapshot" TEXT,
    "reversesMovementId" TEXT,
    "reversalReasonCode" TEXT,
    "description" TEXT,
    "reasonCode" TEXT,
    "referenceNumber" TEXT,
    "lotNumberSnapshot" TEXT,
    "serialNumberSnapshot" TEXT,
    "actorUserId" TEXT,
    "originDeviceId" TEXT,
    "originBranchId" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "effectiveAt" DATETIME NOT NULL,
    "postedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_productId_lotId_fkey" FOREIGN KEY ("tenantId", "productId", "lotId") REFERENCES "StockLot" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_productId_serialNumberId_fkey" FOREIGN KEY ("tenantId", "productId", "serialNumberId") REFERENCES "SerialNumber" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_salesInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesInvoiceId") REFERENCES "SalesInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_salesReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "salesReturnId") REFERENCES "SalesReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_purchaseInvoiceId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId") REFERENCES "PurchaseInvoice" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_purchaseReturnId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "purchaseReturnId") REFERENCES "PurchaseReturn" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_goodsReceiptId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "goodsReceiptId") REFERENCES "GoodsReceipt" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_stockTransferId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "stockTransferId") REFERENCES "StockTransfer" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_warehouseId_stockAdjustmentId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockAdjustmentId") REFERENCES "StockAdjustment" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_legalEntityId_branchId_warehouseId_stockCountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockCountId") REFERENCES "StockCount" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockMovement_tenantId_reversesMovementId_fkey" FOREIGN KEY ("tenantId", "reversesMovementId") REFERENCES "StockMovement" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockBalance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "lotId" TEXT,
    "balanceKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STALE',
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "onHandQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "reservedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "availableQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quarantinedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "inventoryValueMinor" BIGINT,
    "valuationCurrencyCode" TEXT,
    "valuationMethodSnapshot" TEXT,
    "lastMovementId" TEXT,
    "lastMovementEventId" TEXT,
    "lastMovementPostedAt" DATETIME,
    "sourceEventWatermark" TEXT,
    "sourceMovementCount" BIGINT NOT NULL DEFAULT 0,
    "sourceLedgerHash" TEXT,
    "projectionVersion" INTEGER NOT NULL DEFAULT 1,
    "calculationVersion" INTEGER NOT NULL DEFAULT 1,
    "calculatedAt" DATETIME,
    "lastValidatedAt" DATETIME,
    "invalidatedAt" DATETIME,
    "rebuildStartedAt" DATETIME,
    "rebuildCompletedAt" DATETIME,
    "failureReasonCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockBalance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockBalance_tenantId_productId_lotId_fkey" FOREIGN KEY ("tenantId", "productId", "lotId") REFERENCES "StockLot" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockReservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "lotId" TEXT,
    "serialNumberId" TEXT,
    "reservationKey" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceDocumentId" TEXT NOT NULL,
    "sourceLineKey" TEXT NOT NULL,
    "salesOrderLineId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "reservedQuantityScaled" BIGINT NOT NULL,
    "fulfilledQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "releasedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseReservedQuantityScaled" BIGINT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "allowPartialFulfillment" BOOLEAN NOT NULL DEFAULT true,
    "isHardReservation" BOOLEAN NOT NULL DEFAULT true,
    "reasonCode" TEXT,
    "internalNotes" TEXT,
    "sourceEventId" TEXT,
    "originDeviceId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reservedAt" DATETIME,
    "expiresAt" DATETIME,
    "fulfilledAt" DATETIME,
    "releasedAt" DATETIME,
    "cancelledAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockReservation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_productId_lotId_fkey" FOREIGN KEY ("tenantId", "productId", "lotId") REFERENCES "StockLot" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_tenantId_productId_serialNumberId_fkey" FOREIGN KEY ("tenantId", "productId", "serialNumberId") REFERENCES "SerialNumber" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockReservation_salesOrderLineId_fkey" FOREIGN KEY ("salesOrderLineId") REFERENCES "SalesOrderLine" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "unitId" TEXT,
    "stockCountId" TEXT,
    "adjustmentCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL,
    "description" TEXT,
    "internalNotes" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "postedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "expectedMovementCount" INTEGER NOT NULL DEFAULT 0,
    "postedMovementCount" INTEGER NOT NULL DEFAULT 0,
    "effectiveAt" DATETIME,
    "requestedAt" DATETIME,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "postedAt" DATETIME,
    "cancelledAt" DATETIME,
    "archivedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockAdjustment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAdjustment_tenantId_legalEntityId_branchId_warehouseId_stockCountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockCountId") REFERENCES "StockCount" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockCount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "countCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "type" TEXT NOT NULL DEFAULT 'CYCLE',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "description" TEXT,
    "instructions" TEXT,
    "internalNotes" TEXT,
    "isBlindCount" BOOLEAN NOT NULL DEFAULT false,
    "freezeExpectedBalance" BOOLEAN NOT NULL DEFAULT true,
    "includeZeroStockProducts" BOOLEAN NOT NULL DEFAULT false,
    "allowRecount" BOOLEAN NOT NULL DEFAULT true,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "snapshotAt" DATETIME,
    "sourceMovementWatermark" TEXT,
    "sourceLedgerHash" TEXT,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "countedLineCount" INTEGER NOT NULL DEFAULT 0,
    "varianceLineCount" INTEGER NOT NULL DEFAULT 0,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "assignedToUserId" TEXT,
    "startedById" TEXT,
    "submittedById" TEXT,
    "approvedById" TEXT,
    "postedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "cancellationReasonCode" TEXT,
    "scheduledAt" DATETIME,
    "startedAt" DATETIME,
    "submittedAt" DATETIME,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "cancelledAt" DATETIME,
    "completedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockCount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCount_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCount_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCount_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCount_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockCountLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "stockCountId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "lotId" TEXT,
    "serialNumberId" TEXT,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "expectedQuantityScaled" BIGINT,
    "countedQuantityScaled" BIGINT,
    "varianceQuantityScaled" BIGINT,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "expectedBaseQuantityScaled" BIGINT,
    "countedBaseQuantityScaled" BIGINT,
    "varianceBaseQuantityScaled" BIGINT,
    "countAttemptNumber" INTEGER NOT NULL DEFAULT 0,
    "isUnexpectedItem" BOOLEAN NOT NULL DEFAULT false,
    "requiresReview" BOOLEAN NOT NULL DEFAULT false,
    "reasonCode" TEXT,
    "varianceReasonCode" TEXT,
    "internalNotes" TEXT,
    "countedById" TEXT,
    "reviewedById" TEXT,
    "approvedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "firstCountedAt" DATETIME,
    "lastCountedAt" DATETIME,
    "reviewedAt" DATETIME,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockCountLine_tenantId_legalEntityId_branchId_warehouseId_stockCountId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockCountId") REFERENCES "StockCount" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_tenantId_productId_lotId_fkey" FOREIGN KEY ("tenantId", "productId", "lotId") REFERENCES "StockLot" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockCountLine_tenantId_productId_serialNumberId_fkey" FOREIGN KEY ("tenantId", "productId", "serialNumberId") REFERENCES "SerialNumber" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncPeer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "deviceId" TEXT,
    "peerKey" TEXT NOT NULL,
    "peerCode" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_ENROLLMENT',
    "trustStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "transport" TEXT NOT NULL DEFAULT 'HTTPS',
    "endpointReference" TEXT,
    "endpointFingerprint" TEXT,
    "publicKeyFingerprint" TEXT,
    "publicKeyReference" TEXT,
    "certificateFingerprint" TEXT,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "minimumProtocolVersion" INTEGER NOT NULL DEFAULT 1,
    "maximumProtocolVersion" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "minimumSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "maximumSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "capabilities" JSONB,
    "capabilitiesVersion" INTEGER NOT NULL DEFAULT 1,
    "allowedScopes" JSONB,
    "allowedScopesVersion" INTEGER NOT NULL DEFAULT 1,
    "allowedAggregateTypes" JSONB,
    "allowedEventTypes" JSONB,
    "allowPush" BOOLEAN NOT NULL DEFAULT true,
    "allowPull" BOOLEAN NOT NULL DEFAULT true,
    "allowSnapshotTransfer" BOOLEAN NOT NULL DEFAULT false,
    "requiresSignedEvents" BOOLEAN NOT NULL DEFAULT true,
    "requiresMutualAuthentication" BOOLEAN NOT NULL DEFAULT true,
    "requiresEncryption" BOOLEAN NOT NULL DEFAULT true,
    "isAuthoritativeHub" BOOLEAN NOT NULL DEFAULT false,
    "isReadOnlyPeer" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "maxBatchEvents" INTEGER NOT NULL DEFAULT 500,
    "maxBatchBytes" BIGINT,
    "lastSuccessfulProtocolVersion" INTEGER,
    "lastSuccessfulSchemaVersion" INTEGER,
    "lastHandshakeReference" TEXT,
    "lastHandshakeNonceHash" TEXT,
    "lastRemoteCheckpointId" TEXT,
    "lastRemoteCheckpointHash" TEXT,
    "lastInboundEventAt" DATETIME,
    "lastOutboundEventAt" DATETIME,
    "lastSuccessfulSyncAt" DATETIME,
    "lastFailedSyncAt" DATETIME,
    "lastSeenAt" DATETIME,
    "consecutiveFailureCount" INTEGER NOT NULL DEFAULT 0,
    "totalFailureCount" BIGINT NOT NULL DEFAULT 0,
    "enrollmentReference" TEXT,
    "revocationReference" TEXT,
    "statusReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "enrolledAt" DATETIME,
    "verifiedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "revokedAt" DATETIME,
    "retiredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncPeer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncPeer_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncPeer_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncPeer_tenantId_deviceId_fkey" FOREIGN KEY ("tenantId", "deviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncOutbox" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "originNodeKey" TEXT NOT NULL,
    "originDeviceId" TEXT,
    "originBranchId" TEXT,
    "originSequence" BIGINT NOT NULL,
    "targetPeerId" TEXT,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "aggregateVersion" INTEGER NOT NULL,
    "eventOrdinal" INTEGER NOT NULL DEFAULT 0,
    "eventType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PREPARED',
    "sensitivity" TEXT NOT NULL DEFAULT 'INTERNAL',
    "payload" JSONB NOT NULL,
    "payloadSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "payloadHash" TEXT NOT NULL,
    "canonicalizationVersion" INTEGER NOT NULL DEFAULT 1,
    "metadata" JSONB,
    "metadataSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "previousEventHash" TEXT,
    "eventChainHash" TEXT,
    "signatureAlgorithm" TEXT,
    "signatureValue" TEXT,
    "signingKeyFingerprint" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "sourceDocumentVersion" INTEGER,
    "actorUserId" TEXT,
    "actorMembershipId" TEXT,
    "requiresServerValidation" BOOLEAN NOT NULL DEFAULT true,
    "requiresOnlineAuthorization" BOOLEAN NOT NULL DEFAULT false,
    "isFinancialEvent" BOOLEAN NOT NULL DEFAULT false,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "isSnapshotEvent" BOOLEAN NOT NULL DEFAULT false,
    "deliveryPriority" INTEGER NOT NULL DEFAULT 0,
    "lastBatchId" TEXT,
    "lastDeliveryAttemptAt" DATETIME,
    "lastTransportErrorCode" TEXT,
    "deliveryAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT,
    "producerSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "effectiveAt" DATETIME,
    "readyAt" DATETIME,
    "heldAt" DATETIME,
    "quarantinedAt" DATETIME,
    "archivedAt" DATETIME,
    "retentionUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncOutbox_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncOutbox_tenantId_originBranchId_fkey" FOREIGN KEY ("tenantId", "originBranchId") REFERENCES "Branch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncOutbox_tenantId_originDeviceId_fkey" FOREIGN KEY ("tenantId", "originDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncOutbox_tenantId_targetPeerId_fkey" FOREIGN KEY ("tenantId", "targetPeerId") REFERENCES "SyncPeer" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncInbox" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "sourcePeerId" TEXT NOT NULL,
    "batchId" TEXT,
    "destinationBranchId" TEXT,
    "eventId" TEXT NOT NULL,
    "originNodeKey" TEXT NOT NULL,
    "originDeviceId" TEXT,
    "originBranchId" TEXT,
    "originSequence" BIGINT NOT NULL,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "aggregateVersion" INTEGER NOT NULL,
    "eventOrdinal" INTEGER NOT NULL DEFAULT 0,
    "eventType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "sensitivity" TEXT NOT NULL DEFAULT 'INTERNAL',
    "payload" JSONB,
    "payloadSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "payloadHash" TEXT NOT NULL,
    "canonicalizationVersion" INTEGER NOT NULL DEFAULT 1,
    "metadata" JSONB,
    "metadataSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "signatureAlgorithm" TEXT,
    "signatureValue" TEXT,
    "signingKeyFingerprint" TEXT,
    "signatureVerified" BOOLEAN NOT NULL DEFAULT false,
    "payloadHashVerified" BOOLEAN NOT NULL DEFAULT false,
    "ownershipVerified" BOOLEAN NOT NULL DEFAULT false,
    "authorizationVerified" BOOLEAN NOT NULL DEFAULT false,
    "dependencyCheckPassed" BOOLEAN NOT NULL DEFAULT false,
    "requiresManualReview" BOOLEAN NOT NULL DEFAULT false,
    "isFinancialEvent" BOOLEAN NOT NULL DEFAULT false,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "localAggregateVersionBefore" INTEGER,
    "localAggregateVersionAfter" INTEGER,
    "appliedLocalEventId" TEXT,
    "appliedTransactionReference" TEXT,
    "validationErrorCode" TEXT,
    "applicationErrorCode" TEXT,
    "rejectionReasonCode" TEXT,
    "processingAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastProcessingAttemptAt" DATETIME,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "producerSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" DATETIME NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validationStartedAt" DATETIME,
    "verifiedAt" DATETIME,
    "applicationStartedAt" DATETIME,
    "appliedAt" DATETIME,
    "rejectedAt" DATETIME,
    "conflictDetectedAt" DATETIME,
    "quarantinedAt" DATETIME,
    "lastAcknowledgedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncInbox_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncInbox_tenantId_destinationBranchId_fkey" FOREIGN KEY ("tenantId", "destinationBranchId") REFERENCES "Branch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncInbox_tenantId_sourcePeerId_fkey" FOREIGN KEY ("tenantId", "sourcePeerId") REFERENCES "SyncPeer" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncInbox_tenantId_batchId_fkey" FOREIGN KEY ("tenantId", "batchId") REFERENCES "SyncBatch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncCursor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "streamKey" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "aggregateTypeFilter" TEXT,
    "branchScopeKey" TEXT,
    "lastReceivedSequence" BIGINT NOT NULL DEFAULT 0,
    "lastVerifiedSequence" BIGINT NOT NULL DEFAULT 0,
    "lastAppliedSequence" BIGINT NOT NULL DEFAULT 0,
    "lastAcknowledgedSequence" BIGINT NOT NULL DEFAULT 0,
    "lastReceivedEventId" TEXT,
    "lastVerifiedEventId" TEXT,
    "lastAppliedEventId" TEXT,
    "lastAcknowledgedEventId" TEXT,
    "lastCheckpointId" TEXT,
    "lastCheckpointHash" TEXT,
    "lastBatchId" TEXT,
    "lastBatchKey" TEXT,
    "lastRemoteWatermark" TEXT,
    "lastLocalWatermark" TEXT,
    "hasSequenceGap" BOOLEAN NOT NULL DEFAULT false,
    "firstMissingSequence" BIGINT,
    "requiresRescan" BOOLEAN NOT NULL DEFAULT false,
    "requiresFullReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "cursorVersion" INTEGER NOT NULL DEFAULT 1,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "lastReceivedAt" DATETIME,
    "lastVerifiedAt" DATETIME,
    "lastAppliedAt" DATETIME,
    "lastAcknowledgedAt" DATETIME,
    "lastCheckpointAt" DATETIME,
    "lastRescanAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncCursor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncCursor_tenantId_peerId_fkey" FOREIGN KEY ("tenantId", "peerId") REFERENCES "SyncPeer" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "branchId" TEXT,
    "batchKey" TEXT NOT NULL,
    "batchNumber" BIGINT,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "streamKey" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "originNodeKey" TEXT,
    "originDeviceId" TEXT,
    "originBranchId" TEXT,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "firstSequence" BIGINT,
    "lastSequence" BIGINT,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "transferredEventCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedEventCount" INTEGER NOT NULL DEFAULT 0,
    "appliedEventCount" INTEGER NOT NULL DEFAULT 0,
    "acknowledgedEventCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedEventCount" INTEGER NOT NULL DEFAULT 0,
    "conflictEventCount" INTEGER NOT NULL DEFAULT 0,
    "payloadSizeBytes" BIGINT,
    "compressedSizeBytes" BIGINT,
    "compressionAlgorithm" TEXT,
    "encryptionAlgorithm" TEXT,
    "manifest" JSONB,
    "manifestSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "manifestHash" TEXT,
    "payloadHash" TEXT,
    "payloadStorageReference" TEXT,
    "signatureAlgorithm" TEXT,
    "signatureValue" TEXT,
    "signingKeyFingerprint" TEXT,
    "remoteBatchReference" TEXT,
    "remoteAcknowledgementReference" TEXT,
    "localCheckpointId" TEXT,
    "remoteCheckpointId" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maximumRetryCount" INTEGER NOT NULL DEFAULT 10,
    "requiresReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "isSnapshotBatch" BOOLEAN NOT NULL DEFAULT false,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "correlationId" TEXT,
    "lastErrorCode" TEXT,
    "lastErrorDetail" TEXT,
    "createdById" TEXT,
    "originRequestId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "preparedAt" DATETIME,
    "readyAt" DATETIME,
    "transferStartedAt" DATETIME,
    "transferredAt" DATETIME,
    "acknowledgementReceivedAt" DATETIME,
    "acknowledgedAt" DATETIME,
    "nextRetryAt" DATETIME,
    "lastRetryAt" DATETIME,
    "failedAt" DATETIME,
    "cancelledAt" DATETIME,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncBatch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncBatch_tenantId_branchId_fkey" FOREIGN KEY ("tenantId", "branchId") REFERENCES "Branch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncBatch_tenantId_originDeviceId_fkey" FOREIGN KEY ("tenantId", "originDeviceId") REFERENCES "Device" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncBatch_tenantId_peerId_fkey" FOREIGN KEY ("tenantId", "peerId") REFERENCES "SyncPeer" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncConflict" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "branchId" TEXT,
    "inboxId" TEXT,
    "outboxId" TEXT,
    "conflictKey" TEXT NOT NULL,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "localAggregateVersion" INTEGER,
    "remoteAggregateVersion" INTEGER,
    "expectedAggregateVersion" INTEGER,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT NOT NULL DEFAULT 'NONE',
    "isFinancialConflict" BOOLEAN NOT NULL DEFAULT false,
    "requiresManualResolution" BOOLEAN NOT NULL DEFAULT true,
    "requiresOnlineAuthorization" BOOLEAN NOT NULL DEFAULT true,
    "localEventId" TEXT,
    "remoteEventId" TEXT,
    "localPayloadHash" TEXT,
    "remotePayloadHash" TEXT,
    "commonBaseHash" TEXT,
    "localStateFingerprint" TEXT,
    "remoteStateFingerprint" TEXT,
    "conflictSummary" JSONB,
    "conflictSummaryVersion" INTEGER NOT NULL DEFAULT 1,
    "proposedResolution" JSONB,
    "proposedResolutionVersion" INTEGER NOT NULL DEFAULT 1,
    "resolutionEvidence" JSONB,
    "resolutionEvidenceHash" TEXT,
    "resolutionEventId" TEXT,
    "compensatingDocumentType" TEXT,
    "compensatingDocumentId" TEXT,
    "reasonCode" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "detectedByNodeKey" TEXT,
    "detectedByDeviceId" TEXT,
    "assignedToMembershipId" TEXT,
    "resolvedByMembershipId" TEXT,
    "reviewedByMembershipId" TEXT,
    "resolutionApprovalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "quarantineReasonCode" TEXT,
    "sourceEventId" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "lastAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "detectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewStartedAt" DATETIME,
    "resolutionProposedAt" DATETIME,
    "resolvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "quarantinedAt" DATETIME,
    "closedAt" DATETIME,
    "lastRetriedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncConflict_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncConflict_tenantId_branchId_fkey" FOREIGN KEY ("tenantId", "branchId") REFERENCES "Branch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncConflict_tenantId_peerId_fkey" FOREIGN KEY ("tenantId", "peerId") REFERENCES "SyncPeer" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncConflict_tenantId_inboxId_fkey" FOREIGN KEY ("tenantId", "inboxId") REFERENCES "SyncInbox" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncConflict_tenantId_outboxId_fkey" FOREIGN KEY ("tenantId", "outboxId") REFERENCES "SyncOutbox" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SyncCheckpoint" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "batchId" TEXT,
    "branchId" TEXT,
    "checkpointKey" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PREPARING',
    "streamKey" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "originNodeKey" TEXT,
    "originDeviceId" TEXT,
    "firstSequence" BIGINT,
    "lastSequence" BIGINT,
    "lastEventId" TEXT,
    "lastEventHash" TEXT,
    "sourceEventWatermark" TEXT,
    "destinationEventWatermark" TEXT,
    "aggregateCount" BIGINT,
    "eventCount" BIGINT,
    "snapshotManifest" JSONB,
    "snapshotManifestVersion" INTEGER NOT NULL DEFAULT 1,
    "snapshotStorageReference" TEXT,
    "snapshotHash" TEXT,
    "manifestHash" TEXT,
    "checkpointHash" TEXT,
    "previousCheckpointId" TEXT,
    "previousCheckpointHash" TEXT,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "isFullSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "requiresReconciliation" BOOLEAN NOT NULL DEFAULT false,
    "isLocallyVerified" BOOLEAN NOT NULL DEFAULT false,
    "isRemotelyVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationReference" TEXT,
    "reconciliationReference" TEXT,
    "failureReasonCode" TEXT,
    "invalidationReasonCode" TEXT,
    "createdByNodeKey" TEXT,
    "createdByDeviceId" TEXT,
    "sourceEventId" TEXT,
    "correlationId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "snapshotStartedAt" DATETIME,
    "snapshotCompletedAt" DATETIME,
    "verifiedAt" DATETIME,
    "committedAt" DATETIME,
    "invalidatedAt" DATETIME,
    "failedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SyncCheckpoint_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncCheckpoint_tenantId_branchId_fkey" FOREIGN KEY ("tenantId", "branchId") REFERENCES "Branch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncCheckpoint_tenantId_peerId_fkey" FOREIGN KEY ("tenantId", "peerId") REFERENCES "SyncPeer" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SyncCheckpoint_tenantId_batchId_fkey" FOREIGN KEY ("tenantId", "batchId") REFERENCES "SyncBatch" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "TaxCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "classificationCode" TEXT,
    "classificationSystem" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "localization" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxCategory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "TaxRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "taxCategoryId" TEXT NOT NULL,
    "productId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "transactionType" TEXT NOT NULL DEFAULT 'BOTH',
    "mechanism" TEXT NOT NULL,
    "treatment" TEXT NOT NULL DEFAULT 'TAXABLE',
    "inclusionMode" TEXT NOT NULL DEFAULT 'INHERIT_PRICE',
    "countryCode" TEXT NOT NULL,
    "regionCode" TEXT,
    "cityCode" TEXT,
    "jurisdictionCode" TEXT,
    "taxAuthorityCode" TEXT,
    "taxAuthorityName" TEXT,
    "legalReference" TEXT,
    "legalReferenceUrl" TEXT,
    "regulationVersion" TEXT,
    "isCompound" BOOLEAN NOT NULL DEFAULT false,
    "compoundSequence" INTEGER NOT NULL DEFAULT 0,
    "isDefaultForCategory" BOOLEAN NOT NULL DEFAULT false,
    "requiresTaxIdentification" BOOLEAN NOT NULL DEFAULT false,
    "requiresExemptionCertificate" BOOLEAN NOT NULL DEFAULT false,
    "appliesToDomestic" BOOLEAN NOT NULL DEFAULT true,
    "appliesToImport" BOOLEAN NOT NULL DEFAULT false,
    "appliesToExport" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "approvedById" TEXT,
    "approvalReference" TEXT,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "expiredAt" DATETIME,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "internalNotes" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TaxRule_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TaxRule_tenantId_taxCategoryId_fkey" FOREIGN KEY ("tenantId", "taxCategoryId") REFERENCES "TaxCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TaxRule_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "TaxRate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "taxRuleId" TEXT NOT NULL,
    "rateKey" TEXT NOT NULL,
    "name" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "calculation" TEXT NOT NULL DEFAULT 'PERCENTAGE',
    "taxableBase" TEXT NOT NULL DEFAULT 'NET_AMOUNT',
    "rateNumerator" BIGINT,
    "rateDenominator" BIGINT,
    "fixedAmountMinor" BIGINT,
    "fixedCurrencyCode" TEXT,
    "fixedQuantityScale" INTEGER,
    "roundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
    "roundPerLine" BOOLEAN NOT NULL DEFAULT true,
    "minimumTaxableBaseMinor" BIGINT,
    "maximumTaxableBaseMinor" BIGINT,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "legalReference" TEXT,
    "sourceReference" TEXT,
    "sourceDocumentVersion" TEXT,
    "approvedById" TEXT,
    "approvalReference" TEXT,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "expiredAt" DATETIME,
    "supersededAt" DATETIME,
    "revokedAt" DATETIME,
    "statusReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxRate_tenantId_taxRuleId_fkey" FOREIGN KEY ("tenantId", "taxRuleId") REFERENCES "TaxRule" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "TaxExemption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "taxRuleId" TEXT,
    "taxCategoryId" TEXT,
    "partyId" TEXT,
    "productId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "targetType" TEXT NOT NULL,
    "exemptionType" TEXT NOT NULL DEFAULT 'FULL',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "exemptPercentageBasisPoints" INTEGER,
    "countryCode" TEXT,
    "regionCode" TEXT,
    "jurisdictionCode" TEXT,
    "certificateNumber" TEXT,
    "certificateIssuer" TEXT,
    "certificateReference" TEXT,
    "legalReference" TEXT,
    "legalReferenceUrl" TEXT,
    "reasonCode" TEXT,
    "reasonDetail" TEXT,
    "requiresCertificate" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "effectiveFrom" DATETIME NOT NULL,
    "effectiveUntil" DATETIME,
    "certificateIssuedAt" DATETIME,
    "certificateExpiresAt" DATETIME,
    "approvedById" TEXT,
    "approvalReference" TEXT,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "expiredAt" DATETIME,
    "revokedAt" DATETIME,
    "archivedAt" DATETIME,
    "revocationReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxExemption_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TaxExemption_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TaxExemption_tenantId_taxRuleId_fkey" FOREIGN KEY ("tenantId", "taxRuleId") REFERENCES "TaxRule" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "TaxExemption_tenantId_taxCategoryId_fkey" FOREIGN KEY ("tenantId", "taxCategoryId") REFERENCES "TaxCategory" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockLot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "warehouseId" TEXT,
    "lotKey" TEXT NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "normalizedLotNumber" TEXT NOT NULL,
    "batchNumber" TEXT,
    "manufacturerLotNumber" TEXT,
    "supplierLotNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "qualityStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "manufacturingDate" DATETIME,
    "receivedDate" DATETIME,
    "expiresOn" DATETIME,
    "bestBeforeDate" DATETIME,
    "shelfLifeDays" INTEGER,
    "manufacturerName" TEXT,
    "supplierReference" TEXT,
    "purchaseReference" TEXT,
    "countryOfOriginCode" TEXT,
    "certificateReference" TEXT,
    "qualityCertificateReference" TEXT,
    "requiresQualityInspection" BOOLEAN NOT NULL DEFAULT false,
    "isRecallAffected" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "recallReference" TEXT,
    "recallReasonCode" TEXT,
    "quarantineReasonCode" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "sourceEventId" TEXT,
    "originDeviceId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "activatedAt" DATETIME,
    "inspectedAt" DATETIME,
    "releasedAt" DATETIME,
    "quarantinedAt" DATETIME,
    "recalledAt" DATETIME,
    "depletedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastMovementAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockLot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockLot_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockLot_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockLot_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockLot_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "SerialNumber" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "lotId" TEXT,
    "legalEntityId" TEXT,
    "branchId" TEXT,
    "warehouseId" TEXT,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "serialNumber" TEXT NOT NULL,
    "normalizedSerialNumber" TEXT NOT NULL,
    "imei1" TEXT,
    "imei1Normalized" TEXT,
    "imei2" TEXT,
    "imei2Normalized" TEXT,
    "manufacturerSerialNumber" TEXT,
    "manufacturerPartNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REGISTERED',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "requiresVerification" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "purchaseReference" TEXT,
    "salesReference" TEXT,
    "transferReference" TEXT,
    "warrantyReference" TEXT,
    "warrantyStartsAt" DATETIME,
    "warrantyEndsAt" DATETIME,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "statusReasonCode" TEXT,
    "quarantineReasonCode" TEXT,
    "internalNotes" TEXT,
    "lastMovementId" TEXT,
    "lastMovementEventId" TEXT,
    "sourceEventId" TEXT,
    "originDeviceId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "registeredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receivedAt" DATETIME,
    "reservedAt" DATETIME,
    "soldAt" DATETIME,
    "returnedAt" DATETIME,
    "transferredAt" DATETIME,
    "verifiedAt" DATETIME,
    "quarantinedAt" DATETIME,
    "damagedAt" DATETIME,
    "lostAt" DATETIME,
    "scrappedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastMovementAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SerialNumber_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_productId_productVariantId_lotId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId", "lotId") REFERENCES "StockLot" ("tenantId", "productId", "productVariantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SerialNumber_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockAllocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT,
    "storageBinId" TEXT,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "lotId" TEXT,
    "serialNumberId" TEXT,
    "stockMovementId" TEXT,
    "salesInvoiceLineId" TEXT,
    "stockTransferLineId" TEXT,
    "allocationKey" TEXT NOT NULL,
    "allocationType" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "strategy" TEXT NOT NULL DEFAULT 'FIFO',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "sourceDocumentId" TEXT NOT NULL,
    "sourceLineKey" TEXT NOT NULL,
    "sourceEventId" TEXT,
    "quantityScaled" BIGINT NOT NULL,
    "fulfilledQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "releasedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScaled" BIGINT NOT NULL,
    "baseFulfilledQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "baseReleasedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "isSystemGenerated" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialVerification" BOOLEAN NOT NULL DEFAULT false,
    "serialVerified" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "reasonCode" TEXT,
    "internalNotes" TEXT,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "allocatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reservedAt" DATETIME,
    "committedAt" DATETIME,
    "fulfilledAt" DATETIME,
    "releasedAt" DATETIME,
    "cancelledAt" DATETIME,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockAllocation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_storageBinId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "storageBinId") REFERENCES "StorageBin" ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_productId_productVariantId_lotId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId", "lotId") REFERENCES "StockLot" ("tenantId", "productId", "productVariantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_productId_productVariantId_serialNumberId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId", "serialNumberId") REFERENCES "SerialNumber" ("tenantId", "productId", "productVariantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_legalEntityId_branchId_warehouseId_stockMovementId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockMovementId") REFERENCES "StockMovement" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_salesInvoiceLineId_fkey" FOREIGN KEY ("tenantId", "salesInvoiceLineId") REFERENCES "SalesInvoiceLine" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockAllocation_tenantId_stockTransferLineId_fkey" FOREIGN KEY ("tenantId", "stockTransferLineId") REFERENCES "StockTransferLine" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockTransfer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "fromBranchId" TEXT NOT NULL,
    "toBranchId" TEXT NOT NULL,
    "fromWarehouseId" TEXT NOT NULL,
    "toWarehouseId" TEXT NOT NULL,
    "transferCode" TEXT NOT NULL,
    "documentNumber" TEXT,
    "seriesKey" TEXT,
    "issuerKey" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "description" TEXT,
    "reasonCode" TEXT,
    "internalNotes" TEXT,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialShipment" BOOLEAN NOT NULL DEFAULT true,
    "allowPartialReceipt" BOOLEAN NOT NULL DEFAULT true,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "expectedLineCount" INTEGER NOT NULL DEFAULT 0,
    "approvedLineCount" INTEGER NOT NULL DEFAULT 0,
    "shippedLineCount" INTEGER NOT NULL DEFAULT 0,
    "receivedLineCount" INTEGER NOT NULL DEFAULT 0,
    "shipmentCount" INTEGER NOT NULL DEFAULT 0,
    "receiptCount" INTEGER NOT NULL DEFAULT 0,
    "requestedById" TEXT,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "cancelledById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "approvalReference" TEXT,
    "rejectionReasonCode" TEXT,
    "cancellationReasonCode" TEXT,
    "reconciliationReference" TEXT,
    "correlationId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "plannedShipAt" DATETIME,
    "plannedReceiveAt" DATETIME,
    "firstShippedAt" DATETIME,
    "lastShippedAt" DATETIME,
    "firstReceivedAt" DATETIME,
    "lastReceivedAt" DATETIME,
    "reconciledAt" DATETIME,
    "cancelledAt" DATETIME,
    "closedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockTransfer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransfer_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransfer_tenantId_legalEntityId_fromBranchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "fromBranchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransfer_tenantId_legalEntityId_toBranchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "toBranchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransfer_tenantId_legalEntityId_fromBranchId_fromWarehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "fromBranchId", "fromWarehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransfer_tenantId_legalEntityId_toBranchId_toWarehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "toBranchId", "toWarehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockTransferLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "stockTransferId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "productCodeSnapshot" TEXT,
    "productNameSnapshot" TEXT NOT NULL,
    "variantKeySnapshot" TEXT,
    "unitCodeSnapshot" TEXT,
    "unitNameSnapshot" TEXT,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "requestedQuantityScaled" BIGINT NOT NULL,
    "approvedQuantityScaled" BIGINT,
    "allocatedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "shippedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "receivedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "lostQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "requestedBaseQuantityScaled" BIGINT NOT NULL,
    "approvedBaseQuantityScaled" BIGINT,
    "shippedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "receivedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "sourceLotId" TEXT,
    "requestedSerialNumberId" TEXT,
    "unitCostScaled" BIGINT,
    "unitCostScale" INTEGER,
    "estimatedTotalCostMinor" BIGINT,
    "costCurrencyCode" TEXT,
    "requiresLotTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresSerialTracking" BOOLEAN NOT NULL DEFAULT false,
    "requiresExpiryCheck" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "rejectionReasonCode" TEXT,
    "internalNotes" TEXT,
    "sourceEventId" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approvedAt" DATETIME,
    "allocatedAt" DATETIME,
    "firstShippedAt" DATETIME,
    "lastShippedAt" DATETIME,
    "firstReceivedAt" DATETIME,
    "lastReceivedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockTransferLine_tenantId_legalEntityId_stockTransferId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "stockTransferId") REFERENCES "StockTransfer" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferLine_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferLine_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferLine_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockTransferShipment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "stockTransferId" TEXT NOT NULL,
    "stockTransferLineId" TEXT NOT NULL,
    "shipmentGroupKey" TEXT NOT NULL,
    "shipmentLineKey" TEXT NOT NULL,
    "shipmentNumber" TEXT,
    "shipmentReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "quantityScaled" BIGINT NOT NULL,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScaled" BIGINT NOT NULL,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "lotId" TEXT,
    "lotNumberSnapshot" TEXT,
    "serialNumberId" TEXT,
    "serialNumberSnapshot" TEXT,
    "sourceStockMovementId" TEXT,
    "sourceStockMovementEventId" TEXT,
    "carrierName" TEXT,
    "carrierReference" TEXT,
    "vehicleReference" TEXT,
    "driverName" TEXT,
    "trackingNumber" TEXT,
    "sealNumber" TEXT,
    "packageCount" INTEGER,
    "grossWeightGrams" BIGINT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "originDeviceId" TEXT,
    "shippedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "description" TEXT,
    "cancellationReasonCode" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "preparedAt" DATETIME,
    "postedAt" DATETIME,
    "shippedAt" DATETIME,
    "expectedArrivalAt" DATETIME,
    "deliveredAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockTransferShipment_tenantId_legalEntityId_branchId_warehouseId_stockTransferId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockTransferId") REFERENCES "StockTransfer" ("tenantId", "legalEntityId", "fromBranchId", "fromWarehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferShipment_tenantId_legalEntityId_stockTransferId_stockTransferLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "stockTransferId", "stockTransferLineId") REFERENCES "StockTransferLine" ("tenantId", "legalEntityId", "stockTransferId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferShipment_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferShipment_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StockTransferReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "stockTransferId" TEXT NOT NULL,
    "stockTransferLineId" TEXT NOT NULL,
    "sourceShipmentId" TEXT NOT NULL,
    "sourceShipmentEventId" TEXT,
    "receiptGroupKey" TEXT NOT NULL,
    "receiptLineKey" TEXT NOT NULL,
    "receiptNumber" TEXT,
    "receiptReference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "baseQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "expectedQuantityScaled" BIGINT NOT NULL,
    "physicallyReceivedQuantityScaled" BIGINT NOT NULL,
    "acceptedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "acceptedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "damagedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "rejectedBaseQuantityScaled" BIGINT NOT NULL DEFAULT 0,
    "conversionNumerator" BIGINT NOT NULL DEFAULT 1,
    "conversionDenominator" BIGINT NOT NULL DEFAULT 1,
    "lotId" TEXT,
    "lotNumberSnapshot" TEXT,
    "serialNumberId" TEXT,
    "serialNumberSnapshot" TEXT,
    "destinationStockMovementId" TEXT,
    "destinationStockMovementEventId" TEXT,
    "qualityInspectionRequired" BOOLEAN NOT NULL DEFAULT false,
    "qualityInspectionPassed" BOOLEAN,
    "qualityInspectionReference" TEXT,
    "discrepancyReasonCode" TEXT,
    "rejectionReasonCode" TEXT,
    "damageReasonCode" TEXT,
    "sourceEventId" TEXT,
    "idempotencyKey" TEXT,
    "originDeviceId" TEXT,
    "receivedById" TEXT,
    "inspectedById" TEXT,
    "approvedById" TEXT,
    "postedById" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "physicallyReceivedAt" DATETIME,
    "inspectedAt" DATETIME,
    "approvedAt" DATETIME,
    "postedAt" DATETIME,
    "rejectedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StockTransferReceipt_tenantId_legalEntityId_branchId_warehouseId_stockTransferId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "stockTransferId") REFERENCES "StockTransfer" ("tenantId", "legalEntityId", "toBranchId", "toWarehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferReceipt_tenantId_legalEntityId_stockTransferId_stockTransferLineId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "stockTransferId", "stockTransferLineId") REFERENCES "StockTransferLine" ("tenantId", "legalEntityId", "stockTransferId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferReceipt_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StockTransferReceipt_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Unit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT,
    "ownerKey" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pluralName" TEXT,
    "shortName" TEXT,
    "symbol" TEXT,
    "description" TEXT,
    "dimension" TEXT NOT NULL,
    "system" TEXT NOT NULL DEFAULT 'CUSTOM',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "isStandard" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowsFractionalQuantity" BOOLEAN NOT NULL DEFAULT true,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "defaultQuantityStepScaled" BIGINT,
    "isoCode" TEXT,
    "standardReference" TEXT,
    "normalizedName" TEXT,
    "localization" JSONB,
    "displaySettings" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "activatedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Unit_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "ProductUnit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productVariantId" TEXT,
    "unitId" TEXT NOT NULL,
    "unitOwnerKey" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "code" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "displayName" TEXT,
    "shortName" TEXT,
    "description" TEXT,
    "isBaseUnit" BOOLEAN NOT NULL DEFAULT false,
    "isStockUnit" BOOLEAN NOT NULL DEFAULT false,
    "isSalesUnit" BOOLEAN NOT NULL DEFAULT true,
    "isPurchaseUnit" BOOLEAN NOT NULL DEFAULT true,
    "isDefaultSalesUnit" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultPurchaseUnit" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultStockUnit" BOOLEAN NOT NULL DEFAULT false,
    "allowFractionalQuantity" BOOLEAN NOT NULL DEFAULT false,
    "quantityScale" INTEGER NOT NULL DEFAULT 6,
    "quantityStepScaled" BIGINT,
    "minimumSaleQuantityScaled" BIGINT,
    "maximumSaleQuantityScaled" BIGINT,
    "minimumPurchaseQuantityScaled" BIGINT,
    "maximumPurchaseQuantityScaled" BIGINT,
    "packagingLabel" TEXT,
    "packagingCode" TEXT,
    "unitsPerPackageNumerator" BIGINT,
    "unitsPerPackageDenominator" BIGINT,
    "weightGrams" BIGINT,
    "lengthMm" INTEGER,
    "widthMm" INTEGER,
    "heightMm" INTEGER,
    "barcodeRequired" BOOLEAN NOT NULL DEFAULT false,
    "priceOverrideAllowed" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "archivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductUnit_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductUnit_tenantId_productId_productVariantId_fkey" FOREIGN KEY ("tenantId", "productId", "productVariantId") REFERENCES "ProductVariant" ("tenantId", "productId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductUnit_unitOwnerKey_unitId_fkey" FOREIGN KEY ("unitOwnerKey", "unitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UnitConversion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "fromUnitId" TEXT NOT NULL,
    "fromUnitOwnerKey" TEXT NOT NULL,
    "toUnitId" TEXT NOT NULL,
    "toUnitOwnerKey" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL DEFAULT 'PRODUCT',
    "conversionCode" TEXT,
    "numerator" BIGINT NOT NULL,
    "denominator" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "isExact" BOOLEAN NOT NULL DEFAULT true,
    "roundingMode" TEXT NOT NULL DEFAULT 'HALF_UP',
    "resultQuantityScale" INTEGER NOT NULL DEFAULT 6,
    "description" TEXT,
    "sourceReference" TEXT,
    "effectiveFrom" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveUntil" DATETIME,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "activatedAt" DATETIME,
    "suspendedAt" DATETIME,
    "supersededAt" DATETIME,
    "archivedAt" DATETIME,
    "statusReasonCode" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UnitConversion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UnitConversion_tenantId_productId_fkey" FOREIGN KEY ("tenantId", "productId") REFERENCES "Product" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UnitConversion_fromUnitOwnerKey_fromUnitId_fkey" FOREIGN KEY ("fromUnitOwnerKey", "fromUnitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UnitConversion_toUnitOwnerKey_toUnitId_fkey" FOREIGN KEY ("toUnitOwnerKey", "toUnitId") REFERENCES "Unit" ("ownerKey", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "avatarMediaAssetId" TEXT,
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
    "bioVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "locationVisibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "avatarRevision" INTEGER NOT NULL DEFAULT 0,
    "avatarChangedAt" DATETIME,
    "profileCompletedAt" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserProfile_avatarMediaAssetId_fkey" FOREIGN KEY ("avatarMediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserAddress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userProfileId" TEXT NOT NULL,
    "addressType" TEXT NOT NULL DEFAULT 'OTHER',
    "label" TEXT,
    "recipientName" TEXT,
    "organizationName" TEXT,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "landmark" TEXT,
    "district" TEXT,
    "city" TEXT,
    "province" TEXT,
    "stateOrRegion" TEXT,
    "postalCode" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'AF',
    "deliveryInstructions" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserAddress_userProfileId_fkey" FOREIGN KEY ("userProfileId") REFERENCES "UserProfile" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserContactMethod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userProfileId" TEXT NOT NULL,
    "contactType" TEXT NOT NULL,
    "label" TEXT,
    "value" TEXT NOT NULL,
    "normalizedValue" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isPreferred" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "verificationRequestedAt" DATETIME,
    "verificationExpiresAt" DATETIME,
    "verifiedAt" DATETIME,
    "verificationRevokedAt" DATETIME,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserContactMethod_userProfileId_fkey" FOREIGN KEY ("userProfileId") REFERENCES "UserProfile" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserSocialLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userProfileId" TEXT NOT NULL,
    "platformKey" TEXT NOT NULL,
    "platformName" TEXT,
    "displayLabel" TEXT,
    "username" TEXT,
    "profileUrl" TEXT NOT NULL,
    "normalizedUrl" TEXT,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "UserSocialLink_userProfileId_fkey" FOREIGN KEY ("userProfileId") REFERENCES "UserProfile" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "UserProfilePhotoHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "userProfileId" TEXT NOT NULL,
    "mediaAssetId" TEXT,
    "photoRevision" INTEGER NOT NULL,
    "changeType" TEXT NOT NULL,
    "captionSnapshot" TEXT,
    "visibilitySnapshot" TEXT NOT NULL DEFAULT 'PRIVATE',
    "changedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserProfilePhotoHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserProfilePhotoHistory_userId_userProfileId_fkey" FOREIGN KEY ("userId", "userProfileId") REFERENCES "UserProfile" ("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "UserProfilePhotoHistory_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'MAIN',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowReceiving" BOOLEAN NOT NULL DEFAULT true,
    "allowShipping" BOOLEAN NOT NULL DEFAULT true,
    "allowTransfers" BOOLEAN NOT NULL DEFAULT true,
    "allowReservations" BOOLEAN NOT NULL DEFAULT true,
    "allowSalesFulfillment" BOOLEAN NOT NULL DEFAULT true,
    "allowPurchaseReceiving" BOOLEAN NOT NULL DEFAULT true,
    "requireLocationTracking" BOOLEAN NOT NULL DEFAULT false,
    "requireBinTracking" BOOLEAN NOT NULL DEFAULT false,
    "allowMixedProducts" BOOLEAN NOT NULL DEFAULT true,
    "allowMixedLots" BOOLEAN NOT NULL DEFAULT true,
    "isQuarantineWarehouse" BOOLEAN NOT NULL DEFAULT false,
    "isVirtualWarehouse" BOOLEAN NOT NULL DEFAULT false,
    "capacityWeightGrams" BIGINT,
    "capacityVolumeCubicMm" BIGINT,
    "capacityPalletCount" INTEGER,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "district" TEXT,
    "city" TEXT,
    "province" TEXT,
    "countryCode" TEXT,
    "latitudeE7" INTEGER,
    "longitudeE7" INTEGER,
    "contactPersonName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "operatingHours" JSONB,
    "operationalSettings" JSONB,
    "operationalSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "externalReference" TEXT,
    "sourceKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "statusReasonCode" TEXT,
    "activatedAt" DATETIME,
    "pausedAt" DATETIME,
    "closedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastStockCountAt" DATETIME,
    "lastReconciledAt" DATETIME,
    "lastActivityAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Warehouse_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Warehouse_tenantId_legalEntityId_fkey" FOREIGN KEY ("tenantId", "legalEntityId") REFERENCES "LegalEntity" ("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Warehouse_tenantId_legalEntityId_branchId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId") REFERENCES "Branch" ("tenantId", "legalEntityId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StorageLocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'GENERAL',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "floorCode" TEXT,
    "zoneCode" TEXT,
    "aisleCode" TEXT,
    "rackCode" TEXT,
    "sectionCode" TEXT,
    "locationPath" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowReceiving" BOOLEAN NOT NULL DEFAULT true,
    "allowShipping" BOOLEAN NOT NULL DEFAULT true,
    "allowPicking" BOOLEAN NOT NULL DEFAULT true,
    "allowPutaway" BOOLEAN NOT NULL DEFAULT true,
    "allowReservations" BOOLEAN NOT NULL DEFAULT true,
    "allowMixedProducts" BOOLEAN NOT NULL DEFAULT true,
    "allowMixedLots" BOOLEAN NOT NULL DEFAULT true,
    "requiresQualityInspection" BOOLEAN NOT NULL DEFAULT false,
    "isQuarantineLocation" BOOLEAN NOT NULL DEFAULT false,
    "capacityWeightGrams" BIGINT,
    "capacityVolumeCubicMm" BIGINT,
    "capacityPalletCount" INTEGER,
    "hasBins" BOOLEAN NOT NULL DEFAULT false,
    "barcode" TEXT,
    "barcodeNormalized" TEXT,
    "operationalSettings" JSONB,
    "operationalSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "statusReasonCode" TEXT,
    "activatedAt" DATETIME,
    "blockedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastStockCountAt" DATETIME,
    "lastActivityAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageLocation_tenantId_legalEntityId_branchId_warehouseId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId") REFERENCES "Warehouse" ("tenantId", "legalEntityId", "branchId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateTable
CREATE TABLE "StorageBin" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "storageLocationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'STANDARD',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "barcode" TEXT,
    "barcodeNormalized" TEXT,
    "positionLabel" TEXT,
    "shelfLevel" INTEGER,
    "positionIndex" INTEGER,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystemProtected" BOOLEAN NOT NULL DEFAULT false,
    "allowPicking" BOOLEAN NOT NULL DEFAULT true,
    "allowPutaway" BOOLEAN NOT NULL DEFAULT true,
    "allowReservations" BOOLEAN NOT NULL DEFAULT true,
    "allowMixedProducts" BOOLEAN NOT NULL DEFAULT true,
    "allowMixedLots" BOOLEAN NOT NULL DEFAULT true,
    "requiresQualityInspection" BOOLEAN NOT NULL DEFAULT false,
    "isQuarantineBin" BOOLEAN NOT NULL DEFAULT false,
    "capacityWeightGrams" BIGINT,
    "capacityVolumeCubicMm" BIGINT,
    "capacityItemCount" BIGINT,
    "minimumTemperatureMilliCelsius" INTEGER,
    "maximumTemperatureMilliCelsius" INTEGER,
    "operationalSettings" JSONB,
    "operationalSettingsVersion" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "originDeviceId" TEXT,
    "statusReasonCode" TEXT,
    "activatedAt" DATETIME,
    "blockedAt" DATETIME,
    "deactivatedAt" DATETIME,
    "archivedAt" DATETIME,
    "lastStockCountAt" DATETIME,
    "lastActivityAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageBin_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_fkey" FOREIGN KEY ("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId") REFERENCES "StorageLocation" ("tenantId", "legalEntityId", "branchId", "warehouseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- CreateIndex
CREATE INDEX "Role_tenantId_status_idx" ON "Role"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Role_tenantId_kind_status_idx" ON "Role"("tenantId", "kind", "status");

-- CreateIndex
CREATE INDEX "Role_ownerKey_isDefault_idx" ON "Role"("ownerKey", "isDefault");

-- CreateIndex
CREATE INDEX "Role_sourceTemplateRoleId_idx" ON "Role"("sourceTemplateRoleId");

-- CreateIndex
CREATE INDEX "Role_status_isAssignable_idx" ON "Role"("status", "isAssignable");

-- CreateIndex
CREATE INDEX "Role_createdAt_idx" ON "Role"("createdAt");

-- CreateIndex
CREATE INDEX "Role_archivedAt_idx" ON "Role"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Role_ownerKey_id_key" ON "Role"("ownerKey", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Role_ownerKey_code_key" ON "Role"("ownerKey", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_code_key" ON "Permission"("code");

-- CreateIndex
CREATE INDEX "Permission_module_resource_action_idx" ON "Permission"("module", "resource", "action");

-- CreateIndex
CREATE INDEX "Permission_status_module_idx" ON "Permission"("status", "module");

-- CreateIndex
CREATE INDEX "Permission_riskLevel_status_idx" ON "Permission"("riskLevel", "status");

-- CreateIndex
CREATE INDEX "Permission_allowedScope_status_idx" ON "Permission"("allowedScope", "status");

-- CreateIndex
CREATE INDEX "Permission_canUseOffline_status_idx" ON "Permission"("canUseOffline", "status");

-- CreateIndex
CREATE INDEX "Permission_requiresOnlineApproval_status_idx" ON "Permission"("requiresOnlineApproval", "status");

-- CreateIndex
CREATE INDEX "RolePermission_roleOwnerKey_status_idx" ON "RolePermission"("roleOwnerKey", "status");

-- CreateIndex
CREATE INDEX "RolePermission_roleId_status_idx" ON "RolePermission"("roleId", "status");

-- CreateIndex
CREATE INDEX "RolePermission_permissionId_status_idx" ON "RolePermission"("permissionId", "status");

-- CreateIndex
CREATE INDEX "RolePermission_status_validFrom_idx" ON "RolePermission"("status", "validFrom");

-- CreateIndex
CREATE INDEX "RolePermission_status_validUntil_idx" ON "RolePermission"("status", "validUntil");

-- CreateIndex
CREATE INDEX "RolePermission_revokedAt_idx" ON "RolePermission"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_roleOwnerKey_roleId_permissionId_key" ON "RolePermission"("roleOwnerKey", "roleId", "permissionId");

-- CreateIndex
CREATE INDEX "RoleAssignment_tenantId_membershipId_status_idx" ON "RoleAssignment"("tenantId", "membershipId", "status");

-- CreateIndex
CREATE INDEX "RoleAssignment_tenantId_roleId_status_idx" ON "RoleAssignment"("tenantId", "roleId", "status");

-- CreateIndex
CREATE INDEX "RoleAssignment_tenantId_legalEntityId_status_idx" ON "RoleAssignment"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "RoleAssignment_tenantId_legalEntityId_branchId_status_idx" ON "RoleAssignment"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "RoleAssignment_tenantId_scope_status_idx" ON "RoleAssignment"("tenantId", "scope", "status");

-- CreateIndex
CREATE INDEX "RoleAssignment_status_validFrom_idx" ON "RoleAssignment"("status", "validFrom");

-- CreateIndex
CREATE INDEX "RoleAssignment_status_validUntil_idx" ON "RoleAssignment"("status", "validUntil");

-- CreateIndex
CREATE INDEX "RoleAssignment_grantedById_idx" ON "RoleAssignment"("grantedById");

-- CreateIndex
CREATE INDEX "RoleAssignment_revokedById_idx" ON "RoleAssignment"("revokedById");

-- CreateIndex
CREATE INDEX "RoleAssignment_revokedAt_idx" ON "RoleAssignment"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RoleAssignment_tenantId_id_key" ON "RoleAssignment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RoleAssignment_tenantId_membershipId_roleId_targetKey_key" ON "RoleAssignment"("tenantId", "membershipId", "roleId", "targetKey");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_parentLedgerAccountId_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "parentLedgerAccountId");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_type_status_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "type", "status");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_normalBalance_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "normalBalance");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_currencyCode_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "currencyCode");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_currencyPolicy_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "currencyPolicy");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_isPostable_status_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "isPostable", "status");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_isControlAccount_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "isControlAccount");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_requiresPartyAccount_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "requiresPartyAccount");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_requiresBankReconciliation_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "requiresBankReconciliation");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_accountGroupKey_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "accountGroupKey");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_accountPath_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "accountPath");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_legalEntityId_hierarchyDepth_sortOrder_idx" ON "LedgerAccount"("tenantId", "legalEntityId", "hierarchyDepth", "sortOrder");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_reportingCategoryCode_idx" ON "LedgerAccount"("tenantId", "reportingCategoryCode");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_financialStatementCode_idx" ON "LedgerAccount"("tenantId", "financialStatementCode");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_sourceKey_externalReference_idx" ON "LedgerAccount"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_lastPostedAt_idx" ON "LedgerAccount"("tenantId", "lastPostedAt");

-- CreateIndex
CREATE INDEX "LedgerAccount_tenantId_lastReconciledAt_idx" ON "LedgerAccount"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "LedgerAccount_createdById_idx" ON "LedgerAccount"("createdById");

-- CreateIndex
CREATE INDEX "LedgerAccount_updatedById_idx" ON "LedgerAccount"("updatedById");

-- CreateIndex
CREATE INDEX "LedgerAccount_originDeviceId_idx" ON "LedgerAccount"("originDeviceId");

-- CreateIndex
CREATE INDEX "LedgerAccount_archivedAt_idx" ON "LedgerAccount"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_tenantId_id_key" ON "LedgerAccount"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_tenantId_legalEntityId_id_key" ON "LedgerAccount"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_tenantId_legalEntityId_code_key" ON "LedgerAccount"("tenantId", "legalEntityId", "code");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_legalEntityId_fiscalYearId_status_idx" ON "AccountingPeriod"("tenantId", "legalEntityId", "fiscalYearId", "status");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_legalEntityId_status_startsAt_idx" ON "AccountingPeriod"("tenantId", "legalEntityId", "status", "startsAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_legalEntityId_status_endsAt_idx" ON "AccountingPeriod"("tenantId", "legalEntityId", "status", "endsAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_legalEntityId_type_status_idx" ON "AccountingPeriod"("tenantId", "legalEntityId", "type", "status");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_baseCurrencyCode_idx" ON "AccountingPeriod"("tenantId", "baseCurrencyCode");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_status_openedAt_idx" ON "AccountingPeriod"("tenantId", "status", "openedAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_status_closedAt_idx" ON "AccountingPeriod"("tenantId", "status", "closedAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_status_lockedAt_idx" ON "AccountingPeriod"("tenantId", "status", "lockedAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_lastJournalPostedAt_idx" ON "AccountingPeriod"("tenantId", "lastJournalPostedAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_tenantId_lastReconciledAt_idx" ON "AccountingPeriod"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "AccountingPeriod_openedById_idx" ON "AccountingPeriod"("openedById");

-- CreateIndex
CREATE INDEX "AccountingPeriod_closedById_idx" ON "AccountingPeriod"("closedById");

-- CreateIndex
CREATE INDEX "AccountingPeriod_lockedById_idx" ON "AccountingPeriod"("lockedById");

-- CreateIndex
CREATE INDEX "AccountingPeriod_reopenedById_idx" ON "AccountingPeriod"("reopenedById");

-- CreateIndex
CREATE INDEX "AccountingPeriod_createdById_idx" ON "AccountingPeriod"("createdById");

-- CreateIndex
CREATE INDEX "AccountingPeriod_updatedById_idx" ON "AccountingPeriod"("updatedById");

-- CreateIndex
CREATE INDEX "AccountingPeriod_originDeviceId_idx" ON "AccountingPeriod"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingPeriod_tenantId_id_key" ON "AccountingPeriod"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingPeriod_tenantId_legalEntityId_id_key" ON "AccountingPeriod"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingPeriod_tenantId_legalEntityId_id_baseCurrencyCode_key" ON "AccountingPeriod"("tenantId", "legalEntityId", "id", "baseCurrencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingPeriod_tenantId_legalEntityId_periodCode_key" ON "AccountingPeriod"("tenantId", "legalEntityId", "periodCode");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingPeriod_tenantId_legalEntityId_fiscalYearId_periodNumber_type_key" ON "AccountingPeriod"("tenantId", "legalEntityId", "fiscalYearId", "periodNumber", "type");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_eventId_key" ON "JournalEntry"("eventId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_legalEntityId_branchId_status_idx" ON "JournalEntry"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_legalEntityId_accountingPeriodId_status_idx" ON "JournalEntry"("tenantId", "legalEntityId", "accountingPeriodId", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_legalEntityId_accountingDate_status_idx" ON "JournalEntry"("tenantId", "legalEntityId", "accountingDate", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_legalEntityId_sourceType_status_idx" ON "JournalEntry"("tenantId", "legalEntityId", "sourceType", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_legalEntityId_type_status_idx" ON "JournalEntry"("tenantId", "legalEntityId", "type", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_baseCurrencyCode_status_idx" ON "JournalEntry"("tenantId", "baseCurrencyCode", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_sourceType_sourceDocumentId_idx" ON "JournalEntry"("tenantId", "sourceType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_sourceDocumentId_sourceLineKey_idx" ON "JournalEntry"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_salesInvoiceId_idx" ON "JournalEntry"("tenantId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_salesReturnId_idx" ON "JournalEntry"("tenantId", "salesReturnId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_purchaseInvoiceId_idx" ON "JournalEntry"("tenantId", "purchaseInvoiceId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_purchaseReturnId_idx" ON "JournalEntry"("tenantId", "purchaseReturnId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_paymentId_idx" ON "JournalEntry"("tenantId", "paymentId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_refundId_idx" ON "JournalEntry"("tenantId", "refundId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_expenseId_idx" ON "JournalEntry"("tenantId", "expenseId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_stockAdjustmentId_idx" ON "JournalEntry"("tenantId", "stockAdjustmentId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_stockMovementId_idx" ON "JournalEntry"("tenantId", "stockMovementId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_stockTransferId_idx" ON "JournalEntry"("tenantId", "stockTransferId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_posSessionCloseId_idx" ON "JournalEntry"("tenantId", "posSessionCloseId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_postingRuleSetKey_postingRuleVersion_idx" ON "JournalEntry"("tenantId", "postingRuleSetKey", "postingRuleVersion");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_postingHash_idx" ON "JournalEntry"("tenantId", "postingHash");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_correlationId_idx" ON "JournalEntry"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_status_postedAt_idx" ON "JournalEntry"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_lastReconciledAt_idx" ON "JournalEntry"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_lastSyncedAt_idx" ON "JournalEntry"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "JournalEntry_approvedById_idx" ON "JournalEntry"("approvedById");

-- CreateIndex
CREATE INDEX "JournalEntry_postedById_idx" ON "JournalEntry"("postedById");

-- CreateIndex
CREATE INDEX "JournalEntry_reversedById_idx" ON "JournalEntry"("reversedById");

-- CreateIndex
CREATE INDEX "JournalEntry_createdById_idx" ON "JournalEntry"("createdById");

-- CreateIndex
CREATE INDEX "JournalEntry_updatedById_idx" ON "JournalEntry"("updatedById");

-- CreateIndex
CREATE INDEX "JournalEntry_originDeviceId_idx" ON "JournalEntry"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_id_key" ON "JournalEntry"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_id_key" ON "JournalEntry"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_entryCode_key" ON "JournalEntry"("tenantId", "legalEntityId", "entryCode");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_documentNumber_key" ON "JournalEntry"("tenantId", "legalEntityId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_reversesJournalEntryId_key" ON "JournalEntry"("tenantId", "legalEntityId", "reversesJournalEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_sourceType_sourceDocumentId_postingPurpose_postingRevision_key" ON "JournalEntry"("tenantId", "legalEntityId", "sourceType", "sourceDocumentId", "postingPurpose", "postingRevision");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_sourceEventId_postingPurpose_key" ON "JournalEntry"("tenantId", "legalEntityId", "sourceEventId", "postingPurpose");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_tenantId_legalEntityId_idempotencyKey_key" ON "JournalEntry"("tenantId", "legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_legalEntityId_journalEntryId_idx" ON "JournalLine"("tenantId", "legalEntityId", "journalEntryId");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_legalEntityId_ledgerAccountId_idx" ON "JournalLine"("tenantId", "legalEntityId", "ledgerAccountId");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_legalEntityId_partyAccountId_idx" ON "JournalLine"("tenantId", "legalEntityId", "partyAccountId");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_ledgerAccountId_currencyCode_idx" ON "JournalLine"("tenantId", "ledgerAccountId", "currencyCode");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_currencyCode_createdAt_idx" ON "JournalLine"("tenantId", "currencyCode", "createdAt");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_source_createdAt_idx" ON "JournalLine"("tenantId", "source", "createdAt");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "JournalLine"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_sourceDocumentId_sourceLineKey_idx" ON "JournalLine"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_postingRuleId_idx" ON "JournalLine"("tenantId", "postingRuleId");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_postingRuleSetKey_postingRuleVersion_idx" ON "JournalLine"("tenantId", "postingRuleSetKey", "postingRuleVersion");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_costCenterKey_idx" ON "JournalLine"("tenantId", "costCenterKey");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_projectKey_idx" ON "JournalLine"("tenantId", "projectKey");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_departmentKey_idx" ON "JournalLine"("tenantId", "departmentKey");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_taxCodeSnapshot_idx" ON "JournalLine"("tenantId", "taxCodeSnapshot");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_isReconciled_reconciledAt_idx" ON "JournalLine"("tenantId", "isReconciled", "reconciledAt");

-- CreateIndex
CREATE INDEX "JournalLine_tenantId_sourceEventId_idx" ON "JournalLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "JournalLine_originDeviceId_idx" ON "JournalLine"("originDeviceId");

-- CreateIndex
CREATE INDEX "JournalLine_createdById_idx" ON "JournalLine"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "JournalLine_tenantId_id_key" ON "JournalLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JournalLine_tenantId_legalEntityId_journalEntryId_id_key" ON "JournalLine"("tenantId", "legalEntityId", "journalEntryId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JournalLine_tenantId_journalEntryId_lineKey_key" ON "JournalLine"("tenantId", "journalEntryId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "JournalLine_tenantId_journalEntryId_lineNumber_key" ON "JournalLine"("tenantId", "journalEntryId", "lineNumber");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_legalEntityId_branchId_sourceType_status_idx" ON "PostingRule"("tenantId", "legalEntityId", "branchId", "sourceType", "status");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_legalEntityId_sourceType_status_priority_idx" ON "PostingRule"("tenantId", "legalEntityId", "sourceType", "status", "priority");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_legalEntityId_ruleSetKey_status_idx" ON "PostingRule"("tenantId", "legalEntityId", "ruleSetKey", "status");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_legalEntityId_postingPurpose_status_idx" ON "PostingRule"("tenantId", "legalEntityId", "postingPurpose", "status");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_legalEntityId_ledgerAccountId_idx" ON "PostingRule"("tenantId", "legalEntityId", "ledgerAccountId");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_sourceType_transactionTypeKey_idx" ON "PostingRule"("tenantId", "sourceType", "transactionTypeKey");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_sourceType_documentSubtypeKey_idx" ON "PostingRule"("tenantId", "sourceType", "documentSubtypeKey");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_accountSource_status_idx" ON "PostingRule"("tenantId", "accountSource", "status");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_amountSource_status_idx" ON "PostingRule"("tenantId", "amountSource", "status");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_taxCategoryCode_idx" ON "PostingRule"("tenantId", "taxCategoryCode");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_paymentMethodCode_idx" ON "PostingRule"("tenantId", "paymentMethodCode");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_productCategoryCode_idx" ON "PostingRule"("tenantId", "productCategoryCode");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_status_effectiveFrom_idx" ON "PostingRule"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_status_effectiveUntil_idx" ON "PostingRule"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "PostingRule_tenantId_approvedById_idx" ON "PostingRule"("tenantId", "approvedById");

-- CreateIndex
CREATE INDEX "PostingRule_createdById_idx" ON "PostingRule"("createdById");

-- CreateIndex
CREATE INDEX "PostingRule_updatedById_idx" ON "PostingRule"("updatedById");

-- CreateIndex
CREATE INDEX "PostingRule_originDeviceId_idx" ON "PostingRule"("originDeviceId");

-- CreateIndex
CREATE INDEX "PostingRule_archivedAt_idx" ON "PostingRule"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRule_tenantId_id_key" ON "PostingRule"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRule_tenantId_legalEntityId_id_key" ON "PostingRule"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRule_tenantId_legalEntityId_ruleCode_ruleVersion_key" ON "PostingRule"("tenantId", "legalEntityId", "ruleCode", "ruleVersion");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRule_tenantId_legalEntityId_ruleSetKey_ruleVersion_lineNumber_key" ON "PostingRule"("tenantId", "legalEntityId", "ruleSetKey", "ruleVersion", "lineNumber");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_legalEntityId_branchId_status_idx" ON "ApprovalRequest"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_requestedByMembershipId_status_idx" ON "ApprovalRequest"("tenantId", "requestedByMembershipId", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_category_status_idx" ON "ApprovalRequest"("tenantId", "category", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_source_status_idx" ON "ApprovalRequest"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_executionMode_status_idx" ON "ApprovalRequest"("tenantId", "executionMode", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_actionCode_status_idx" ON "ApprovalRequest"("tenantId", "actionCode", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resourceType_resourceId_idx" ON "ApprovalRequest"("tenantId", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resourceType_resourceId_status_idx" ON "ApprovalRequest"("tenantId", "resourceType", "resourceId", "status");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resourceLegalEntityId_resourceBranchId_idx" ON "ApprovalRequest"("tenantId", "resourceLegalEntityId", "resourceBranchId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resourceVersion_idx" ON "ApprovalRequest"("tenantId", "resourceVersion");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resourceFingerprint_idx" ON "ApprovalRequest"("tenantId", "resourceFingerprint");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_policyKey_policyVersion_idx" ON "ApprovalRequest"("tenantId", "policyKey", "policyVersion");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_priority_idx" ON "ApprovalRequest"("tenantId", "status", "priority");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_requestedAt_idx" ON "ApprovalRequest"("tenantId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_submittedAt_idx" ON "ApprovalRequest"("tenantId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_dueAt_idx" ON "ApprovalRequest"("tenantId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_expiresAt_idx" ON "ApprovalRequest"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_approvedAt_idx" ON "ApprovalRequest"("tenantId", "status", "approvedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_appliedAt_idx" ON "ApprovalRequest"("tenantId", "status", "appliedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "ApprovalRequest"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_correlationId_idx" ON "ApprovalRequest"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_causationEventId_idx" ON "ApprovalRequest"("tenantId", "causationEventId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_originDeviceId_idx" ON "ApprovalRequest"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_originBranchId_idx" ON "ApprovalRequest"("tenantId", "originBranchId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resultEventId_idx" ON "ApprovalRequest"("tenantId", "resultEventId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_resultDocumentType_resultDocumentId_idx" ON "ApprovalRequest"("tenantId", "resultDocumentType", "resultDocumentId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_lastEvaluatedAt_idx" ON "ApprovalRequest"("tenantId", "lastEvaluatedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_lastSyncedAt_idx" ON "ApprovalRequest"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_submittedByMembershipId_idx" ON "ApprovalRequest"("submittedByMembershipId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_cancelledByMembershipId_idx" ON "ApprovalRequest"("cancelledByMembershipId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_appliedByMembershipId_idx" ON "ApprovalRequest"("appliedByMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_tenantId_id_key" ON "ApprovalRequest"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_tenantId_requestKey_key" ON "ApprovalRequest"("tenantId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_tenantId_legalEntityId_id_key" ON "ApprovalRequest"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_tenantId_requestedByMembershipId_idempotencyKey_key" ON "ApprovalRequest"("tenantId", "requestedByMembershipId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalRequest_tenantId_sourceEventId_key" ON "ApprovalRequest"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_approvalRequestId_status_idx" ON "ApprovalStep"("tenantId", "approvalRequestId", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_approvalRequestId_stepOrder_status_idx" ON "ApprovalStep"("tenantId", "approvalRequestId", "stepOrder", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_status_dueAt_idx" ON "ApprovalStep"("tenantId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_status_expiresAt_idx" ON "ApprovalStep"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_status_activatedAt_idx" ON "ApprovalStep"("tenantId", "status", "activatedAt");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_assignmentType_status_idx" ON "ApprovalStep"("tenantId", "assignmentType", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_decisionPolicy_status_idx" ON "ApprovalStep"("tenantId", "decisionPolicy", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_approverRoleOwnerKey_approverRoleId_idx" ON "ApprovalStep"("tenantId", "approverRoleOwnerKey", "approverRoleId");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_assignedMembershipId_status_idx" ON "ApprovalStep"("tenantId", "assignedMembershipId", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_requiredPermissionCode_status_idx" ON "ApprovalStep"("tenantId", "requiredPermissionCode", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_approverScopeKey_idx" ON "ApprovalStep"("tenantId", "approverScopeKey");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_permissionScopeKey_idx" ON "ApprovalStep"("tenantId", "permissionScopeKey");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_requireOnlineDecision_status_idx" ON "ApprovalStep"("tenantId", "requireOnlineDecision", "status");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_minimumAuthorityLevel_idx" ON "ApprovalStep"("tenantId", "minimumAuthorityLevel");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_approvalCurrencyCode_idx" ON "ApprovalStep"("tenantId", "approvalCurrencyCode");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_sourceEventId_idx" ON "ApprovalStep"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ApprovalStep_tenantId_originDeviceId_idx" ON "ApprovalStep"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "ApprovalStep_activatedByMembershipId_idx" ON "ApprovalStep"("activatedByMembershipId");

-- CreateIndex
CREATE INDEX "ApprovalStep_resolvedByMembershipId_idx" ON "ApprovalStep"("resolvedByMembershipId");

-- CreateIndex
CREATE INDEX "ApprovalStep_resolvedAt_idx" ON "ApprovalStep"("resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_tenantId_id_key" ON "ApprovalStep"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_tenantId_approvalRequestId_id_key" ON "ApprovalStep"("tenantId", "approvalRequestId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_tenantId_approvalRequestId_stepKey_key" ON "ApprovalStep"("tenantId", "approvalRequestId", "stepKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_tenantId_approvalRequestId_stepOrder_key" ON "ApprovalStep"("tenantId", "approvalRequestId", "stepOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_tenantId_approvalRequestId_idempotencyKey_key" ON "ApprovalStep"("tenantId", "approvalRequestId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_eventId_key" ON "ApprovalDecision"("eventId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_approvalRequestId_createdAt_idx" ON "ApprovalDecision"("tenantId", "approvalRequestId", "createdAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_approvalStepId_createdAt_idx" ON "ApprovalDecision"("tenantId", "approvalStepId", "createdAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_approvalRequestId_approvalStepId_type_idx" ON "ApprovalDecision"("tenantId", "approvalRequestId", "approvalStepId", "type");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_decidedByMembershipId_decidedAt_idx" ON "ApprovalDecision"("tenantId", "decidedByMembershipId", "decidedAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_decidedByUserId_decidedAt_idx" ON "ApprovalDecision"("decidedByUserId", "decidedAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_type_verificationStatus_idx" ON "ApprovalDecision"("tenantId", "type", "verificationStatus");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_origin_verificationStatus_idx" ON "ApprovalDecision"("tenantId", "origin", "verificationStatus");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_verificationStatus_receivedAt_idx" ON "ApprovalDecision"("tenantId", "verificationStatus", "receivedAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_verificationStatus_verifiedAt_idx" ON "ApprovalDecision"("tenantId", "verificationStatus", "verifiedAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_requestVersionSnapshot_idx" ON "ApprovalDecision"("tenantId", "requestVersionSnapshot");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_resourceVersionSnapshot_idx" ON "ApprovalDecision"("tenantId", "resourceVersionSnapshot");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_policyKeySnapshot_policyVersionSnapshot_idx" ON "ApprovalDecision"("tenantId", "policyKeySnapshot", "policyVersionSnapshot");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_approverRoleOwnerKeySnapshot_approverRoleIdSnapshot_idx" ON "ApprovalDecision"("tenantId", "approverRoleOwnerKeySnapshot", "approverRoleIdSnapshot");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_permissionCodeSnapshot_idx" ON "ApprovalDecision"("tenantId", "permissionCodeSnapshot");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_revokesDecisionId_idx" ON "ApprovalDecision"("tenantId", "revokesDecisionId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_evidenceHash_idx" ON "ApprovalDecision"("tenantId", "evidenceHash");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_signedPayloadHash_idx" ON "ApprovalDecision"("tenantId", "signedPayloadHash");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_credentialFingerprint_idx" ON "ApprovalDecision"("tenantId", "credentialFingerprint");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_offlineAuthorityExpiresAt_idx" ON "ApprovalDecision"("tenantId", "offlineAuthorityExpiresAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_correlationId_idx" ON "ApprovalDecision"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_originDeviceId_idx" ON "ApprovalDecision"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_originBranchId_idx" ON "ApprovalDecision"("tenantId", "originBranchId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_recordedByMembershipId_idx" ON "ApprovalDecision"("tenantId", "recordedByMembershipId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_verifiedByMembershipId_idx" ON "ApprovalDecision"("tenantId", "verifiedByMembershipId");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_decidedAt_idx" ON "ApprovalDecision"("tenantId", "decidedAt");

-- CreateIndex
CREATE INDEX "ApprovalDecision_tenantId_receivedAt_idx" ON "ApprovalDecision"("tenantId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_tenantId_id_key" ON "ApprovalDecision"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_tenantId_approvalRequestId_id_key" ON "ApprovalDecision"("tenantId", "approvalRequestId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_tenantId_approvalRequestId_approvalStepId_decisionKey_key" ON "ApprovalDecision"("tenantId", "approvalRequestId", "approvalStepId", "decisionKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_tenantId_approvalRequestId_approvalStepId_decisionSequence_key" ON "ApprovalDecision"("tenantId", "approvalRequestId", "approvalStepId", "decisionSequence");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_tenantId_originDeviceId_idempotencyKey_key" ON "ApprovalDecision"("tenantId", "originDeviceId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalDecision_tenantId_sourceEventId_key" ON "ApprovalDecision"("tenantId", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_eventId_key" ON "AuditEvent"("eventId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_legalEntityId_branchId_occurredAt_idx" ON "AuditEvent"("tenantId", "legalEntityId", "branchId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_actorUserId_occurredAt_idx" ON "AuditEvent"("tenantId", "actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_actorMembershipId_occurredAt_idx" ON "AuditEvent"("tenantId", "actorMembershipId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_actorDeviceId_occurredAt_idx" ON "AuditEvent"("tenantId", "actorDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_actorKind_occurredAt_idx" ON "AuditEvent"("tenantId", "actorKind", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_actorServiceKey_idx" ON "AuditEvent"("tenantId", "actorServiceKey");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_category_occurredAt_idx" ON "AuditEvent"("tenantId", "category", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_outcome_occurredAt_idx" ON "AuditEvent"("tenantId", "outcome", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_origin_occurredAt_idx" ON "AuditEvent"("tenantId", "origin", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_actionCode_occurredAt_idx" ON "AuditEvent"("tenantId", "actionCode", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_resourceType_resourceId_idx" ON "AuditEvent"("tenantId", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_resourceType_resourceId_occurredAt_idx" ON "AuditEvent"("tenantId", "resourceType", "resourceId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_resourceLegalEntityId_resourceBranchId_idx" ON "AuditEvent"("tenantId", "resourceLegalEntityId", "resourceBranchId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "AuditEvent"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_sourceDocumentNumber_idx" ON "AuditEvent"("tenantId", "sourceDocumentNumber");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_requestId_idx" ON "AuditEvent"("tenantId", "requestId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_correlationId_idx" ON "AuditEvent"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_causationEventId_idx" ON "AuditEvent"("tenantId", "causationEventId");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_originNodeKey_occurredAt_idx" ON "AuditEvent"("tenantId", "originNodeKey", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_originDeviceId_occurredAt_idx" ON "AuditEvent"("tenantId", "originDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_originBranchId_occurredAt_idx" ON "AuditEvent"("tenantId", "originBranchId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_isFinancialEvent_occurredAt_idx" ON "AuditEvent"("tenantId", "isFinancialEvent", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_isSecurityRelevant_occurredAt_idx" ON "AuditEvent"("tenantId", "isSecurityRelevant", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_sensitivity_occurredAt_idx" ON "AuditEvent"("tenantId", "sensitivity", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_retentionClass_recordedAt_idx" ON "AuditEvent"("tenantId", "retentionClass", "recordedAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_legalHold_idx" ON "AuditEvent"("tenantId", "legalHold");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_retentionUntil_idx" ON "AuditEvent"("tenantId", "retentionUntil");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_eventHash_idx" ON "AuditEvent"("tenantId", "eventHash");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_previousEventHash_idx" ON "AuditEvent"("tenantId", "previousEventHash");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_changeSetHash_idx" ON "AuditEvent"("tenantId", "changeSetHash");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_integrityVerifiedAt_idx" ON "AuditEvent"("tenantId", "integrityVerifiedAt");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_archivedAt_idx" ON "AuditEvent"("tenantId", "archivedAt");

-- CreateIndex
CREATE INDEX "AuditEvent_occurredAt_idx" ON "AuditEvent"("occurredAt");

-- CreateIndex
CREATE INDEX "AuditEvent_recordedAt_idx" ON "AuditEvent"("recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_tenantId_id_key" ON "AuditEvent"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_tenantId_chainKey_chainSequence_key" ON "AuditEvent"("tenantId", "chainKey", "chainSequence");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_tenantId_originNodeKey_originSequence_key" ON "AuditEvent"("tenantId", "originNodeKey", "originSequence");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_tenantId_originNodeKey_sourceEventId_key" ON "AuditEvent"("tenantId", "originNodeKey", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_tenantId_originNodeKey_idempotencyKey_key" ON "AuditEvent"("tenantId", "originNodeKey", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_eventId_key" ON "SecurityEvent"("eventId");

-- CreateIndex
CREATE INDEX "SecurityEvent_tenantId_legalEntityId_branchId_occurredAt_idx" ON "SecurityEvent"("tenantId", "legalEntityId", "branchId", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_category_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "category", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_severity_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "severity", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_outcome_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "outcome", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_actionCode_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "actionCode", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_isSuspicious_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "isSuspicious", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_requiresInvestigation_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "requiresInvestigation", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_isPolicyViolation_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "isPolicyViolation", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_isIntegrityViolation_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "isIntegrityViolation", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_riskScore_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "riskScore", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_detectionRuleKey_idx" ON "SecurityEvent"("ownerScopeKey", "detectionRuleKey");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_incidentReference_idx" ON "SecurityEvent"("ownerScopeKey", "incidentReference");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_investigationReference_idx" ON "SecurityEvent"("ownerScopeKey", "investigationReference");

-- CreateIndex
CREATE INDEX "SecurityEvent_actorUserId_occurredAt_idx" ON "SecurityEvent"("actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_subjectUserId_occurredAt_idx" ON "SecurityEvent"("subjectUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_tenantId_actorMembershipId_occurredAt_idx" ON "SecurityEvent"("tenantId", "actorMembershipId", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_tenantId_actorDeviceId_occurredAt_idx" ON "SecurityEvent"("tenantId", "actorDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_tenantId_subjectDeviceId_occurredAt_idx" ON "SecurityEvent"("tenantId", "subjectDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_attemptedIdentityHash_idx" ON "SecurityEvent"("ownerScopeKey", "attemptedIdentityHash");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_networkAddressHash_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "networkAddressHash", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_deviceFingerprint_idx" ON "SecurityEvent"("ownerScopeKey", "deviceFingerprint");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_sessionId_idx" ON "SecurityEvent"("ownerScopeKey", "sessionId");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_credentialId_idx" ON "SecurityEvent"("ownerScopeKey", "credentialId");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_challengeId_idx" ON "SecurityEvent"("ownerScopeKey", "challengeId");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_permissionCode_idx" ON "SecurityEvent"("ownerScopeKey", "permissionCode");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_policyKey_policyVersion_idx" ON "SecurityEvent"("ownerScopeKey", "policyKey", "policyVersion");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_resourceType_resourceId_idx" ON "SecurityEvent"("ownerScopeKey", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_requestId_idx" ON "SecurityEvent"("ownerScopeKey", "requestId");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_correlationId_idx" ON "SecurityEvent"("ownerScopeKey", "correlationId");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_originNodeKey_occurredAt_idx" ON "SecurityEvent"("ownerScopeKey", "originNodeKey", "occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_eventHash_idx" ON "SecurityEvent"("ownerScopeKey", "eventHash");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_previousEventHash_idx" ON "SecurityEvent"("ownerScopeKey", "previousEventHash");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_legalHold_idx" ON "SecurityEvent"("ownerScopeKey", "legalHold");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_retentionUntil_idx" ON "SecurityEvent"("ownerScopeKey", "retentionUntil");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_integrityVerifiedAt_idx" ON "SecurityEvent"("ownerScopeKey", "integrityVerifiedAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_ownerScopeKey_archivedAt_idx" ON "SecurityEvent"("ownerScopeKey", "archivedAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_occurredAt_idx" ON "SecurityEvent"("occurredAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_recordedAt_idx" ON "SecurityEvent"("recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_ownerScopeKey_id_key" ON "SecurityEvent"("ownerScopeKey", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_ownerScopeKey_chainKey_chainSequence_key" ON "SecurityEvent"("ownerScopeKey", "chainKey", "chainSequence");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_ownerScopeKey_originNodeKey_originSequence_key" ON "SecurityEvent"("ownerScopeKey", "originNodeKey", "originSequence");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_ownerScopeKey_originNodeKey_sourceEventId_key" ON "SecurityEvent"("ownerScopeKey", "originNodeKey", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityEvent_ownerScopeKey_originNodeKey_idempotencyKey_key" ON "SecurityEvent"("ownerScopeKey", "originNodeKey", "idempotencyKey");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_auditEventId_idx" ON "FieldChangeEvent"("tenantId", "auditEventId");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_resourceType_resourceId_idx" ON "FieldChangeEvent"("tenantId", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_resourceType_resourceId_fieldPath_idx" ON "FieldChangeEvent"("tenantId", "resourceType", "resourceId", "fieldPath");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_resourceType_resourceId_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "resourceType", "resourceId", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_fieldPath_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "fieldPath", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_fieldKey_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "fieldKey", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_operation_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "operation", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_sensitivity_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "sensitivity", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_isSensitiveField_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "isSensitiveField", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_isPersonalData_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "isPersonalData", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "FieldChangeEvent"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_sourceDocumentId_sourceLineKey_idx" ON "FieldChangeEvent"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_correlationId_idx" ON "FieldChangeEvent"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_causationEventId_idx" ON "FieldChangeEvent"("tenantId", "causationEventId");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_originDeviceId_occurredAt_idx" ON "FieldChangeEvent"("tenantId", "originDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_sourceEventId_idx" ON "FieldChangeEvent"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_actorUserId_occurredAt_idx" ON "FieldChangeEvent"("actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_beforeValueHash_idx" ON "FieldChangeEvent"("tenantId", "beforeValueHash");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_afterValueHash_idx" ON "FieldChangeEvent"("tenantId", "afterValueHash");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_retentionClass_idx" ON "FieldChangeEvent"("tenantId", "retentionClass");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_legalHold_idx" ON "FieldChangeEvent"("tenantId", "legalHold");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_tenantId_retentionUntil_idx" ON "FieldChangeEvent"("tenantId", "retentionUntil");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_occurredAt_idx" ON "FieldChangeEvent"("occurredAt");

-- CreateIndex
CREATE INDEX "FieldChangeEvent_recordedAt_idx" ON "FieldChangeEvent"("recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "FieldChangeEvent_tenantId_id_key" ON "FieldChangeEvent"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FieldChangeEvent_tenantId_auditEventId_changeIndex_key" ON "FieldChangeEvent"("tenantId", "auditEventId", "changeIndex");

-- CreateIndex
CREATE INDEX "BusinessProfile_tenantId_status_idx" ON "BusinessProfile"("tenantId", "status");

-- CreateIndex
CREATE INDEX "BusinessProfile_tenantId_visibility_isPublicListed_idx" ON "BusinessProfile"("tenantId", "visibility", "isPublicListed");

-- CreateIndex
CREATE INDEX "BusinessProfile_logoMediaAssetId_idx" ON "BusinessProfile"("logoMediaAssetId");

-- CreateIndex
CREATE INDEX "BusinessProfile_updatedAt_idx" ON "BusinessProfile"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessProfile_tenantId_legalEntityId_key" ON "BusinessProfile"("tenantId", "legalEntityId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessProfile_tenantId_legalEntityId_id_key" ON "BusinessProfile"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE INDEX "BranchProfile_tenantId_legalEntityId_status_idx" ON "BranchProfile"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "BranchProfile_tenantId_visibility_isPublicListed_idx" ON "BranchProfile"("tenantId", "visibility", "isPublicListed");

-- CreateIndex
CREATE INDEX "BranchProfile_logoMediaAssetId_idx" ON "BranchProfile"("logoMediaAssetId");

-- CreateIndex
CREATE INDEX "BranchProfile_updatedAt_idx" ON "BranchProfile"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BranchProfile_tenantId_legalEntityId_branchId_key" ON "BranchProfile"("tenantId", "legalEntityId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "BranchProfile_tenantId_legalEntityId_id_key" ON "BranchProfile"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE INDEX "BusinessAddress_tenantId_legalEntityId_businessProfileId_status_idx" ON "BusinessAddress"("tenantId", "legalEntityId", "businessProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessAddress_tenantId_legalEntityId_branchProfileId_status_idx" ON "BusinessAddress"("tenantId", "legalEntityId", "branchProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessAddress_businessProfileId_addressType_isPrimary_idx" ON "BusinessAddress"("businessProfileId", "addressType", "isPrimary");

-- CreateIndex
CREATE INDEX "BusinessAddress_branchProfileId_addressType_isPrimary_idx" ON "BusinessAddress"("branchProfileId", "addressType", "isPrimary");

-- CreateIndex
CREATE INDEX "BusinessAddress_countryCode_province_city_idx" ON "BusinessAddress"("countryCode", "province", "city");

-- CreateIndex
CREATE INDEX "BusinessAddress_archivedAt_idx" ON "BusinessAddress"("archivedAt");

-- CreateIndex
CREATE INDEX "BusinessContact_tenantId_legalEntityId_businessProfileId_status_idx" ON "BusinessContact"("tenantId", "legalEntityId", "businessProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessContact_tenantId_legalEntityId_branchProfileId_status_idx" ON "BusinessContact"("tenantId", "legalEntityId", "branchProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessContact_businessProfileId_contactType_isPrimary_idx" ON "BusinessContact"("businessProfileId", "contactType", "isPrimary");

-- CreateIndex
CREATE INDEX "BusinessContact_branchProfileId_contactType_isPrimary_idx" ON "BusinessContact"("branchProfileId", "contactType", "isPrimary");

-- CreateIndex
CREATE INDEX "BusinessContact_contactType_normalizedValue_idx" ON "BusinessContact"("contactType", "normalizedValue");

-- CreateIndex
CREATE INDEX "BusinessContact_verificationStatus_verificationExpiresAt_idx" ON "BusinessContact"("verificationStatus", "verificationExpiresAt");

-- CreateIndex
CREATE INDEX "BusinessContact_archivedAt_idx" ON "BusinessContact"("archivedAt");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_tenantId_legalEntityId_businessProfileId_status_idx" ON "BusinessSocialLink"("tenantId", "legalEntityId", "businessProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_tenantId_legalEntityId_branchProfileId_status_idx" ON "BusinessSocialLink"("tenantId", "legalEntityId", "branchProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_businessProfileId_platformKey_idx" ON "BusinessSocialLink"("businessProfileId", "platformKey");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_branchProfileId_platformKey_idx" ON "BusinessSocialLink"("branchProfileId", "platformKey");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_businessProfileId_isFeatured_sortOrder_idx" ON "BusinessSocialLink"("businessProfileId", "isFeatured", "sortOrder");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_branchProfileId_isFeatured_sortOrder_idx" ON "BusinessSocialLink"("branchProfileId", "isFeatured", "sortOrder");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_normalizedUrl_idx" ON "BusinessSocialLink"("normalizedUrl");

-- CreateIndex
CREATE INDEX "BusinessSocialLink_archivedAt_idx" ON "BusinessSocialLink"("archivedAt");

-- CreateIndex
CREATE INDEX "BusinessBranding_tenantId_legalEntityId_businessProfileId_status_idx" ON "BusinessBranding"("tenantId", "legalEntityId", "businessProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessBranding_tenantId_legalEntityId_branchProfileId_status_idx" ON "BusinessBranding"("tenantId", "legalEntityId", "branchProfileId", "status");

-- CreateIndex
CREATE INDEX "BusinessBranding_businessProfileId_isDefault_idx" ON "BusinessBranding"("businessProfileId", "isDefault");

-- CreateIndex
CREATE INDEX "BusinessBranding_branchProfileId_isDefault_idx" ON "BusinessBranding"("branchProfileId", "isDefault");

-- CreateIndex
CREATE INDEX "BusinessBranding_printDocumentTemplateId_idx" ON "BusinessBranding"("printDocumentTemplateId");

-- CreateIndex
CREATE INDEX "BusinessBranding_status_updatedAt_idx" ON "BusinessBranding"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessBranding_tenantId_legalEntityId_businessProfileId_brandingKey_key" ON "BusinessBranding"("tenantId", "legalEntityId", "businessProfileId", "brandingKey");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessBranding_tenantId_legalEntityId_branchProfileId_brandingKey_key" ON "BusinessBranding"("tenantId", "legalEntityId", "branchProfileId", "brandingKey");

-- CreateIndex
CREATE INDEX "Product_tenantId_status_name_idx" ON "Product"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "Product_tenantId_normalizedName_idx" ON "Product"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "Product_tenantId_kind_status_idx" ON "Product"("tenantId", "kind", "status");

-- CreateIndex
CREATE INDEX "Product_tenantId_categoryId_status_idx" ON "Product"("tenantId", "categoryId", "status");

-- CreateIndex
CREATE INDEX "Product_tenantId_brandId_status_idx" ON "Product"("tenantId", "brandId", "status");

-- CreateIndex
CREATE INDEX "Product_tenantId_baseUnitId_idx" ON "Product"("tenantId", "baseUnitId");

-- CreateIndex
CREATE INDEX "Product_tenantId_taxCategoryId_idx" ON "Product"("tenantId", "taxCategoryId");

-- CreateIndex
CREATE INDEX "Product_tenantId_trackInventory_status_idx" ON "Product"("tenantId", "trackInventory", "status");

-- CreateIndex
CREATE INDEX "Product_tenantId_trackLots_idx" ON "Product"("tenantId", "trackLots");

-- CreateIndex
CREATE INDEX "Product_tenantId_trackSerialNumbers_idx" ON "Product"("tenantId", "trackSerialNumbers");

-- CreateIndex
CREATE INDEX "Product_tenantId_isSellable_status_idx" ON "Product"("tenantId", "isSellable", "status");

-- CreateIndex
CREATE INDEX "Product_tenantId_isPurchasable_status_idx" ON "Product"("tenantId", "isPurchasable", "status");

-- CreateIndex
CREATE INDEX "Product_tenantId_isFeatured_sortOrder_idx" ON "Product"("tenantId", "isFeatured", "sortOrder");

-- CreateIndex
CREATE INDEX "Product_tenantId_sourceKey_externalReference_idx" ON "Product"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "Product_createdById_idx" ON "Product"("createdById");

-- CreateIndex
CREATE INDEX "Product_updatedById_idx" ON "Product"("updatedById");

-- CreateIndex
CREATE INDEX "Product_originDeviceId_idx" ON "Product"("originDeviceId");

-- CreateIndex
CREATE INDEX "Product_archivedAt_idx" ON "Product"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Product_tenantId_id_key" ON "Product"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Product_tenantId_code_key" ON "Product"("tenantId", "code");

-- CreateIndex
CREATE INDEX "ProductVariant_tenantId_productId_status_idx" ON "ProductVariant"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "ProductVariant_tenantId_productId_isDefault_idx" ON "ProductVariant"("tenantId", "productId", "isDefault");

-- CreateIndex
CREATE INDEX "ProductVariant_tenantId_productId_sortOrder_idx" ON "ProductVariant"("tenantId", "productId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProductVariant_tenantId_attributeSignature_idx" ON "ProductVariant"("tenantId", "attributeSignature");

-- CreateIndex
CREATE INDEX "ProductVariant_tenantId_manufacturerPartNumber_idx" ON "ProductVariant"("tenantId", "manufacturerPartNumber");

-- CreateIndex
CREATE INDEX "ProductVariant_tenantId_sourceKey_externalReference_idx" ON "ProductVariant"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "ProductVariant_createdById_idx" ON "ProductVariant"("createdById");

-- CreateIndex
CREATE INDEX "ProductVariant_updatedById_idx" ON "ProductVariant"("updatedById");

-- CreateIndex
CREATE INDEX "ProductVariant_originDeviceId_idx" ON "ProductVariant"("originDeviceId");

-- CreateIndex
CREATE INDEX "ProductVariant_archivedAt_idx" ON "ProductVariant"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_tenantId_id_key" ON "ProductVariant"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_tenantId_productId_id_key" ON "ProductVariant"("tenantId", "productId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_tenantId_productId_variantKey_key" ON "ProductVariant"("tenantId", "productId", "variantKey");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_tenantId_skuNormalized_key" ON "ProductVariant"("tenantId", "skuNormalized");

-- CreateIndex
CREATE INDEX "Category_tenantId_parentCategoryId_status_idx" ON "Category"("tenantId", "parentCategoryId", "status");

-- CreateIndex
CREATE INDEX "Category_tenantId_status_name_idx" ON "Category"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "Category_tenantId_normalizedName_idx" ON "Category"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "Category_tenantId_hierarchyPath_idx" ON "Category"("tenantId", "hierarchyPath");

-- CreateIndex
CREATE INDEX "Category_tenantId_depth_sortOrder_idx" ON "Category"("tenantId", "depth", "sortOrder");

-- CreateIndex
CREATE INDEX "Category_tenantId_isFeatured_sortOrder_idx" ON "Category"("tenantId", "isFeatured", "sortOrder");

-- CreateIndex
CREATE INDEX "Category_tenantId_sourceKey_externalReference_idx" ON "Category"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "Category_createdById_idx" ON "Category"("createdById");

-- CreateIndex
CREATE INDEX "Category_updatedById_idx" ON "Category"("updatedById");

-- CreateIndex
CREATE INDEX "Category_archivedAt_idx" ON "Category"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Category_tenantId_id_key" ON "Category"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Category_tenantId_code_key" ON "Category"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Category_tenantId_slug_key" ON "Category"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "Brand_tenantId_status_name_idx" ON "Brand"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "Brand_tenantId_normalizedName_idx" ON "Brand"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "Brand_tenantId_isFeatured_sortOrder_idx" ON "Brand"("tenantId", "isFeatured", "sortOrder");

-- CreateIndex
CREATE INDEX "Brand_tenantId_countryCode_idx" ON "Brand"("tenantId", "countryCode");

-- CreateIndex
CREATE INDEX "Brand_tenantId_sourceKey_externalReference_idx" ON "Brand"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "Brand_createdById_idx" ON "Brand"("createdById");

-- CreateIndex
CREATE INDEX "Brand_updatedById_idx" ON "Brand"("updatedById");

-- CreateIndex
CREATE INDEX "Brand_archivedAt_idx" ON "Brand"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_tenantId_id_key" ON "Brand"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_tenantId_code_key" ON "Brand"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_tenantId_slug_key" ON "Brand"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "ProductBarcode_tenantId_productId_status_idx" ON "ProductBarcode"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "ProductBarcode_tenantId_productId_productVariantId_status_idx" ON "ProductBarcode"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "ProductBarcode_tenantId_productId_isPrimary_idx" ON "ProductBarcode"("tenantId", "productId", "isPrimary");

-- CreateIndex
CREATE INDEX "ProductBarcode_tenantId_productVariantId_isPrimary_idx" ON "ProductBarcode"("tenantId", "productVariantId", "isPrimary");

-- CreateIndex
CREATE INDEX "ProductBarcode_tenantId_format_status_idx" ON "ProductBarcode"("tenantId", "format", "status");

-- CreateIndex
CREATE INDEX "ProductBarcode_tenantId_sourceKey_externalReference_idx" ON "ProductBarcode"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "ProductBarcode_createdById_idx" ON "ProductBarcode"("createdById");

-- CreateIndex
CREATE INDEX "ProductBarcode_updatedById_idx" ON "ProductBarcode"("updatedById");

-- CreateIndex
CREATE INDEX "ProductBarcode_originDeviceId_idx" ON "ProductBarcode"("originDeviceId");

-- CreateIndex
CREATE INDEX "ProductBarcode_archivedAt_idx" ON "ProductBarcode"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductBarcode_tenantId_id_key" ON "ProductBarcode"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductBarcode_tenantId_normalizedValue_key" ON "ProductBarcode"("tenantId", "normalizedValue");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_status_name_idx" ON "ProductAttribute"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_dataType_status_idx" ON "ProductAttribute"("tenantId", "dataType", "status");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_scope_status_idx" ON "ProductAttribute"("tenantId", "scope", "status");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_isVariantDefining_idx" ON "ProductAttribute"("tenantId", "isVariantDefining");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_isFilterable_idx" ON "ProductAttribute"("tenantId", "isFilterable");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_isSearchable_idx" ON "ProductAttribute"("tenantId", "isSearchable");

-- CreateIndex
CREATE INDEX "ProductAttribute_tenantId_attributeGroupKey_sortOrder_idx" ON "ProductAttribute"("tenantId", "attributeGroupKey", "sortOrder");

-- CreateIndex
CREATE INDEX "ProductAttribute_createdById_idx" ON "ProductAttribute"("createdById");

-- CreateIndex
CREATE INDEX "ProductAttribute_updatedById_idx" ON "ProductAttribute"("updatedById");

-- CreateIndex
CREATE INDEX "ProductAttribute_archivedAt_idx" ON "ProductAttribute"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttribute_tenantId_id_key" ON "ProductAttribute"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttribute_tenantId_code_key" ON "ProductAttribute"("tenantId", "code");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_productId_status_idx" ON "ProductAttributeValue"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_productId_productVariantId_status_idx" ON "ProductAttributeValue"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_status_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "status");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_valueTextNormalized_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "valueTextNormalized");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_valueInteger_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "valueInteger");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_valueDecimalScaled_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "valueDecimalScaled");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_valueBoolean_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "valueBoolean");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_valueDate_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "valueDate");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_selectedOptionKey_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "selectedOptionKey");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_tenantId_attributeId_valueFingerprint_idx" ON "ProductAttributeValue"("tenantId", "attributeId", "valueFingerprint");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_createdById_idx" ON "ProductAttributeValue"("createdById");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_updatedById_idx" ON "ProductAttributeValue"("updatedById");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_originDeviceId_idx" ON "ProductAttributeValue"("originDeviceId");

-- CreateIndex
CREATE INDEX "ProductAttributeValue_archivedAt_idx" ON "ProductAttributeValue"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttributeValue_tenantId_id_key" ON "ProductAttributeValue"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttributeValue_tenantId_attributeId_targetKey_key" ON "ProductAttributeValue"("tenantId", "attributeId", "targetKey");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_entityType_status_idx" ON "CustomFieldDefinition"("tenantId", "entityType", "status");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_dataType_status_idx" ON "CustomFieldDefinition"("tenantId", "dataType", "status");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_fieldGroupKey_sortOrder_idx" ON "CustomFieldDefinition"("tenantId", "fieldGroupKey", "sortOrder");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_visibility_status_idx" ON "CustomFieldDefinition"("tenantId", "visibility", "status");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_isRequired_idx" ON "CustomFieldDefinition"("tenantId", "isRequired");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_isSearchable_idx" ON "CustomFieldDefinition"("tenantId", "isSearchable");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_isFilterable_idx" ON "CustomFieldDefinition"("tenantId", "isFilterable");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_isSensitive_idx" ON "CustomFieldDefinition"("tenantId", "isSensitive");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_tenantId_syncPolicy_idx" ON "CustomFieldDefinition"("tenantId", "syncPolicy");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_readPermissionCode_idx" ON "CustomFieldDefinition"("readPermissionCode");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_writePermissionCode_idx" ON "CustomFieldDefinition"("writePermissionCode");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_createdById_idx" ON "CustomFieldDefinition"("createdById");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_updatedById_idx" ON "CustomFieldDefinition"("updatedById");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_originDeviceId_idx" ON "CustomFieldDefinition"("originDeviceId");

-- CreateIndex
CREATE INDEX "CustomFieldDefinition_archivedAt_idx" ON "CustomFieldDefinition"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldDefinition_tenantId_id_key" ON "CustomFieldDefinition"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldDefinition_tenantId_id_entityType_key" ON "CustomFieldDefinition"("tenantId", "id", "entityType");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldDefinition_tenantId_entityType_fieldKey_key" ON "CustomFieldDefinition"("tenantId", "entityType", "fieldKey");

-- CreateIndex
CREATE INDEX "CustomFieldOption_tenantId_definitionId_status_idx" ON "CustomFieldOption"("tenantId", "definitionId", "status");

-- CreateIndex
CREATE INDEX "CustomFieldOption_tenantId_definitionId_sortOrder_idx" ON "CustomFieldOption"("tenantId", "definitionId", "sortOrder");

-- CreateIndex
CREATE INDEX "CustomFieldOption_tenantId_definitionId_isDefault_idx" ON "CustomFieldOption"("tenantId", "definitionId", "isDefault");

-- CreateIndex
CREATE INDEX "CustomFieldOption_tenantId_definitionId_normalizedLabel_idx" ON "CustomFieldOption"("tenantId", "definitionId", "normalizedLabel");

-- CreateIndex
CREATE INDEX "CustomFieldOption_createdById_idx" ON "CustomFieldOption"("createdById");

-- CreateIndex
CREATE INDEX "CustomFieldOption_updatedById_idx" ON "CustomFieldOption"("updatedById");

-- CreateIndex
CREATE INDEX "CustomFieldOption_archivedAt_idx" ON "CustomFieldOption"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldOption_tenantId_definitionId_id_key" ON "CustomFieldOption"("tenantId", "definitionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldOption_tenantId_definitionId_optionKey_key" ON "CustomFieldOption"("tenantId", "definitionId", "optionKey");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_entityType_entityId_status_idx" ON "CustomFieldValue"("tenantId", "entityType", "entityId", "status");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_status_idx" ON "CustomFieldValue"("tenantId", "definitionId", "status");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueTextNormalized_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueTextNormalized");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueInteger_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueInteger");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueDecimalScaled_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueDecimalScaled");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueBoolean_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueBoolean");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueDate_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueDate");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueDateTime_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueDateTime");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_selectedOptionId_idx" ON "CustomFieldValue"("tenantId", "definitionId", "selectedOptionId");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_definitionId_valueFingerprint_idx" ON "CustomFieldValue"("tenantId", "definitionId", "valueFingerprint");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_source_createdAt_idx" ON "CustomFieldValue"("tenantId", "source", "createdAt");

-- CreateIndex
CREATE INDEX "CustomFieldValue_tenantId_status_updatedAt_idx" ON "CustomFieldValue"("tenantId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "CustomFieldValue_createdById_idx" ON "CustomFieldValue"("createdById");

-- CreateIndex
CREATE INDEX "CustomFieldValue_updatedById_idx" ON "CustomFieldValue"("updatedById");

-- CreateIndex
CREATE INDEX "CustomFieldValue_originDeviceId_idx" ON "CustomFieldValue"("originDeviceId");

-- CreateIndex
CREATE INDEX "CustomFieldValue_effectiveFrom_idx" ON "CustomFieldValue"("effectiveFrom");

-- CreateIndex
CREATE INDEX "CustomFieldValue_effectiveUntil_idx" ON "CustomFieldValue"("effectiveUntil");

-- CreateIndex
CREATE INDEX "CustomFieldValue_archivedAt_idx" ON "CustomFieldValue"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldValue_tenantId_id_key" ON "CustomFieldValue"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldValue_tenantId_definitionId_entityType_entityId_occurrenceIndex_key" ON "CustomFieldValue"("tenantId", "definitionId", "entityType", "entityId", "occurrenceIndex");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldValue_tenantId_definitionId_entityType_entityId_selectedOptionId_key" ON "CustomFieldValue"("tenantId", "definitionId", "entityType", "entityId", "selectedOptionId");

-- CreateIndex
CREATE INDEX "Device_tenantId_status_kind_idx" ON "Device"("tenantId", "status", "kind");

-- CreateIndex
CREATE INDEX "Device_tenantId_legalEntityId_branchId_status_idx" ON "Device"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Device_tenantId_assignedUserId_status_idx" ON "Device"("tenantId", "assignedUserId", "status");

-- CreateIndex
CREATE INDEX "Device_tenantId_installationIdHash_idx" ON "Device"("tenantId", "installationIdHash");

-- CreateIndex
CREATE INDEX "Device_tenantId_hardwareFingerprintHash_idx" ON "Device"("tenantId", "hardwareFingerprintHash");

-- CreateIndex
CREATE INDEX "Device_tenantId_publicKeyFingerprint_idx" ON "Device"("tenantId", "publicKeyFingerprint");

-- CreateIndex
CREATE INDEX "Device_tenantId_trustStatus_idx" ON "Device"("tenantId", "trustStatus");

-- CreateIndex
CREATE INDEX "Device_tenantId_lastSeenAt_idx" ON "Device"("tenantId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Device_tenantId_lastSyncAt_idx" ON "Device"("tenantId", "lastSyncAt");

-- CreateIndex
CREATE INDEX "Device_status_lastAuthenticatedAt_idx" ON "Device"("status", "lastAuthenticatedAt");

-- CreateIndex
CREATE INDEX "Device_status_archivedAt_idx" ON "Device"("status", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Device_tenantId_id_key" ON "Device"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Device_tenantId_deviceCode_key" ON "Device"("tenantId", "deviceCode");

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentInvitation_tokenHash_key" ON "EnrollmentInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_tenantId_status_expiresAt_idx" ON "EnrollmentInvitation"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_tenantId_legalEntityId_branchId_status_idx" ON "EnrollmentInvitation"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_tenantId_scope_status_idx" ON "EnrollmentInvitation"("tenantId", "scope", "status");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_createdById_issuedAt_idx" ON "EnrollmentInvitation"("createdById", "issuedAt");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_issuedFromDeviceId_idx" ON "EnrollmentInvitation"("issuedFromDeviceId");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_status_consumedAt_idx" ON "EnrollmentInvitation"("status", "consumedAt");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_status_revokedAt_idx" ON "EnrollmentInvitation"("status", "revokedAt");

-- CreateIndex
CREATE INDEX "EnrollmentInvitation_expiresAt_idx" ON "EnrollmentInvitation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentInvitation_tenantId_id_key" ON "EnrollmentInvitation"("tenantId", "id");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_tenantId_invitationId_status_idx" ON "EnrollmentRequest"("tenantId", "invitationId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_tenantId_legalEntityId_branchId_status_idx" ON "EnrollmentRequest"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_tenantId_deviceId_idx" ON "EnrollmentRequest"("tenantId", "deviceId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_tenantId_publicKeyFingerprint_idx" ON "EnrollmentRequest"("tenantId", "publicKeyFingerprint");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_tenantId_status_requestedAt_idx" ON "EnrollmentRequest"("tenantId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_tenantId_status_expiresAt_idx" ON "EnrollmentRequest"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_requestedByUserId_idx" ON "EnrollmentRequest"("requestedByUserId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_reviewedByUserId_idx" ON "EnrollmentRequest"("reviewedByUserId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_status_challengeExpiresAt_idx" ON "EnrollmentRequest"("status", "challengeExpiresAt");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_status_approvedAt_idx" ON "EnrollmentRequest"("status", "approvedAt");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_status_rejectedAt_idx" ON "EnrollmentRequest"("status", "rejectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentRequest_tenantId_id_key" ON "EnrollmentRequest"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentRequest_tenantId_requestKey_key" ON "EnrollmentRequest"("tenantId", "requestKey");

-- CreateIndex
CREATE INDEX "DeviceCredential_tenantId_deviceId_status_idx" ON "DeviceCredential"("tenantId", "deviceId", "status");

-- CreateIndex
CREATE INDEX "DeviceCredential_tenantId_deviceId_purpose_status_idx" ON "DeviceCredential"("tenantId", "deviceId", "purpose", "status");

-- CreateIndex
CREATE INDEX "DeviceCredential_tenantId_enrollmentRequestId_idx" ON "DeviceCredential"("tenantId", "enrollmentRequestId");

-- CreateIndex
CREATE INDEX "DeviceCredential_status_expiresAt_idx" ON "DeviceCredential"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "DeviceCredential_status_lastUsedAt_idx" ON "DeviceCredential"("status", "lastUsedAt");

-- CreateIndex
CREATE INDEX "DeviceCredential_certificateSerialNumber_idx" ON "DeviceCredential"("certificateSerialNumber");

-- CreateIndex
CREATE INDEX "DeviceCredential_revokedAt_idx" ON "DeviceCredential"("revokedAt");

-- CreateIndex
CREATE INDEX "DeviceCredential_supersededAt_idx" ON "DeviceCredential"("supersededAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceCredential_tenantId_deviceId_id_key" ON "DeviceCredential"("tenantId", "deviceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceCredential_tenantId_deviceId_credentialVersion_key" ON "DeviceCredential"("tenantId", "deviceId", "credentialVersion");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceCredential_tenantId_publicKeyFingerprint_key" ON "DeviceCredential"("tenantId", "publicKeyFingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRevocation_eventId_key" ON "DeviceRevocation"("eventId");

-- CreateIndex
CREATE INDEX "DeviceRevocation_tenantId_deviceId_recordedAt_idx" ON "DeviceRevocation"("tenantId", "deviceId", "recordedAt");

-- CreateIndex
CREATE INDEX "DeviceRevocation_tenantId_scope_effectiveAt_idx" ON "DeviceRevocation"("tenantId", "scope", "effectiveAt");

-- CreateIndex
CREATE INDEX "DeviceRevocation_tenantId_credentialId_idx" ON "DeviceRevocation"("tenantId", "credentialId");

-- CreateIndex
CREATE INDEX "DeviceRevocation_issuedByUserId_idx" ON "DeviceRevocation"("issuedByUserId");

-- CreateIndex
CREATE INDEX "DeviceRevocation_issuedByDeviceId_idx" ON "DeviceRevocation"("issuedByDeviceId");

-- CreateIndex
CREATE INDEX "DeviceRevocation_effectiveAt_idx" ON "DeviceRevocation"("effectiveAt");

-- CreateIndex
CREATE INDEX "DeviceRevocation_publishedAt_idx" ON "DeviceRevocation"("publishedAt");

-- CreateIndex
CREATE INDEX "DeviceRevocation_lastPublishAttemptAt_idx" ON "DeviceRevocation"("lastPublishAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRevocation_tenantId_id_key" ON "DeviceRevocation"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRevocation_tenantId_idempotencyKey_key" ON "DeviceRevocation"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRevocation_tenantId_deviceId_revocationSequence_key" ON "DeviceRevocation"("tenantId", "deviceId", "revocationSequence");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_legalEntityId_branchId_status_idx" ON "DocumentTemplate"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_scope_status_idx" ON "DocumentTemplate"("tenantId", "scope", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_scopeKey_documentType_status_idx" ON "DocumentTemplate"("tenantId", "scopeKey", "documentType", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_documentType_locale_status_idx" ON "DocumentTemplate"("tenantId", "documentType", "locale", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_renderFormat_status_idx" ON "DocumentTemplate"("tenantId", "renderFormat", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_engine_status_idx" ON "DocumentTemplate"("tenantId", "engine", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_templateFamilyKey_revision_idx" ON "DocumentTemplate"("tenantId", "templateFamilyKey", "revision");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_isDefault_status_idx" ON "DocumentTemplate"("tenantId", "isDefault", "status");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_paperType_idx" ON "DocumentTemplate"("tenantId", "paperType");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_textDirection_idx" ON "DocumentTemplate"("tenantId", "textDirection");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_contentHash_idx" ON "DocumentTemplate"("tenantId", "contentHash");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_approvedContentHash_idx" ON "DocumentTemplate"("tenantId", "approvedContentHash");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_supersedesTemplateId_idx" ON "DocumentTemplate"("tenantId", "supersedesTemplateId");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_sourceKey_externalReference_idx" ON "DocumentTemplate"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_status_effectiveFrom_idx" ON "DocumentTemplate"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "DocumentTemplate_tenantId_status_effectiveUntil_idx" ON "DocumentTemplate"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "DocumentTemplate_createdById_idx" ON "DocumentTemplate"("createdById");

-- CreateIndex
CREATE INDEX "DocumentTemplate_updatedById_idx" ON "DocumentTemplate"("updatedById");

-- CreateIndex
CREATE INDEX "DocumentTemplate_approvedById_idx" ON "DocumentTemplate"("approvedById");

-- CreateIndex
CREATE INDEX "DocumentTemplate_originDeviceId_idx" ON "DocumentTemplate"("originDeviceId");

-- CreateIndex
CREATE INDEX "DocumentTemplate_archivedAt_idx" ON "DocumentTemplate"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTemplate_tenantId_id_key" ON "DocumentTemplate"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTemplate_tenantId_scopeKey_documentType_locale_templateKey_revision_key" ON "DocumentTemplate"("tenantId", "scopeKey", "documentType", "locale", "templateKey", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTemplate_tenantId_scopeKey_templateFamilyKey_revision_renderFormat_locale_key" ON "DocumentTemplate"("tenantId", "scopeKey", "templateFamilyKey", "revision", "renderFormat", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTemplate_tenantId_legalEntityId_id_key" ON "DocumentTemplate"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_legalEntityId_branchId_status_idx" ON "Attachment"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_mediaAssetId_idx" ON "Attachment"("tenantId", "mediaAssetId");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_source_status_idx" ON "Attachment"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_visibility_status_idx" ON "Attachment"("tenantId", "visibility", "status");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_scanStatus_status_idx" ON "Attachment"("tenantId", "scanStatus", "status");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_declaredMimeType_idx" ON "Attachment"("tenantId", "declaredMimeType");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_detectedMimeType_idx" ON "Attachment"("tenantId", "detectedMimeType");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_contentSha256_idx" ON "Attachment"("tenantId", "contentSha256");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_fileName_idx" ON "Attachment"("tenantId", "fileName");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_externalStorageProviderKey_idx" ON "Attachment"("tenantId", "externalStorageProviderKey");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_externalFileReference_idx" ON "Attachment"("tenantId", "externalFileReference");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_isEncrypted_idx" ON "Attachment"("tenantId", "isEncrypted");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_isTemporary_idx" ON "Attachment"("tenantId", "isTemporary");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_containsSensitiveData_idx" ON "Attachment"("tenantId", "containsSensitiveData");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_requiresAccessAudit_idx" ON "Attachment"("tenantId", "requiresAccessAudit");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_classificationCode_idx" ON "Attachment"("tenantId", "classificationCode");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_retentionPolicyKey_idx" ON "Attachment"("tenantId", "retentionPolicyKey");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_sourceEventId_idx" ON "Attachment"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_externalReference_idx" ON "Attachment"("tenantId", "externalReference");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_legalHold_idx" ON "Attachment"("tenantId", "legalHold");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_expiresAt_idx" ON "Attachment"("tenantId", "expiresAt");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_retentionUntil_idx" ON "Attachment"("tenantId", "retentionUntil");

-- CreateIndex
CREATE INDEX "Attachment_tenantId_status_createdAt_idx" ON "Attachment"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Attachment_uploadedById_idx" ON "Attachment"("uploadedById");

-- CreateIndex
CREATE INDEX "Attachment_createdById_idx" ON "Attachment"("createdById");

-- CreateIndex
CREATE INDEX "Attachment_updatedById_idx" ON "Attachment"("updatedById");

-- CreateIndex
CREATE INDEX "Attachment_originDeviceId_idx" ON "Attachment"("originDeviceId");

-- CreateIndex
CREATE INDEX "Attachment_archivedAt_idx" ON "Attachment"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_tenantId_id_key" ON "Attachment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_tenantId_attachmentKey_key" ON "Attachment"("tenantId", "attachmentKey");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_tenantId_idempotencyKey_key" ON "Attachment"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_legalEntityId_branchId_status_idx" ON "DocumentAttachment"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_attachmentId_status_idx" ON "DocumentAttachment"("tenantId", "attachmentId", "status");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_documentType_documentId_idx" ON "DocumentAttachment"("tenantId", "documentType", "documentId");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_documentType_documentId_status_idx" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "status");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_documentType_documentId_documentVersion_idx" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "documentVersion");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_documentType_documentId_role_idx" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "role");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_documentType_documentId_sortOrder_idx" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "sortOrder");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_documentType_documentId_isPrimary_idx" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "isPrimary");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_isRequired_status_idx" ON "DocumentAttachment"("tenantId", "isRequired", "status");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_isEvidence_status_idx" ON "DocumentAttachment"("tenantId", "isEvidence", "status");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_isImmutableReference_idx" ON "DocumentAttachment"("tenantId", "isImmutableReference");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_attachmentHashSnapshot_idx" ON "DocumentAttachment"("tenantId", "attachmentHashSnapshot");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_accessPolicyKey_idx" ON "DocumentAttachment"("tenantId", "accessPolicyKey");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_sourceEventId_idx" ON "DocumentAttachment"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "DocumentAttachment_linkedById_idx" ON "DocumentAttachment"("linkedById");

-- CreateIndex
CREATE INDEX "DocumentAttachment_revokedById_idx" ON "DocumentAttachment"("revokedById");

-- CreateIndex
CREATE INDEX "DocumentAttachment_supersededById_idx" ON "DocumentAttachment"("supersededById");

-- CreateIndex
CREATE INDEX "DocumentAttachment_originDeviceId_idx" ON "DocumentAttachment"("originDeviceId");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_linkedAt_idx" ON "DocumentAttachment"("tenantId", "linkedAt");

-- CreateIndex
CREATE INDEX "DocumentAttachment_tenantId_archivedAt_idx" ON "DocumentAttachment"("tenantId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAttachment_tenantId_id_key" ON "DocumentAttachment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAttachment_tenantId_documentType_documentId_linkKey_key" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "linkKey");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAttachment_tenantId_documentType_documentId_attachmentId_role_key" ON "DocumentAttachment"("tenantId", "documentType", "documentId", "attachmentId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAttachment_tenantId_idempotencyKey_key" ON "DocumentAttachment"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_legalEntityId_branchId_status_idx" ON "PrintJob"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_status_priority_requestedAt_idx" ON "PrintJob"("tenantId", "status", "priority", "requestedAt");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_status_nextRetryAt_idx" ON "PrintJob"("tenantId", "status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_status_expiresAt_idx" ON "PrintJob"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_type_status_idx" ON "PrintJob"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_documentType_documentId_idx" ON "PrintJob"("tenantId", "documentType", "documentId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_documentType_documentId_status_idx" ON "PrintJob"("tenantId", "documentType", "documentId", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_documentTemplateId_status_idx" ON "PrintJob"("tenantId", "documentTemplateId", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_salesInvoiceId_idx" ON "PrintJob"("tenantId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_purchaseInvoiceId_idx" ON "PrintJob"("tenantId", "purchaseInvoiceId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_printerDeviceId_status_idx" ON "PrintJob"("tenantId", "printerDeviceId", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_printerKey_status_idx" ON "PrintJob"("tenantId", "printerKey", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_printerKey_requestedAt_idx" ON "PrintJob"("tenantId", "printerKey", "requestedAt");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_reprintOfJobId_idx" ON "PrintJob"("tenantId", "reprintOfJobId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_renderFormat_status_idx" ON "PrintJob"("tenantId", "renderFormat", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_paperType_idx" ON "PrintJob"("tenantId", "paperType");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_isOfflineSpool_status_idx" ON "PrintJob"("tenantId", "isOfflineSpool", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_requiresOnlineRendering_status_idx" ON "PrintJob"("tenantId", "requiresOnlineRendering", "status");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_spoolContentHash_idx" ON "PrintJob"("tenantId", "spoolContentHash");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_renderedArtifactHash_idx" ON "PrintJob"("tenantId", "renderedArtifactHash");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_documentContentHash_idx" ON "PrintJob"("tenantId", "documentContentHash");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "PrintJob"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_sourceEventId_idx" ON "PrintJob"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_correlationId_idx" ON "PrintJob"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_originDeviceId_idx" ON "PrintJob"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_lastAttemptAt_idx" ON "PrintJob"("tenantId", "lastAttemptAt");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_completedAt_idx" ON "PrintJob"("tenantId", "completedAt");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_spoolRetentionUntil_idx" ON "PrintJob"("tenantId", "spoolRetentionUntil");

-- CreateIndex
CREATE INDEX "PrintJob_tenantId_lastSyncedAt_idx" ON "PrintJob"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "PrintJob_requestedById_idx" ON "PrintJob"("requestedById");

-- CreateIndex
CREATE INDEX "PrintJob_approvedById_idx" ON "PrintJob"("approvedById");

-- CreateIndex
CREATE INDEX "PrintJob_cancelledById_idx" ON "PrintJob"("cancelledById");

-- CreateIndex
CREATE UNIQUE INDEX "PrintJob_tenantId_id_key" ON "PrintJob"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PrintJob_tenantId_jobKey_key" ON "PrintJob"("tenantId", "jobKey");

-- CreateIndex
CREATE UNIQUE INDEX "PrintJob_tenantId_idempotencyKey_key" ON "PrintJob"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentPrintHistory_eventId_key" ON "DocumentPrintHistory"("eventId");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_printJobId_status_idx" ON "DocumentPrintHistory"("tenantId", "printJobId", "status");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_printJobId_createdAt_idx" ON "DocumentPrintHistory"("tenantId", "printJobId", "createdAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_status_createdAt_idx" ON "DocumentPrintHistory"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_status_dispatchedAt_idx" ON "DocumentPrintHistory"("tenantId", "status", "dispatchedAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_printerKey_createdAt_idx" ON "DocumentPrintHistory"("tenantId", "printerKey", "createdAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_printerDeviceId_createdAt_idx" ON "DocumentPrintHistory"("tenantId", "printerDeviceId", "createdAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_originDeviceId_createdAt_idx" ON "DocumentPrintHistory"("tenantId", "originDeviceId", "createdAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_documentTypeSnapshot_documentIdSnapshot_idx" ON "DocumentPrintHistory"("tenantId", "documentTypeSnapshot", "documentIdSnapshot");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_confirmationLevel_status_idx" ON "DocumentPrintHistory"("tenantId", "confirmationLevel", "status");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_printerJobReference_idx" ON "DocumentPrintHistory"("tenantId", "printerJobReference");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_transportReference_idx" ON "DocumentPrintHistory"("tenantId", "transportReference");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_spoolContentHash_idx" ON "DocumentPrintHistory"("tenantId", "spoolContentHash");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_renderedArtifactHash_idx" ON "DocumentPrintHistory"("tenantId", "renderedArtifactHash");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_documentContentHashSnapshot_idx" ON "DocumentPrintHistory"("tenantId", "documentContentHashSnapshot");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_isOfflineAttempt_status_idx" ON "DocumentPrintHistory"("tenantId", "isOfflineAttempt", "status");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_isReprintAttempt_idx" ON "DocumentPrintHistory"("tenantId", "isReprintAttempt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_sourceEventId_idx" ON "DocumentPrintHistory"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_correlationId_idx" ON "DocumentPrintHistory"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_errorCode_idx" ON "DocumentPrintHistory"("tenantId", "errorCode");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_acknowledgedAt_idx" ON "DocumentPrintHistory"("tenantId", "acknowledgedAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_reportedCompletedAt_idx" ON "DocumentPrintHistory"("tenantId", "reportedCompletedAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_tenantId_operatorConfirmedAt_idx" ON "DocumentPrintHistory"("tenantId", "operatorConfirmedAt");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_requestedById_idx" ON "DocumentPrintHistory"("requestedById");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_dispatchedById_idx" ON "DocumentPrintHistory"("dispatchedById");

-- CreateIndex
CREATE INDEX "DocumentPrintHistory_confirmedById_idx" ON "DocumentPrintHistory"("confirmedById");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentPrintHistory_tenantId_id_key" ON "DocumentPrintHistory"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentPrintHistory_tenantId_printJobId_attemptNumber_key" ON "DocumentPrintHistory"("tenantId", "printJobId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentPrintHistory_tenantId_printJobId_idempotencyKey_key" ON "DocumentPrintHistory"("tenantId", "printJobId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_legalEntityId_status_idx" ON "ExpenseCategory"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_parentCategoryId_status_idx" ON "ExpenseCategory"("tenantId", "parentCategoryId", "status");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_type_status_idx" ON "ExpenseCategory"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_status_name_idx" ON "ExpenseCategory"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_normalizedName_idx" ON "ExpenseCategory"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_categoryGroupKey_idx" ON "ExpenseCategory"("tenantId", "categoryGroupKey");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_categoryPath_idx" ON "ExpenseCategory"("tenantId", "categoryPath");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_hierarchyDepth_sortOrder_idx" ON "ExpenseCategory"("tenantId", "hierarchyDepth", "sortOrder");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_legalEntityId_defaultLedgerAccountId_idx" ON "ExpenseCategory"("tenantId", "legalEntityId", "defaultLedgerAccountId");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_requiresApproval_status_idx" ON "ExpenseCategory"("tenantId", "requiresApproval", "status");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_requiresReceipt_status_idx" ON "ExpenseCategory"("tenantId", "requiresReceipt", "status");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_requiresPayee_status_idx" ON "ExpenseCategory"("tenantId", "requiresPayee", "status");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_requiresCostCenter_idx" ON "ExpenseCategory"("tenantId", "requiresCostCenter");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_requiresProjectReference_idx" ON "ExpenseCategory"("tenantId", "requiresProjectReference");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_approvalPolicyKey_idx" ON "ExpenseCategory"("tenantId", "approvalPolicyKey");

-- CreateIndex
CREATE INDEX "ExpenseCategory_tenantId_sourceKey_externalReference_idx" ON "ExpenseCategory"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "ExpenseCategory_createdById_idx" ON "ExpenseCategory"("createdById");

-- CreateIndex
CREATE INDEX "ExpenseCategory_updatedById_idx" ON "ExpenseCategory"("updatedById");

-- CreateIndex
CREATE INDEX "ExpenseCategory_originDeviceId_idx" ON "ExpenseCategory"("originDeviceId");

-- CreateIndex
CREATE INDEX "ExpenseCategory_archivedAt_idx" ON "ExpenseCategory"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_tenantId_id_key" ON "ExpenseCategory"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_tenantId_code_key" ON "ExpenseCategory"("tenantId", "code");

-- CreateIndex
CREATE INDEX "Expense_tenantId_legalEntityId_branchId_status_idx" ON "Expense"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_legalEntityId_branchId_expenseDate_idx" ON "Expense"("tenantId", "legalEntityId", "branchId", "expenseDate");

-- CreateIndex
CREATE INDEX "Expense_tenantId_defaultCategoryId_status_idx" ON "Expense"("tenantId", "defaultCategoryId", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_payeePartyId_status_idx" ON "Expense"("tenantId", "payeePartyId", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_employeeId_status_idx" ON "Expense"("tenantId", "employeeId", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_source_status_idx" ON "Expense"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_settlementType_settlementStatus_idx" ON "Expense"("tenantId", "settlementType", "settlementStatus");

-- CreateIndex
CREATE INDEX "Expense_tenantId_paymentResponsibility_status_idx" ON "Expense"("tenantId", "paymentResponsibility", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_currencyMode_status_idx" ON "Expense"("tenantId", "currencyMode", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_primaryCurrencyCode_status_idx" ON "Expense"("tenantId", "primaryCurrencyCode", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_status_accountingDate_idx" ON "Expense"("tenantId", "status", "accountingDate");

-- CreateIndex
CREATE INDEX "Expense_tenantId_status_dueDate_idx" ON "Expense"("tenantId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "Expense_tenantId_status_postedAt_idx" ON "Expense"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "Expense_tenantId_servicePeriodStart_servicePeriodEnd_idx" ON "Expense"("tenantId", "servicePeriodStart", "servicePeriodEnd");

-- CreateIndex
CREATE INDEX "Expense_tenantId_supplierInvoiceNumber_idx" ON "Expense"("tenantId", "supplierInvoiceNumber");

-- CreateIndex
CREATE INDEX "Expense_tenantId_supplierReference_idx" ON "Expense"("tenantId", "supplierReference");

-- CreateIndex
CREATE INDEX "Expense_tenantId_departmentKey_idx" ON "Expense"("tenantId", "departmentKey");

-- CreateIndex
CREATE INDEX "Expense_tenantId_costCenterKey_idx" ON "Expense"("tenantId", "costCenterKey");

-- CreateIndex
CREATE INDEX "Expense_tenantId_projectKey_idx" ON "Expense"("tenantId", "projectKey");

-- CreateIndex
CREATE INDEX "Expense_tenantId_accountingPeriodId_idx" ON "Expense"("tenantId", "accountingPeriodId");

-- CreateIndex
CREATE INDEX "Expense_tenantId_journalPostingReference_idx" ON "Expense"("tenantId", "journalPostingReference");

-- CreateIndex
CREATE INDEX "Expense_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "Expense"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "Expense_tenantId_sourceKey_externalReference_idx" ON "Expense"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "Expense_tenantId_correlationId_idx" ON "Expense"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "Expense_tenantId_requiresApproval_status_idx" ON "Expense"("tenantId", "requiresApproval", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_isReimbursable_status_idx" ON "Expense"("tenantId", "isReimbursable", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_isRecurring_status_idx" ON "Expense"("tenantId", "isRecurring", "status");

-- CreateIndex
CREATE INDEX "Expense_tenantId_lastPaymentAt_idx" ON "Expense"("tenantId", "lastPaymentAt");

-- CreateIndex
CREATE INDEX "Expense_tenantId_lastReconciledAt_idx" ON "Expense"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "Expense_tenantId_lastSyncedAt_idx" ON "Expense"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "Expense_requestedById_idx" ON "Expense"("requestedById");

-- CreateIndex
CREATE INDEX "Expense_approvedById_idx" ON "Expense"("approvedById");

-- CreateIndex
CREATE INDEX "Expense_rejectedById_idx" ON "Expense"("rejectedById");

-- CreateIndex
CREATE INDEX "Expense_postedById_idx" ON "Expense"("postedById");

-- CreateIndex
CREATE INDEX "Expense_voidedById_idx" ON "Expense"("voidedById");

-- CreateIndex
CREATE INDEX "Expense_createdById_idx" ON "Expense"("createdById");

-- CreateIndex
CREATE INDEX "Expense_updatedById_idx" ON "Expense"("updatedById");

-- CreateIndex
CREATE INDEX "Expense_originDeviceId_idx" ON "Expense"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_id_key" ON "Expense"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_legalEntityId_id_key" ON "Expense"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_legalEntityId_branchId_id_key" ON "Expense"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_legalEntityId_branchId_expenseCode_key" ON "Expense"("tenantId", "legalEntityId", "branchId", "expenseCode");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_legalEntityId_branchId_documentNumber_key" ON "Expense"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_branchId_idempotencyKey_key" ON "Expense"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tenantId_branchId_sourceEventId_key" ON "Expense"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_legalEntityId_branchId_expenseId_status_idx" ON "ExpenseLine"("tenantId", "legalEntityId", "branchId", "expenseId", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_categoryId_status_idx" ON "ExpenseLine"("tenantId", "categoryId", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_legalEntityId_ledgerAccountId_idx" ON "ExpenseLine"("tenantId", "legalEntityId", "ledgerAccountId");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_productId_productVariantId_idx" ON "ExpenseLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_unitOwnerKey_unitId_idx" ON "ExpenseLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_currencyCode_status_idx" ON "ExpenseLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_expenseId_currencyCode_idx" ON "ExpenseLine"("tenantId", "expenseId", "currencyCode");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_costCenterKey_idx" ON "ExpenseLine"("tenantId", "costCenterKey");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_projectKey_idx" ON "ExpenseLine"("tenantId", "projectKey");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_departmentKey_idx" ON "ExpenseLine"("tenantId", "departmentKey");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_paymentResponsibility_status_idx" ON "ExpenseLine"("tenantId", "paymentResponsibility", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_isTaxDeductible_status_idx" ON "ExpenseLine"("tenantId", "isTaxDeductible", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_isReimbursable_status_idx" ON "ExpenseLine"("tenantId", "isReimbursable", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_requiresApproval_status_idx" ON "ExpenseLine"("tenantId", "requiresApproval", "status");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_requiresReceipt_idx" ON "ExpenseLine"("tenantId", "requiresReceipt");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_servicePeriodStart_servicePeriodEnd_idx" ON "ExpenseLine"("tenantId", "servicePeriodStart", "servicePeriodEnd");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_receiptReference_idx" ON "ExpenseLine"("tenantId", "receiptReference");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_supplierLineReference_idx" ON "ExpenseLine"("tenantId", "supplierLineReference");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_sourceEventId_idx" ON "ExpenseLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ExpenseLine_tenantId_sourceLineReference_idx" ON "ExpenseLine"("tenantId", "sourceLineReference");

-- CreateIndex
CREATE INDEX "ExpenseLine_createdById_idx" ON "ExpenseLine"("createdById");

-- CreateIndex
CREATE INDEX "ExpenseLine_updatedById_idx" ON "ExpenseLine"("updatedById");

-- CreateIndex
CREATE INDEX "ExpenseLine_originDeviceId_idx" ON "ExpenseLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseLine_tenantId_id_key" ON "ExpenseLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseLine_tenantId_legalEntityId_branchId_expenseId_id_key" ON "ExpenseLine"("tenantId", "legalEntityId", "branchId", "expenseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseLine_tenantId_expenseId_lineKey_key" ON "ExpenseLine"("tenantId", "expenseId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseLine_tenantId_expenseId_lineNumber_key" ON "ExpenseLine"("tenantId", "expenseId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "User_usernameNormalized_key" ON "User"("usernameNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "User_emailNormalized_key" ON "User"("emailNormalized");

-- CreateIndex
CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt");

-- CreateIndex
CREATE INDEX "User_status_lockedUntil_idx" ON "User"("status", "lockedUntil");

-- CreateIndex
CREATE INDEX "User_emailVerifiedAt_idx" ON "User"("emailVerifiedAt");

-- CreateIndex
CREATE INDEX "User_phoneE164_idx" ON "User"("phoneE164");

-- CreateIndex
CREATE INDEX "User_lastLoginAt_idx" ON "User"("lastLoginAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserCredential_userId_key" ON "UserCredential"("userId");

-- CreateIndex
CREATE INDEX "UserCredential_status_lockedUntil_idx" ON "UserCredential"("status", "lockedUntil");

-- CreateIndex
CREATE INDEX "UserCredential_passwordExpiresAt_idx" ON "UserCredential"("passwordExpiresAt");

-- CreateIndex
CREATE INDEX "UserCredential_revokedAt_idx" ON "UserCredential"("revokedAt");

-- CreateIndex
CREATE INDEX "UserMembership_tenantId_status_createdAt_idx" ON "UserMembership"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "UserMembership_userId_status_idx" ON "UserMembership"("userId", "status");

-- CreateIndex
CREATE INDEX "UserMembership_tenantId_expiresAt_idx" ON "UserMembership"("tenantId", "expiresAt");

-- CreateIndex
CREATE INDEX "UserMembership_invitedById_idx" ON "UserMembership"("invitedById");

-- CreateIndex
CREATE INDEX "UserMembership_approvedById_idx" ON "UserMembership"("approvedById");

-- CreateIndex
CREATE INDEX "UserMembership_revokedById_idx" ON "UserMembership"("revokedById");

-- CreateIndex
CREATE INDEX "UserMembership_createdById_idx" ON "UserMembership"("createdById");

-- CreateIndex
CREATE INDEX "UserMembership_updatedById_idx" ON "UserMembership"("updatedById");

-- CreateIndex
CREATE UNIQUE INDEX "UserMembership_tenantId_id_key" ON "UserMembership"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "UserMembership_tenantId_userId_key" ON "UserMembership"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserMembership_tenantId_memberCode_key" ON "UserMembership"("tenantId", "memberCode");

-- CreateIndex
CREATE INDEX "Employee_tenantId_status_idx" ON "Employee"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Employee_tenantId_displayName_idx" ON "Employee"("tenantId", "displayName");

-- CreateIndex
CREATE INDEX "Employee_tenantId_hiredAt_idx" ON "Employee"("tenantId", "hiredAt");

-- CreateIndex
CREATE INDEX "Employee_createdById_idx" ON "Employee"("createdById");

-- CreateIndex
CREATE INDEX "Employee_updatedById_idx" ON "Employee"("updatedById");

-- CreateIndex
CREATE INDEX "Employee_originDeviceId_idx" ON "Employee"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_tenantId_id_key" ON "Employee"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_tenantId_employeeCode_key" ON "Employee"("tenantId", "employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_tenantId_membershipId_key" ON "Employee"("tenantId", "membershipId");

-- CreateIndex
CREATE INDEX "Employment_tenantId_employeeId_effectiveFrom_idx" ON "Employment"("tenantId", "employeeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "Employment_tenantId_legalEntityId_branchId_status_idx" ON "Employment"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Employment_tenantId_legalEntityId_status_idx" ON "Employment"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "Employment_tenantId_status_effectiveFrom_idx" ON "Employment"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "Employment_tenantId_employeeId_effectiveTo_idx" ON "Employment"("tenantId", "employeeId", "effectiveTo");

-- CreateIndex
CREATE INDEX "Employment_createdById_idx" ON "Employment"("createdById");

-- CreateIndex
CREATE INDEX "Employment_updatedById_idx" ON "Employment"("updatedById");

-- CreateIndex
CREATE INDEX "Employment_originDeviceId_idx" ON "Employment"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Employment_tenantId_id_key" ON "Employment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Employment_tenantId_legalEntityId_employmentCode_key" ON "Employment"("tenantId", "legalEntityId", "employmentCode");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_legalEntityId_branchId_status_idx" ON "BackupManifest"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_databaseEngine_kind_status_idx" ON "BackupManifest"("tenantId", "databaseEngine", "kind", "status");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_status_createdAt_idx" ON "BackupManifest"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_verificationStatus_status_idx" ON "BackupManifest"("tenantId", "verificationStatus", "status");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceInstanceId_createdAt_idx" ON "BackupManifest"("tenantId", "sourceInstanceId", "createdAt");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceDatabaseIdentityHash_idx" ON "BackupManifest"("tenantId", "sourceDatabaseIdentityHash");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceNodeKey_createdAt_idx" ON "BackupManifest"("tenantId", "sourceNodeKey", "createdAt");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceDeviceId_createdAt_idx" ON "BackupManifest"("tenantId", "sourceDeviceId", "createdAt");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceBranchId_createdAt_idx" ON "BackupManifest"("tenantId", "sourceBranchId", "createdAt");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceSchemaVersion_idx" ON "BackupManifest"("tenantId", "sourceSchemaVersion");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourcePrismaMigrationHash_idx" ON "BackupManifest"("tenantId", "sourcePrismaMigrationHash");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_parentBackupManifestId_idx" ON "BackupManifest"("tenantId", "parentBackupManifestId");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_syncCheckpointId_idx" ON "BackupManifest"("tenantId", "syncCheckpointId");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceEventWatermark_idx" ON "BackupManifest"("tenantId", "sourceEventWatermark");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_storageType_status_idx" ON "BackupManifest"("tenantId", "storageType", "status");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_storageProviderKey_idx" ON "BackupManifest"("tenantId", "storageProviderKey");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_storageObjectReference_idx" ON "BackupManifest"("tenantId", "storageObjectReference");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_artifactContentSha256_idx" ON "BackupManifest"("tenantId", "artifactContentSha256");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_artifactCiphertextSha256_idx" ON "BackupManifest"("tenantId", "artifactCiphertextSha256");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_artifactManifestHash_idx" ON "BackupManifest"("tenantId", "artifactManifestHash");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_backupChainHash_idx" ON "BackupManifest"("tenantId", "backupChainHash");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_encryptionKeyReference_idx" ON "BackupManifest"("tenantId", "encryptionKeyReference");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_isConsistentSnapshot_idx" ON "BackupManifest"("tenantId", "isConsistentSnapshot");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_databaseIntegrityVerified_idx" ON "BackupManifest"("tenantId", "databaseIntegrityVerified");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_artifactIntegrityVerified_idx" ON "BackupManifest"("tenantId", "artifactIntegrityVerified");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_isRestoreSafetyBackup_idx" ON "BackupManifest"("tenantId", "isRestoreSafetyBackup");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_retentionPolicyKey_idx" ON "BackupManifest"("tenantId", "retentionPolicyKey");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_retentionUntil_idx" ON "BackupManifest"("tenantId", "retentionUntil");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_legalHold_idx" ON "BackupManifest"("tenantId", "legalHold");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_sourceEventId_idx" ON "BackupManifest"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_correlationId_idx" ON "BackupManifest"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_verifiedAt_idx" ON "BackupManifest"("tenantId", "verifiedAt");

-- CreateIndex
CREATE INDEX "BackupManifest_tenantId_lastIntegrityCheckAt_idx" ON "BackupManifest"("tenantId", "lastIntegrityCheckAt");

-- CreateIndex
CREATE INDEX "BackupManifest_requestedById_idx" ON "BackupManifest"("requestedById");

-- CreateIndex
CREATE INDEX "BackupManifest_verifiedById_idx" ON "BackupManifest"("verifiedById");

-- CreateIndex
CREATE INDEX "BackupManifest_createdById_idx" ON "BackupManifest"("createdById");

-- CreateIndex
CREATE INDEX "BackupManifest_originDeviceId_idx" ON "BackupManifest"("originDeviceId");

-- CreateIndex
CREATE INDEX "BackupManifest_archivedAt_idx" ON "BackupManifest"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BackupManifest_tenantId_id_key" ON "BackupManifest"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BackupManifest_tenantId_backupKey_key" ON "BackupManifest"("tenantId", "backupKey");

-- CreateIndex
CREATE UNIQUE INDEX "BackupManifest_tenantId_sourceInstanceId_backupSequence_key" ON "BackupManifest"("tenantId", "sourceInstanceId", "backupSequence");

-- CreateIndex
CREATE UNIQUE INDEX "BackupManifest_tenantId_sourceNodeKey_idempotencyKey_key" ON "BackupManifest"("tenantId", "sourceNodeKey", "idempotencyKey");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_legalEntityId_branchId_status_idx" ON "RestoreOperation"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_mode_status_idx" ON "RestoreOperation"("tenantId", "mode", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_identityPolicy_status_idx" ON "RestoreOperation"("tenantId", "identityPolicy", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_verificationStatus_status_idx" ON "RestoreOperation"("tenantId", "verificationStatus", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_sourceBackupManifestId_idx" ON "RestoreOperation"("tenantId", "sourceBackupManifestId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_safetyBackupManifestId_idx" ON "RestoreOperation"("tenantId", "safetyBackupManifestId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_recoverySyncCheckpointId_idx" ON "RestoreOperation"("tenantId", "recoverySyncCheckpointId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_requestedByMembershipId_status_idx" ON "RestoreOperation"("tenantId", "requestedByMembershipId", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_targetInstanceId_status_idx" ON "RestoreOperation"("tenantId", "targetInstanceId", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_targetDatabaseIdentityHash_idx" ON "RestoreOperation"("tenantId", "targetDatabaseIdentityHash");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_targetNodeKey_status_idx" ON "RestoreOperation"("tenantId", "targetNodeKey", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_targetDeviceId_idx" ON "RestoreOperation"("tenantId", "targetDeviceId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_targetBranchId_idx" ON "RestoreOperation"("tenantId", "targetBranchId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_resultingInstanceId_idx" ON "RestoreOperation"("tenantId", "resultingInstanceId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_sourceBackupInstanceIdSnapshot_idx" ON "RestoreOperation"("tenantId", "sourceBackupInstanceIdSnapshot");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_sourceBackupDatabaseIdentityHashSnapshot_idx" ON "RestoreOperation"("tenantId", "sourceBackupDatabaseIdentityHashSnapshot");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_requiresApproval_status_idx" ON "RestoreOperation"("tenantId", "requiresApproval", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_requiresSyncSuspension_status_idx" ON "RestoreOperation"("tenantId", "requiresSyncSuspension", "status");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_targetIdentityVerified_idx" ON "RestoreOperation"("tenantId", "targetIdentityVerified");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_sourceBackupVerified_idx" ON "RestoreOperation"("tenantId", "sourceBackupVerified");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_schemaCompatibilityVerified_idx" ON "RestoreOperation"("tenantId", "schemaCompatibilityVerified");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_databaseIntegrityVerified_idx" ON "RestoreOperation"("tenantId", "databaseIntegrityVerified");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_financialIntegrityVerified_idx" ON "RestoreOperation"("tenantId", "financialIntegrityVerified");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_stockIntegrityVerified_idx" ON "RestoreOperation"("tenantId", "stockIntegrityVerified");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_syncIdentityRotated_idx" ON "RestoreOperation"("tenantId", "syncIdentityRotated");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_syncReenrollmentCompleted_idx" ON "RestoreOperation"("tenantId", "syncReenrollmentCompleted");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_sourceEventId_idx" ON "RestoreOperation"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_correlationId_idx" ON "RestoreOperation"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_status_requestedAt_idx" ON "RestoreOperation"("tenantId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_status_restoreStartedAt_idx" ON "RestoreOperation"("tenantId", "status", "restoreStartedAt");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_status_completedAt_idx" ON "RestoreOperation"("tenantId", "status", "completedAt");

-- CreateIndex
CREATE INDEX "RestoreOperation_tenantId_failedAt_idx" ON "RestoreOperation"("tenantId", "failedAt");

-- CreateIndex
CREATE INDEX "RestoreOperation_requestedById_idx" ON "RestoreOperation"("requestedById");

-- CreateIndex
CREATE INDEX "RestoreOperation_approvedById_idx" ON "RestoreOperation"("approvedById");

-- CreateIndex
CREATE INDEX "RestoreOperation_startedById_idx" ON "RestoreOperation"("startedById");

-- CreateIndex
CREATE INDEX "RestoreOperation_completedById_idx" ON "RestoreOperation"("completedById");

-- CreateIndex
CREATE INDEX "RestoreOperation_rolledBackById_idx" ON "RestoreOperation"("rolledBackById");

-- CreateIndex
CREATE INDEX "RestoreOperation_originDeviceId_idx" ON "RestoreOperation"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "RestoreOperation_tenantId_id_key" ON "RestoreOperation"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RestoreOperation_tenantId_restoreKey_key" ON "RestoreOperation"("tenantId", "restoreKey");

-- CreateIndex
CREATE UNIQUE INDEX "RestoreOperation_tenantId_targetNodeKey_idempotencyKey_key" ON "RestoreOperation"("tenantId", "targetNodeKey", "idempotencyKey");

-- CreateIndex
CREATE INDEX "BackgroundJob_tenantId_legalEntityId_branchId_status_idx" ON "BackgroundJob"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_jobType_status_idx" ON "BackgroundJob"("ownerScopeKey", "jobType", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_queueKey_status_priority_idx" ON "BackgroundJob"("ownerScopeKey", "queueKey", "status", "priority");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_queueKey_status_availableAt_idx" ON "BackgroundJob"("ownerScopeKey", "queueKey", "status", "availableAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_status_scheduledAt_idx" ON "BackgroundJob"("ownerScopeKey", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_status_nextRetryAt_idx" ON "BackgroundJob"("ownerScopeKey", "status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_status_leaseExpiresAt_idx" ON "BackgroundJob"("ownerScopeKey", "status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_parentJobId_idx" ON "BackgroundJob"("ownerScopeKey", "parentJobId");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_resourceType_resourceId_idx" ON "BackgroundJob"("ownerScopeKey", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_trigger_status_idx" ON "BackgroundJob"("ownerScopeKey", "trigger", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_workerTypeKey_status_idx" ON "BackgroundJob"("ownerScopeKey", "workerTypeKey", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_workerNodeKey_status_idx" ON "BackgroundJob"("ownerScopeKey", "workerNodeKey", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_workerDeviceId_idx" ON "BackgroundJob"("ownerScopeKey", "workerDeviceId");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_leaseOwnerKey_leaseExpiresAt_idx" ON "BackgroundJob"("ownerScopeKey", "leaseOwnerKey", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_lastHeartbeatAt_idx" ON "BackgroundJob"("ownerScopeKey", "lastHeartbeatAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_isFinancialJob_status_idx" ON "BackgroundJob"("ownerScopeKey", "isFinancialJob", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_requiresOnlineAccess_status_idx" ON "BackgroundJob"("ownerScopeKey", "requiresOnlineAccess", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_requiresExclusiveExecution_status_idx" ON "BackgroundJob"("ownerScopeKey", "requiresExclusiveExecution", "status");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_payloadHash_idx" ON "BackgroundJob"("ownerScopeKey", "payloadHash");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_resultHash_idx" ON "BackgroundJob"("ownerScopeKey", "resultHash");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_correlationId_idx" ON "BackgroundJob"("ownerScopeKey", "correlationId");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_causationEventId_idx" ON "BackgroundJob"("ownerScopeKey", "causationEventId");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_attemptCount_idx" ON "BackgroundJob"("ownerScopeKey", "attemptCount");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_lastErrorClass_idx" ON "BackgroundJob"("ownerScopeKey", "lastErrorClass");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_lastErrorCode_idx" ON "BackgroundJob"("ownerScopeKey", "lastErrorCode");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_status_createdAt_idx" ON "BackgroundJob"("ownerScopeKey", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_completedAt_idx" ON "BackgroundJob"("ownerScopeKey", "completedAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_failedAt_idx" ON "BackgroundJob"("ownerScopeKey", "failedAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_ownerScopeKey_deadLetteredAt_idx" ON "BackgroundJob"("ownerScopeKey", "deadLetteredAt");

-- CreateIndex
CREATE INDEX "BackgroundJob_createdById_idx" ON "BackgroundJob"("createdById");

-- CreateIndex
CREATE INDEX "BackgroundJob_cancelledById_idx" ON "BackgroundJob"("cancelledById");

-- CreateIndex
CREATE UNIQUE INDEX "BackgroundJob_ownerScopeKey_id_key" ON "BackgroundJob"("ownerScopeKey", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BackgroundJob_ownerScopeKey_jobKey_key" ON "BackgroundJob"("ownerScopeKey", "jobKey");

-- CreateIndex
CREATE UNIQUE INDEX "BackgroundJob_ownerScopeKey_idempotencyKey_key" ON "BackgroundJob"("ownerScopeKey", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "BackgroundJob_ownerScopeKey_originNodeKey_sourceEventId_key" ON "BackgroundJob"("ownerScopeKey", "originNodeKey", "sourceEventId");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_backgroundJobId_status_idx" ON "JobAttempt"("ownerScopeKey", "backgroundJobId", "status");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_status_startedAt_idx" ON "JobAttempt"("ownerScopeKey", "status", "startedAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_workerNodeKey_startedAt_idx" ON "JobAttempt"("ownerScopeKey", "workerNodeKey", "startedAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_workerDeviceId_startedAt_idx" ON "JobAttempt"("ownerScopeKey", "workerDeviceId", "startedAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_workerInstanceKey_idx" ON "JobAttempt"("ownerScopeKey", "workerInstanceKey");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_leaseVersion_idx" ON "JobAttempt"("ownerScopeKey", "leaseVersion");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_leaseExpiresAt_idx" ON "JobAttempt"("ownerScopeKey", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_lastHeartbeatAt_idx" ON "JobAttempt"("ownerScopeKey", "lastHeartbeatAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_executionReference_idx" ON "JobAttempt"("ownerScopeKey", "executionReference");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_failureClass_idx" ON "JobAttempt"("ownerScopeKey", "failureClass");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_errorCode_idx" ON "JobAttempt"("ownerScopeKey", "errorCode");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_sourceEventId_idx" ON "JobAttempt"("ownerScopeKey", "sourceEventId");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_correlationId_idx" ON "JobAttempt"("ownerScopeKey", "correlationId");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_status_finishedAt_idx" ON "JobAttempt"("ownerScopeKey", "status", "finishedAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_failedAt_idx" ON "JobAttempt"("ownerScopeKey", "failedAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_timedOutAt_idx" ON "JobAttempt"("ownerScopeKey", "timedOutAt");

-- CreateIndex
CREATE INDEX "JobAttempt_ownerScopeKey_leaseLostAt_idx" ON "JobAttempt"("ownerScopeKey", "leaseLostAt");

-- CreateIndex
CREATE UNIQUE INDEX "JobAttempt_ownerScopeKey_id_key" ON "JobAttempt"("ownerScopeKey", "id");

-- CreateIndex
CREATE UNIQUE INDEX "JobAttempt_ownerScopeKey_backgroundJobId_attemptNumber_key" ON "JobAttempt"("ownerScopeKey", "backgroundJobId", "attemptNumber");

-- CreateIndex
CREATE INDEX "MediaAsset_tenantId_status_createdAt_idx" ON "MediaAsset"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MediaAsset_tenantId_kind_createdAt_idx" ON "MediaAsset"("tenantId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "MediaAsset_tenantId_sha256_idx" ON "MediaAsset"("tenantId", "sha256");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerUserId_createdAt_idx" ON "MediaAsset"("ownerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "MediaAsset_createdById_idx" ON "MediaAsset"("createdById");

-- CreateIndex
CREATE INDEX "MediaAsset_updatedById_idx" ON "MediaAsset"("updatedById");

-- CreateIndex
CREATE INDEX "MediaAsset_originDeviceId_idx" ON "MediaAsset"("originDeviceId");

-- CreateIndex
CREATE INDEX "MediaAsset_tenantId_legalEntityId_idx" ON "MediaAsset"("tenantId", "legalEntityId");

-- CreateIndex
CREATE INDEX "MediaAsset_tenantId_legalEntityId_branchId_idx" ON "MediaAsset"("tenantId", "legalEntityId", "branchId");

-- CreateIndex
CREATE INDEX "MediaAsset_productId_sortOrder_idx" ON "MediaAsset"("productId", "sortOrder");

-- CreateIndex
CREATE INDEX "MediaAsset_productVariantId_sortOrder_idx" ON "MediaAsset"("productVariantId", "sortOrder");

-- CreateIndex
CREATE INDEX "MediaAsset_status_purgeAfter_idx" ON "MediaAsset"("status", "purgeAfter");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_tenantId_id_key" ON "MediaAsset"("tenantId", "id");

-- CreateIndex
CREATE INDEX "MediaVariant_mediaAssetId_status_idx" ON "MediaVariant"("mediaAssetId", "status");

-- CreateIndex
CREATE INDEX "MediaVariant_mediaAssetId_kind_idx" ON "MediaVariant"("mediaAssetId", "kind");

-- CreateIndex
CREATE INDEX "MediaVariant_status_createdAt_idx" ON "MediaVariant"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MediaVariant_createdById_idx" ON "MediaVariant"("createdById");

-- CreateIndex
CREATE INDEX "MediaVariant_originDeviceId_idx" ON "MediaVariant"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaVariant_mediaAssetId_variantKey_sourceRevision_recipeVersion_key" ON "MediaVariant"("mediaAssetId", "variantKey", "sourceRevision", "recipeVersion");

-- CreateIndex
CREATE UNIQUE INDEX "MediaStorageLocation_locatorKey_key" ON "MediaStorageLocation"("locatorKey");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_tenantId_mediaAssetId_idx" ON "MediaStorageLocation"("tenantId", "mediaAssetId");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_mediaAssetId_status_idx" ON "MediaStorageLocation"("mediaAssetId", "status");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_mediaVariantId_status_idx" ON "MediaStorageLocation"("mediaVariantId", "status");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_deviceId_status_idx" ON "MediaStorageLocation"("deviceId", "status");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_backend_storageNamespace_storageKey_idx" ON "MediaStorageLocation"("backend", "storageNamespace", "storageKey");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_tenantId_backend_status_idx" ON "MediaStorageLocation"("tenantId", "backend", "status");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_status_lastVerifiedAt_idx" ON "MediaStorageLocation"("status", "lastVerifiedAt");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_status_lastSyncedAt_idx" ON "MediaStorageLocation"("status", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "MediaStorageLocation_createdById_idx" ON "MediaStorageLocation"("createdById");

-- CreateIndex
CREATE INDEX "Notification_tenantId_type_status_idx" ON "Notification"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "Notification_tenantId_priority_createdAt_idx" ON "Notification"("tenantId", "priority", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_tenantId_legalEntityId_status_idx" ON "Notification"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "Notification_tenantId_legalEntityId_branchId_status_idx" ON "Notification"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Notification_tenantId_scheduledAt_status_idx" ON "Notification"("tenantId", "scheduledAt", "status");

-- CreateIndex
CREATE INDEX "Notification_tenantId_expiresAt_idx" ON "Notification"("tenantId", "expiresAt");

-- CreateIndex
CREATE INDEX "Notification_tenantId_sourceModule_sourceAggregateType_sourceAggregateId_idx" ON "Notification"("tenantId", "sourceModule", "sourceAggregateType", "sourceAggregateId");

-- CreateIndex
CREATE INDEX "Notification_tenantId_sourceEventId_idx" ON "Notification"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "Notification_status_publishedAt_idx" ON "Notification"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "Notification_status_archivedAt_idx" ON "Notification"("status", "archivedAt");

-- CreateIndex
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_tenantId_id_key" ON "Notification"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_tenantId_idempotencyKey_key" ON "Notification"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_tenantId_notificationKey_key" ON "Notification"("tenantId", "notificationKey");

-- CreateIndex
CREATE INDEX "NotificationRecipient_tenantId_userId_status_createdAt_idx" ON "NotificationRecipient"("tenantId", "userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_tenantId_userId_readAt_idx" ON "NotificationRecipient"("tenantId", "userId", "readAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_tenantId_userId_isPinned_idx" ON "NotificationRecipient"("tenantId", "userId", "isPinned");

-- CreateIndex
CREATE INDEX "NotificationRecipient_tenantId_membershipId_status_idx" ON "NotificationRecipient"("tenantId", "membershipId", "status");

-- CreateIndex
CREATE INDEX "NotificationRecipient_tenantId_notificationId_status_idx" ON "NotificationRecipient"("tenantId", "notificationId", "status");

-- CreateIndex
CREATE INDEX "NotificationRecipient_userId_status_createdAt_idx" ON "NotificationRecipient"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_status_expiresAt_idx" ON "NotificationRecipient"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_status_lastDeliveryAttemptAt_idx" ON "NotificationRecipient"("status", "lastDeliveryAttemptAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_acknowledgedAt_idx" ON "NotificationRecipient"("acknowledgedAt");

-- CreateIndex
CREATE INDEX "NotificationRecipient_dismissedAt_idx" ON "NotificationRecipient"("dismissedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationRecipient_tenantId_id_key" ON "NotificationRecipient"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationRecipient_tenantId_notificationId_userId_key" ON "NotificationRecipient"("tenantId", "notificationId", "userId");

-- CreateIndex
CREATE INDEX "NotificationPreference_tenantId_userId_idx" ON "NotificationPreference"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "NotificationPreference_tenantId_notificationType_channel_idx" ON "NotificationPreference"("tenantId", "notificationType", "channel");

-- CreateIndex
CREATE INDEX "NotificationPreference_userId_enabled_idx" ON "NotificationPreference"("userId", "enabled");

-- CreateIndex
CREATE INDEX "NotificationPreference_muteUntil_idx" ON "NotificationPreference"("muteUntil");

-- CreateIndex
CREATE INDEX "NotificationPreference_quietHoursEnabled_idx" ON "NotificationPreference"("quietHoursEnabled");

-- CreateIndex
CREATE INDEX "NotificationPreference_digestEnabled_idx" ON "NotificationPreference"("digestEnabled");

-- CreateIndex
CREATE INDEX "NotificationPreference_updatedAt_idx" ON "NotificationPreference"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_tenantId_id_key" ON "NotificationPreference"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_tenantId_userId_notificationType_channel_key" ON "NotificationPreference"("tenantId", "userId", "notificationType", "channel");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_tenantId_recipientId_status_idx" ON "NotificationDeliveryAttempt"("tenantId", "recipientId", "status");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_tenantId_channel_status_idx" ON "NotificationDeliveryAttempt"("tenantId", "channel", "status");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_tenantId_status_scheduledAt_idx" ON "NotificationDeliveryAttempt"("tenantId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_tenantId_status_nextRetryAt_idx" ON "NotificationDeliveryAttempt"("tenantId", "status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_providerKey_providerMessageId_idx" ON "NotificationDeliveryAttempt"("providerKey", "providerMessageId");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_providerKey_providerRequestId_idx" ON "NotificationDeliveryAttempt"("providerKey", "providerRequestId");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_status_createdAt_idx" ON "NotificationDeliveryAttempt"("status", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_status_expiresAt_idx" ON "NotificationDeliveryAttempt"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_completedAt_idx" ON "NotificationDeliveryAttempt"("completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDeliveryAttempt_tenantId_id_key" ON "NotificationDeliveryAttempt"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDeliveryAttempt_tenantId_idempotencyKey_key" ON "NotificationDeliveryAttempt"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDeliveryAttempt_tenantId_recipientId_channel_attemptNumber_key" ON "NotificationDeliveryAttempt"("tenantId", "recipientId", "channel", "attemptNumber");

-- CreateIndex
CREATE INDEX "Tenant_status_createdAt_idx" ON "Tenant"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Tenant_createdById_idx" ON "Tenant"("createdById");

-- CreateIndex
CREATE INDEX "Tenant_updatedById_idx" ON "Tenant"("updatedById");

-- CreateIndex
CREATE INDEX "Tenant_originDeviceId_idx" ON "Tenant"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_code_key" ON "Tenant"("code");

-- CreateIndex
CREATE INDEX "LegalEntity_tenantId_status_name_idx" ON "LegalEntity"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "LegalEntity_tenantId_registrationNumber_idx" ON "LegalEntity"("tenantId", "registrationNumber");

-- CreateIndex
CREATE INDEX "LegalEntity_createdById_idx" ON "LegalEntity"("createdById");

-- CreateIndex
CREATE INDEX "LegalEntity_updatedById_idx" ON "LegalEntity"("updatedById");

-- CreateIndex
CREATE INDEX "LegalEntity_tenantId_originDeviceId_idx" ON "LegalEntity"("tenantId", "originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "LegalEntity_tenantId_id_key" ON "LegalEntity"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LegalEntity_tenantId_code_key" ON "LegalEntity"("tenantId", "code");

-- CreateIndex
CREATE INDEX "Branch_tenantId_legalEntityId_status_idx" ON "Branch"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "Branch_tenantId_branchGroupId_idx" ON "Branch"("tenantId", "branchGroupId");

-- CreateIndex
CREATE INDEX "Branch_createdById_idx" ON "Branch"("createdById");

-- CreateIndex
CREATE INDEX "Branch_updatedById_idx" ON "Branch"("updatedById");

-- CreateIndex
CREATE INDEX "Branch_tenantId_originDeviceId_idx" ON "Branch"("tenantId", "originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_tenantId_id_key" ON "Branch"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_tenantId_legalEntityId_id_key" ON "Branch"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_tenantId_code_key" ON "Branch"("tenantId", "code");

-- CreateIndex
CREATE INDEX "BranchGroup_tenantId_status_name_idx" ON "BranchGroup"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "BranchGroup_createdById_idx" ON "BranchGroup"("createdById");

-- CreateIndex
CREATE INDEX "BranchGroup_updatedById_idx" ON "BranchGroup"("updatedById");

-- CreateIndex
CREATE INDEX "BranchGroup_tenantId_originDeviceId_idx" ON "BranchGroup"("tenantId", "originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "BranchGroup_tenantId_id_key" ON "BranchGroup"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BranchGroup_tenantId_code_key" ON "BranchGroup"("tenantId", "code");

-- CreateIndex
CREATE INDEX "Party_tenantId_type_status_idx" ON "Party"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "Party_tenantId_status_displayName_idx" ON "Party"("tenantId", "status", "displayName");

-- CreateIndex
CREATE INDEX "Party_tenantId_normalizedName_idx" ON "Party"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "Party_tenantId_verificationStatus_idx" ON "Party"("tenantId", "verificationStatus");

-- CreateIndex
CREATE INDEX "Party_tenantId_privacyLevel_status_idx" ON "Party"("tenantId", "privacyLevel", "status");

-- CreateIndex
CREATE INDEX "Party_tenantId_organizationRegistrationNumber_idx" ON "Party"("tenantId", "organizationRegistrationNumber");

-- CreateIndex
CREATE INDEX "Party_tenantId_taxIdentificationNumber_idx" ON "Party"("tenantId", "taxIdentificationNumber");

-- CreateIndex
CREATE INDEX "Party_tenantId_sourceKey_externalReference_idx" ON "Party"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "Party_tenantId_mergedIntoPartyId_idx" ON "Party"("tenantId", "mergedIntoPartyId");

-- CreateIndex
CREATE INDEX "Party_tenantId_isSensitive_idx" ON "Party"("tenantId", "isSensitive");

-- CreateIndex
CREATE INDEX "Party_tenantId_createdAt_idx" ON "Party"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "Party_tenantId_updatedAt_idx" ON "Party"("tenantId", "updatedAt");

-- CreateIndex
CREATE INDEX "Party_createdById_idx" ON "Party"("createdById");

-- CreateIndex
CREATE INDEX "Party_updatedById_idx" ON "Party"("updatedById");

-- CreateIndex
CREATE INDEX "Party_originDeviceId_idx" ON "Party"("originDeviceId");

-- CreateIndex
CREATE INDEX "Party_archivedAt_idx" ON "Party"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Party_tenantId_id_key" ON "Party"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Party_tenantId_code_key" ON "Party"("tenantId", "code");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_partyId_status_idx" ON "PartyContact"("tenantId", "partyId", "status");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_partyId_contactType_idx" ON "PartyContact"("tenantId", "partyId", "contactType");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_partyId_isPrimary_idx" ON "PartyContact"("tenantId", "partyId", "isPrimary");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_partyId_isPreferred_idx" ON "PartyContact"("tenantId", "partyId", "isPreferred");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_contactType_normalizedValue_idx" ON "PartyContact"("tenantId", "contactType", "normalizedValue");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_verificationStatus_idx" ON "PartyContact"("tenantId", "verificationStatus");

-- CreateIndex
CREATE INDEX "PartyContact_tenantId_privacyLevel_idx" ON "PartyContact"("tenantId", "privacyLevel");

-- CreateIndex
CREATE INDEX "PartyContact_verificationExpiresAt_idx" ON "PartyContact"("verificationExpiresAt");

-- CreateIndex
CREATE INDEX "PartyContact_createdById_idx" ON "PartyContact"("createdById");

-- CreateIndex
CREATE INDEX "PartyContact_updatedById_idx" ON "PartyContact"("updatedById");

-- CreateIndex
CREATE INDEX "PartyContact_archivedAt_idx" ON "PartyContact"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyContact_tenantId_id_key" ON "PartyContact"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyContact_tenantId_partyId_contactType_normalizedValue_key" ON "PartyContact"("tenantId", "partyId", "contactType", "normalizedValue");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_partyId_status_idx" ON "PartyAddress"("tenantId", "partyId", "status");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_partyId_addressType_idx" ON "PartyAddress"("tenantId", "partyId", "addressType");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_partyId_isPrimary_idx" ON "PartyAddress"("tenantId", "partyId", "isPrimary");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_partyId_isDefaultBilling_idx" ON "PartyAddress"("tenantId", "partyId", "isDefaultBilling");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_partyId_isDefaultShipping_idx" ON "PartyAddress"("tenantId", "partyId", "isDefaultShipping");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_countryCode_province_city_idx" ON "PartyAddress"("tenantId", "countryCode", "province", "city");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_privacyLevel_idx" ON "PartyAddress"("tenantId", "privacyLevel");

-- CreateIndex
CREATE INDEX "PartyAddress_tenantId_partyId_sortOrder_idx" ON "PartyAddress"("tenantId", "partyId", "sortOrder");

-- CreateIndex
CREATE INDEX "PartyAddress_createdById_idx" ON "PartyAddress"("createdById");

-- CreateIndex
CREATE INDEX "PartyAddress_updatedById_idx" ON "PartyAddress"("updatedById");

-- CreateIndex
CREATE INDEX "PartyAddress_archivedAt_idx" ON "PartyAddress"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyAddress_tenantId_id_key" ON "PartyAddress"("tenantId", "id");

-- CreateIndex
CREATE INDEX "PartyRole_tenantId_roleType_status_idx" ON "PartyRole"("tenantId", "roleType", "status");

-- CreateIndex
CREATE INDEX "PartyRole_tenantId_partyId_status_idx" ON "PartyRole"("tenantId", "partyId", "status");

-- CreateIndex
CREATE INDEX "PartyRole_tenantId_roleType_isPreferred_idx" ON "PartyRole"("tenantId", "roleType", "isPreferred");

-- CreateIndex
CREATE INDEX "PartyRole_tenantId_roleCode_idx" ON "PartyRole"("tenantId", "roleCode");

-- CreateIndex
CREATE INDEX "PartyRole_createdById_idx" ON "PartyRole"("createdById");

-- CreateIndex
CREATE INDEX "PartyRole_updatedById_idx" ON "PartyRole"("updatedById");

-- CreateIndex
CREATE INDEX "PartyRole_archivedAt_idx" ON "PartyRole"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyRole_tenantId_id_key" ON "PartyRole"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyRole_tenantId_partyId_roleType_key" ON "PartyRole"("tenantId", "partyId", "roleType");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_sourcePartyId_status_idx" ON "PartyRelationship"("tenantId", "sourcePartyId", "status");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_targetPartyId_status_idx" ON "PartyRelationship"("tenantId", "targetPartyId", "status");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_relationshipType_status_idx" ON "PartyRelationship"("tenantId", "relationshipType", "status");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_sourcePartyId_relationshipType_idx" ON "PartyRelationship"("tenantId", "sourcePartyId", "relationshipType");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_targetPartyId_relationshipType_idx" ON "PartyRelationship"("tenantId", "targetPartyId", "relationshipType");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_validFrom_idx" ON "PartyRelationship"("tenantId", "validFrom");

-- CreateIndex
CREATE INDEX "PartyRelationship_tenantId_validUntil_idx" ON "PartyRelationship"("tenantId", "validUntil");

-- CreateIndex
CREATE INDEX "PartyRelationship_createdById_idx" ON "PartyRelationship"("createdById");

-- CreateIndex
CREATE INDEX "PartyRelationship_updatedById_idx" ON "PartyRelationship"("updatedById");

-- CreateIndex
CREATE INDEX "PartyRelationship_endedAt_idx" ON "PartyRelationship"("endedAt");

-- CreateIndex
CREATE INDEX "PartyRelationship_revokedAt_idx" ON "PartyRelationship"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyRelationship_tenantId_id_key" ON "PartyRelationship"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyRelationship_tenantId_sourcePartyId_targetPartyId_relationshipType_key" ON "PartyRelationship"("tenantId", "sourcePartyId", "targetPartyId", "relationshipType");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_legalEntityId_status_idx" ON "PartyAccount"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_legalEntityId_partyId_status_idx" ON "PartyAccount"("tenantId", "legalEntityId", "partyId", "status");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_partyId_accountType_idx" ON "PartyAccount"("tenantId", "partyId", "accountType");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_legalEntityId_currencyCode_accountType_idx" ON "PartyAccount"("tenantId", "legalEntityId", "currencyCode", "accountType");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_legalEntityId_ledgerAccountId_idx" ON "PartyAccount"("tenantId", "legalEntityId", "ledgerAccountId");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_status_lastActivityAt_idx" ON "PartyAccount"("tenantId", "status", "lastActivityAt");

-- CreateIndex
CREATE INDEX "PartyAccount_tenantId_status_lastReconciledAt_idx" ON "PartyAccount"("tenantId", "status", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "PartyAccount_createdById_idx" ON "PartyAccount"("createdById");

-- CreateIndex
CREATE INDEX "PartyAccount_updatedById_idx" ON "PartyAccount"("updatedById");

-- CreateIndex
CREATE INDEX "PartyAccount_originDeviceId_idx" ON "PartyAccount"("originDeviceId");

-- CreateIndex
CREATE INDEX "PartyAccount_archivedAt_idx" ON "PartyAccount"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyAccount_tenantId_id_key" ON "PartyAccount"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyAccount_tenantId_legalEntityId_id_key" ON "PartyAccount"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyAccount_tenantId_legalEntityId_accountCode_key" ON "PartyAccount"("tenantId", "legalEntityId", "accountCode");

-- CreateIndex
CREATE UNIQUE INDEX "PartyAccount_tenantId_legalEntityId_partyId_currencyCode_accountType_key" ON "PartyAccount"("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType");

-- CreateIndex
CREATE UNIQUE INDEX "PartyAccount_tenantId_legalEntityId_partyId_currencyCode_accountType_id_key" ON "PartyAccount"("tenantId", "legalEntityId", "partyId", "currencyCode", "accountType", "id");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_tenantId_legalEntityId_partyId_status_idx" ON "PartyCreditTerm"("tenantId", "legalEntityId", "partyId", "status");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_tenantId_legalEntityId_partyAccountId_status_idx" ON "PartyCreditTerm"("tenantId", "legalEntityId", "partyAccountId", "status");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_tenantId_legalEntityId_currencyCode_accountType_idx" ON "PartyCreditTerm"("tenantId", "legalEntityId", "currencyCode", "accountType");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_tenantId_status_effectiveFrom_idx" ON "PartyCreditTerm"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_tenantId_status_effectiveUntil_idx" ON "PartyCreditTerm"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_tenantId_approvedAt_idx" ON "PartyCreditTerm"("tenantId", "approvedAt");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_createdById_idx" ON "PartyCreditTerm"("createdById");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_updatedById_idx" ON "PartyCreditTerm"("updatedById");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_originDeviceId_idx" ON "PartyCreditTerm"("originDeviceId");

-- CreateIndex
CREATE INDEX "PartyCreditTerm_archivedAt_idx" ON "PartyCreditTerm"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyCreditTerm_tenantId_id_key" ON "PartyCreditTerm"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyCreditTerm_tenantId_legalEntityId_partyAccountId_termCode_key" ON "PartyCreditTerm"("tenantId", "legalEntityId", "partyAccountId", "termCode");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_tenantId_legalEntityId_partyId_asOfAt_idx" ON "PartyBalanceSnapshot"("tenantId", "legalEntityId", "partyId", "asOfAt");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_tenantId_legalEntityId_partyAccountId_status_idx" ON "PartyBalanceSnapshot"("tenantId", "legalEntityId", "partyAccountId", "status");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_tenantId_legalEntityId_currencyCode_accountType_idx" ON "PartyBalanceSnapshot"("tenantId", "legalEntityId", "currencyCode", "accountType");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_tenantId_status_asOfAt_idx" ON "PartyBalanceSnapshot"("tenantId", "status", "asOfAt");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_tenantId_status_calculatedAt_idx" ON "PartyBalanceSnapshot"("tenantId", "status", "calculatedAt");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_status_invalidatedAt_idx" ON "PartyBalanceSnapshot"("status", "invalidatedAt");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_sourceCutoffAt_idx" ON "PartyBalanceSnapshot"("sourceCutoffAt");

-- CreateIndex
CREATE INDEX "PartyBalanceSnapshot_createdAt_idx" ON "PartyBalanceSnapshot"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyBalanceSnapshot_tenantId_id_key" ON "PartyBalanceSnapshot"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyBalanceSnapshot_tenantId_legalEntityId_partyAccountId_asOfAt_calculationVersion_key" ON "PartyBalanceSnapshot"("tenantId", "legalEntityId", "partyAccountId", "asOfAt", "calculationVersion");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_tenantId_legalEntityId_partyId_periodStartAt_idx" ON "PartyStatementSnapshot"("tenantId", "legalEntityId", "partyId", "periodStartAt");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_tenantId_legalEntityId_partyAccountId_status_idx" ON "PartyStatementSnapshot"("tenantId", "legalEntityId", "partyAccountId", "status");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_tenantId_legalEntityId_currencyCode_accountType_idx" ON "PartyStatementSnapshot"("tenantId", "legalEntityId", "currencyCode", "accountType");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_tenantId_status_periodEndAt_idx" ON "PartyStatementSnapshot"("tenantId", "status", "periodEndAt");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_tenantId_status_calculatedAt_idx" ON "PartyStatementSnapshot"("tenantId", "status", "calculatedAt");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_status_invalidatedAt_idx" ON "PartyStatementSnapshot"("status", "invalidatedAt");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_sourceCutoffAt_idx" ON "PartyStatementSnapshot"("sourceCutoffAt");

-- CreateIndex
CREATE INDEX "PartyStatementSnapshot_createdAt_idx" ON "PartyStatementSnapshot"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartyStatementSnapshot_tenantId_id_key" ON "PartyStatementSnapshot"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartyStatementSnapshot_tenantId_legalEntityId_partyAccountId_periodStartAt_periodEndAt_calculationVersion_key" ON "PartyStatementSnapshot"("tenantId", "legalEntityId", "partyAccountId", "periodStartAt", "periodEndAt", "calculationVersion");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_eventId_key" ON "Payment"("eventId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_legalEntityId_branchId_status_idx" ON "Payment"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_partyId_status_idx" ON "Payment"("tenantId", "partyId", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_partyAccountId_status_idx" ON "Payment"("tenantId", "partyAccountId", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_paymentMethodId_status_idx" ON "Payment"("tenantId", "paymentMethodId", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_bankAccountId_status_idx" ON "Payment"("tenantId", "bankAccountId", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_currencyCode_direction_status_idx" ON "Payment"("tenantId", "currencyCode", "direction", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_source_status_idx" ON "Payment"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_settlementStatus_status_idx" ON "Payment"("tenantId", "settlementStatus", "status");

-- CreateIndex
CREATE INDEX "Payment_tenantId_posTerminalId_posSessionId_idx" ON "Payment"("tenantId", "posTerminalId", "posSessionId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_status_paymentDate_idx" ON "Payment"("tenantId", "status", "paymentDate");

-- CreateIndex
CREATE INDEX "Payment_tenantId_status_effectiveAt_idx" ON "Payment"("tenantId", "status", "effectiveAt");

-- CreateIndex
CREATE INDEX "Payment_tenantId_status_postedAt_idx" ON "Payment"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "Payment_tenantId_status_clearedAt_idx" ON "Payment"("tenantId", "status", "clearedAt");

-- CreateIndex
CREATE INDEX "Payment_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "Payment"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_sourceDocumentId_sourceLineKey_idx" ON "Payment"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "Payment_tenantId_providerName_providerTransactionId_idx" ON "Payment"("tenantId", "providerName", "providerTransactionId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_bankTransferReference_idx" ON "Payment"("tenantId", "bankTransferReference");

-- CreateIndex
CREATE INDEX "Payment_tenantId_chequeNumber_idx" ON "Payment"("tenantId", "chequeNumber");

-- CreateIndex
CREATE INDEX "Payment_tenantId_reversesPaymentId_idx" ON "Payment"("tenantId", "reversesPaymentId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_correlationId_idx" ON "Payment"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_lastAllocatedAt_idx" ON "Payment"("tenantId", "lastAllocatedAt");

-- CreateIndex
CREATE INDEX "Payment_tenantId_lastReconciledAt_idx" ON "Payment"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "Payment_tenantId_lastSyncedAt_idx" ON "Payment"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "Payment_approvedById_idx" ON "Payment"("approvedById");

-- CreateIndex
CREATE INDEX "Payment_postedById_idx" ON "Payment"("postedById");

-- CreateIndex
CREATE INDEX "Payment_reversedById_idx" ON "Payment"("reversedById");

-- CreateIndex
CREATE INDEX "Payment_createdById_idx" ON "Payment"("createdById");

-- CreateIndex
CREATE INDEX "Payment_updatedById_idx" ON "Payment"("updatedById");

-- CreateIndex
CREATE INDEX "Payment_originDeviceId_idx" ON "Payment"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_id_key" ON "Payment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_legalEntityId_branchId_id_key" ON "Payment"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_legalEntityId_branchId_id_currencyCode_key" ON "Payment"("tenantId", "legalEntityId", "branchId", "id", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_legalEntityId_branchId_paymentCode_key" ON "Payment"("tenantId", "legalEntityId", "branchId", "paymentCode");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_legalEntityId_branchId_documentNumber_key" ON "Payment"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_branchId_idempotencyKey_key" ON "Payment"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_branchId_sourceEventId_key" ON "Payment"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_eventId_key" ON "PaymentAllocation"("eventId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_legalEntityId_branchId_paymentId_idx" ON "PaymentAllocation"("tenantId", "legalEntityId", "branchId", "paymentId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_paymentId_status_idx" ON "PaymentAllocation"("tenantId", "paymentId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_partyAccountId_status_idx" ON "PaymentAllocation"("tenantId", "partyAccountId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_currencyCode_status_idx" ON "PaymentAllocation"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_kind_status_idx" ON "PaymentAllocation"("tenantId", "kind", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_targetType_status_idx" ON "PaymentAllocation"("tenantId", "targetType", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_salesInvoiceId_status_idx" ON "PaymentAllocation"("tenantId", "salesInvoiceId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_purchaseInvoiceId_status_idx" ON "PaymentAllocation"("tenantId", "purchaseInvoiceId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_salesReturnId_status_idx" ON "PaymentAllocation"("tenantId", "salesReturnId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_purchaseReturnId_status_idx" ON "PaymentAllocation"("tenantId", "purchaseReturnId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "PaymentAllocation"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_sourceDocumentId_sourceLineKey_idx" ON "PaymentAllocation"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_status_allocatedAt_idx" ON "PaymentAllocation"("tenantId", "status", "allocatedAt");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_status_postedAt_idx" ON "PaymentAllocation"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "PaymentAllocation_tenantId_correlationId_idx" ON "PaymentAllocation"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_allocatedById_idx" ON "PaymentAllocation"("allocatedById");

-- CreateIndex
CREATE INDEX "PaymentAllocation_postedById_idx" ON "PaymentAllocation"("postedById");

-- CreateIndex
CREATE INDEX "PaymentAllocation_createdById_idx" ON "PaymentAllocation"("createdById");

-- CreateIndex
CREATE INDEX "PaymentAllocation_updatedById_idx" ON "PaymentAllocation"("updatedById");

-- CreateIndex
CREATE INDEX "PaymentAllocation_originDeviceId_idx" ON "PaymentAllocation"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_id_key" ON "PaymentAllocation"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_paymentId_id_key" ON "PaymentAllocation"("tenantId", "paymentId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_paymentId_allocationKey_key" ON "PaymentAllocation"("tenantId", "paymentId", "allocationKey");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_paymentId_allocationNumber_key" ON "PaymentAllocation"("tenantId", "paymentId", "allocationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_paymentId_reversesAllocationId_key" ON "PaymentAllocation"("tenantId", "paymentId", "reversesAllocationId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_branchId_idempotencyKey_key" ON "PaymentAllocation"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_tenantId_branchId_sourceEventId_key" ON "PaymentAllocation"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_type_status_idx" ON "PaymentMethod"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_status_name_idx" ON "PaymentMethod"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_normalizedName_idx" ON "PaymentMethod"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_isDefault_status_idx" ON "PaymentMethod"("tenantId", "isDefault", "status");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_allowReceipts_status_idx" ON "PaymentMethod"("tenantId", "allowReceipts", "status");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_allowDisbursements_status_idx" ON "PaymentMethod"("tenantId", "allowDisbursements", "status");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_allowRefunds_status_idx" ON "PaymentMethod"("tenantId", "allowRefunds", "status");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_allowOfflineCapture_status_idx" ON "PaymentMethod"("tenantId", "allowOfflineCapture", "status");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_requiresCashDrawer_idx" ON "PaymentMethod"("tenantId", "requiresCashDrawer");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_requiresBankAccount_idx" ON "PaymentMethod"("tenantId", "requiresBankAccount");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_providerCode_idx" ON "PaymentMethod"("tenantId", "providerCode");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_integrationKey_idx" ON "PaymentMethod"("tenantId", "integrationKey");

-- CreateIndex
CREATE INDEX "PaymentMethod_tenantId_sortOrder_idx" ON "PaymentMethod"("tenantId", "sortOrder");

-- CreateIndex
CREATE INDEX "PaymentMethod_createdById_idx" ON "PaymentMethod"("createdById");

-- CreateIndex
CREATE INDEX "PaymentMethod_updatedById_idx" ON "PaymentMethod"("updatedById");

-- CreateIndex
CREATE INDEX "PaymentMethod_originDeviceId_idx" ON "PaymentMethod"("originDeviceId");

-- CreateIndex
CREATE INDEX "PaymentMethod_archivedAt_idx" ON "PaymentMethod"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethod_tenantId_id_key" ON "PaymentMethod"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethod_tenantId_code_key" ON "PaymentMethod"("tenantId", "code");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_legalEntityId_status_idx" ON "BankAccount"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_legalEntityId_branchId_status_idx" ON "BankAccount"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_legalEntityId_currencyCode_status_idx" ON "BankAccount"("tenantId", "legalEntityId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_legalEntityId_type_status_idx" ON "BankAccount"("tenantId", "legalEntityId", "type", "status");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_legalEntityId_isDefault_status_idx" ON "BankAccount"("tenantId", "legalEntityId", "isDefault", "status");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_bankName_status_idx" ON "BankAccount"("tenantId", "bankName", "status");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_bankCode_idx" ON "BankAccount"("tenantId", "bankCode");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_swiftBic_idx" ON "BankAccount"("tenantId", "swiftBic");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_ledgerAccountId_idx" ON "BankAccount"("tenantId", "ledgerAccountId");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_integrationKey_idx" ON "BankAccount"("tenantId", "integrationKey");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_externalReference_idx" ON "BankAccount"("tenantId", "externalReference");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_lastStatementAt_idx" ON "BankAccount"("tenantId", "lastStatementAt");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_lastReconciledAt_idx" ON "BankAccount"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "BankAccount_tenantId_lastTransactionAt_idx" ON "BankAccount"("tenantId", "lastTransactionAt");

-- CreateIndex
CREATE INDEX "BankAccount_createdById_idx" ON "BankAccount"("createdById");

-- CreateIndex
CREATE INDEX "BankAccount_updatedById_idx" ON "BankAccount"("updatedById");

-- CreateIndex
CREATE INDEX "BankAccount_originDeviceId_idx" ON "BankAccount"("originDeviceId");

-- CreateIndex
CREATE INDEX "BankAccount_archivedAt_idx" ON "BankAccount"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_id_key" ON "BankAccount"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_legalEntityId_id_key" ON "BankAccount"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_legalEntityId_id_currencyCode_key" ON "BankAccount"("tenantId", "legalEntityId", "id", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_legalEntityId_code_key" ON "BankAccount"("tenantId", "legalEntityId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_legalEntityId_accountNumberFingerprint_key" ON "BankAccount"("tenantId", "legalEntityId", "accountNumberFingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_legalEntityId_ibanFingerprint_key" ON "BankAccount"("tenantId", "legalEntityId", "ibanFingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "BankAccount_tenantId_legalEntityId_mobileWalletIdentifierFingerprint_key" ON "BankAccount"("tenantId", "legalEntityId", "mobileWalletIdentifierFingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_eventId_key" ON "Refund"("eventId");

-- CreateIndex
CREATE INDEX "Refund_tenantId_legalEntityId_branchId_status_idx" ON "Refund"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_partyId_status_idx" ON "Refund"("tenantId", "partyId", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_partyAccountId_status_idx" ON "Refund"("tenantId", "partyAccountId", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_originalPaymentId_idx" ON "Refund"("tenantId", "originalPaymentId");

-- CreateIndex
CREATE INDEX "Refund_tenantId_salesReturnId_status_idx" ON "Refund"("tenantId", "salesReturnId", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_purchaseReturnId_status_idx" ON "Refund"("tenantId", "purchaseReturnId", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_currencyCode_direction_status_idx" ON "Refund"("tenantId", "currencyCode", "direction", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_source_status_idx" ON "Refund"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_reason_status_idx" ON "Refund"("tenantId", "reason", "status");

-- CreateIndex
CREATE INDEX "Refund_tenantId_status_refundDate_idx" ON "Refund"("tenantId", "status", "refundDate");

-- CreateIndex
CREATE INDEX "Refund_tenantId_status_effectiveAt_idx" ON "Refund"("tenantId", "status", "effectiveAt");

-- CreateIndex
CREATE INDEX "Refund_tenantId_status_postedAt_idx" ON "Refund"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "Refund_tenantId_providerRefundReference_idx" ON "Refund"("tenantId", "providerRefundReference");

-- CreateIndex
CREATE INDEX "Refund_tenantId_correlationId_idx" ON "Refund"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "Refund_tenantId_lastReconciledAt_idx" ON "Refund"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "Refund_tenantId_lastSyncedAt_idx" ON "Refund"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "Refund_requestedById_idx" ON "Refund"("requestedById");

-- CreateIndex
CREATE INDEX "Refund_approvedById_idx" ON "Refund"("approvedById");

-- CreateIndex
CREATE INDEX "Refund_processedById_idx" ON "Refund"("processedById");

-- CreateIndex
CREATE INDEX "Refund_postedById_idx" ON "Refund"("postedById");

-- CreateIndex
CREATE INDEX "Refund_createdById_idx" ON "Refund"("createdById");

-- CreateIndex
CREATE INDEX "Refund_updatedById_idx" ON "Refund"("updatedById");

-- CreateIndex
CREATE INDEX "Refund_originDeviceId_idx" ON "Refund"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_id_key" ON "Refund"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_legalEntityId_branchId_id_key" ON "Refund"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_legalEntityId_branchId_refundCode_key" ON "Refund"("tenantId", "legalEntityId", "branchId", "refundCode");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_legalEntityId_branchId_documentNumber_key" ON "Refund"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_branchId_idempotencyKey_key" ON "Refund"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_branchId_sourceEventId_key" ON "Refund"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_tenantId_executionPaymentId_key" ON "Refund"("tenantId", "executionPaymentId");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_legalEntityId_branchId_status_idx" ON "PosTerminal"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_branchId_type_status_idx" ON "PosTerminal"("tenantId", "branchId", "type", "status");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_branchId_isDefault_idx" ON "PosTerminal"("tenantId", "branchId", "isDefault");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_branchId_sortOrder_idx" ON "PosTerminal"("tenantId", "branchId", "sortOrder");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_defaultWarehouseId_idx" ON "PosTerminal"("tenantId", "defaultWarehouseId");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_defaultCurrencyCode_idx" ON "PosTerminal"("tenantId", "defaultCurrencyCode");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_defaultPriceListId_idx" ON "PosTerminal"("tenantId", "defaultPriceListId");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_deviceId_idx" ON "PosTerminal"("tenantId", "deviceId");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_deviceFingerprint_idx" ON "PosTerminal"("tenantId", "deviceFingerprint");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_isOfflineEnabled_status_idx" ON "PosTerminal"("tenantId", "isOfflineEnabled", "status");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_status_lastOnlineAt_idx" ON "PosTerminal"("tenantId", "status", "lastOnlineAt");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_lastSessionOpenedAt_idx" ON "PosTerminal"("tenantId", "lastSessionOpenedAt");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_lastSessionClosedAt_idx" ON "PosTerminal"("tenantId", "lastSessionClosedAt");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_lastSyncedAt_idx" ON "PosTerminal"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "PosTerminal_tenantId_sourceKey_externalReference_idx" ON "PosTerminal"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "PosTerminal_createdById_idx" ON "PosTerminal"("createdById");

-- CreateIndex
CREATE INDEX "PosTerminal_updatedById_idx" ON "PosTerminal"("updatedById");

-- CreateIndex
CREATE INDEX "PosTerminal_activatedById_idx" ON "PosTerminal"("activatedById");

-- CreateIndex
CREATE INDEX "PosTerminal_originDeviceId_idx" ON "PosTerminal"("originDeviceId");

-- CreateIndex
CREATE INDEX "PosTerminal_archivedAt_idx" ON "PosTerminal"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PosTerminal_tenantId_id_key" ON "PosTerminal"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PosTerminal_tenantId_legalEntityId_branchId_id_key" ON "PosTerminal"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PosTerminal_tenantId_legalEntityId_branchId_code_key" ON "PosTerminal"("tenantId", "legalEntityId", "branchId", "code");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_legalEntityId_branchId_status_idx" ON "PosSession"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_posTerminalId_status_idx" ON "PosSession"("tenantId", "posTerminalId", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_posTerminalId_businessDate_idx" ON "PosSession"("tenantId", "posTerminalId", "businessDate");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_branchId_businessDate_status_idx" ON "PosSession"("tenantId", "branchId", "businessDate", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_cashierUserId_status_idx" ON "PosSession"("tenantId", "cashierUserId", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_cashierMembershipId_status_idx" ON "PosSession"("tenantId", "cashierMembershipId", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_cashierEmployeeId_status_idx" ON "PosSession"("tenantId", "cashierEmployeeId", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_status_openedAt_idx" ON "PosSession"("tenantId", "status", "openedAt");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_status_closedAt_idx" ON "PosSession"("tenantId", "status", "closedAt");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_requiresReconciliation_status_idx" ON "PosSession"("tenantId", "requiresReconciliation", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_isOfflineSession_status_idx" ON "PosSession"("tenantId", "isOfflineSession", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_isRecoverySession_status_idx" ON "PosSession"("tenantId", "isRecoverySession", "status");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_correlationId_idx" ON "PosSession"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_lastCashMovementAt_idx" ON "PosSession"("tenantId", "lastCashMovementAt");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_lastReconciledAt_idx" ON "PosSession"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "PosSession_tenantId_lastSyncedAt_idx" ON "PosSession"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "PosSession_openedById_idx" ON "PosSession"("openedById");

-- CreateIndex
CREATE INDEX "PosSession_closedById_idx" ON "PosSession"("closedById");

-- CreateIndex
CREATE INDEX "PosSession_forceClosedById_idx" ON "PosSession"("forceClosedById");

-- CreateIndex
CREATE INDEX "PosSession_createdById_idx" ON "PosSession"("createdById");

-- CreateIndex
CREATE INDEX "PosSession_updatedById_idx" ON "PosSession"("updatedById");

-- CreateIndex
CREATE INDEX "PosSession_originDeviceId_idx" ON "PosSession"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PosSession_tenantId_id_key" ON "PosSession"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PosSession_tenantId_legalEntityId_branchId_posTerminalId_id_key" ON "PosSession"("tenantId", "legalEntityId", "branchId", "posTerminalId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PosSession_tenantId_posTerminalId_sessionKey_key" ON "PosSession"("tenantId", "posTerminalId", "sessionKey");

-- CreateIndex
CREATE UNIQUE INDEX "PosSession_tenantId_branchId_idempotencyKey_key" ON "PosSession"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PosSession_tenantId_branchId_sourceEventId_key" ON "PosSession"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_eventId_key" ON "CashDrawerMovement"("eventId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_legalEntityId_branchId_posTerminalId_posSessionId_idx" ON "CashDrawerMovement"("tenantId", "legalEntityId", "branchId", "posTerminalId", "posSessionId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_posSessionId_status_idx" ON "CashDrawerMovement"("tenantId", "posSessionId", "status");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_posSessionId_currencyCode_status_idx" ON "CashDrawerMovement"("tenantId", "posSessionId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_currencyCode_type_status_idx" ON "CashDrawerMovement"("tenantId", "currencyCode", "type", "status");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_type_direction_idx" ON "CashDrawerMovement"("tenantId", "type", "direction");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_source_status_idx" ON "CashDrawerMovement"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "CashDrawerMovement"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_sourceDocumentId_sourceLineKey_idx" ON "CashDrawerMovement"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_paymentId_idx" ON "CashDrawerMovement"("tenantId", "paymentId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_refundId_idx" ON "CashDrawerMovement"("tenantId", "refundId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_salesInvoiceId_idx" ON "CashDrawerMovement"("tenantId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_salesReturnId_idx" ON "CashDrawerMovement"("tenantId", "salesReturnId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_sourceEventId_idx" ON "CashDrawerMovement"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_correlationId_idx" ON "CashDrawerMovement"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_status_occurredAt_idx" ON "CashDrawerMovement"("tenantId", "status", "occurredAt");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_status_postedAt_idx" ON "CashDrawerMovement"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_actorUserId_occurredAt_idx" ON "CashDrawerMovement"("tenantId", "actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_tenantId_originDeviceId_occurredAt_idx" ON "CashDrawerMovement"("tenantId", "originDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_approvedById_idx" ON "CashDrawerMovement"("approvedById");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_reversedAt_idx" ON "CashDrawerMovement"("reversedAt");

-- CreateIndex
CREATE INDEX "CashDrawerMovement_cancelledAt_idx" ON "CashDrawerMovement"("cancelledAt");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_tenantId_id_key" ON "CashDrawerMovement"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_tenantId_posSessionId_id_key" ON "CashDrawerMovement"("tenantId", "posSessionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_tenantId_posSessionId_movementKey_key" ON "CashDrawerMovement"("tenantId", "posSessionId", "movementKey");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_tenantId_posSessionId_movementSequence_key" ON "CashDrawerMovement"("tenantId", "posSessionId", "movementSequence");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_tenantId_posSessionId_reversesMovementId_key" ON "CashDrawerMovement"("tenantId", "posSessionId", "reversesMovementId");

-- CreateIndex
CREATE UNIQUE INDEX "CashDrawerMovement_tenantId_branchId_idempotencyKey_key" ON "CashDrawerMovement"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_legalEntityId_branchId_posTerminalId_posSessionId_idx" ON "PosSessionClose"("tenantId", "legalEntityId", "branchId", "posTerminalId", "posSessionId");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_posSessionId_status_idx" ON "PosSessionClose"("tenantId", "posSessionId", "status");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_posSessionId_closeBatchKey_idx" ON "PosSessionClose"("tenantId", "posSessionId", "closeBatchKey");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_currencyCode_status_idx" ON "PosSessionClose"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_branchId_status_idx" ON "PosSessionClose"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_varianceStatus_status_idx" ON "PosSessionClose"("tenantId", "varianceStatus", "status");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_requiresApproval_status_idx" ON "PosSessionClose"("tenantId", "requiresApproval", "status");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_varianceRequiresApproval_varianceStatus_idx" ON "PosSessionClose"("tenantId", "varianceRequiresApproval", "varianceStatus");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_sourceEventWatermark_idx" ON "PosSessionClose"("tenantId", "sourceEventWatermark");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_correlationId_idx" ON "PosSessionClose"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_status_countedAt_idx" ON "PosSessionClose"("tenantId", "status", "countedAt");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_status_approvedAt_idx" ON "PosSessionClose"("tenantId", "status", "approvedAt");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_status_finalizedAt_idx" ON "PosSessionClose"("tenantId", "status", "finalizedAt");

-- CreateIndex
CREATE INDEX "PosSessionClose_tenantId_lastReconciledAt_idx" ON "PosSessionClose"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "PosSessionClose_countedById_idx" ON "PosSessionClose"("countedById");

-- CreateIndex
CREATE INDEX "PosSessionClose_reviewedById_idx" ON "PosSessionClose"("reviewedById");

-- CreateIndex
CREATE INDEX "PosSessionClose_approvedById_idx" ON "PosSessionClose"("approvedById");

-- CreateIndex
CREATE INDEX "PosSessionClose_rejectedById_idx" ON "PosSessionClose"("rejectedById");

-- CreateIndex
CREATE INDEX "PosSessionClose_finalizedById_idx" ON "PosSessionClose"("finalizedById");

-- CreateIndex
CREATE INDEX "PosSessionClose_createdById_idx" ON "PosSessionClose"("createdById");

-- CreateIndex
CREATE INDEX "PosSessionClose_updatedById_idx" ON "PosSessionClose"("updatedById");

-- CreateIndex
CREATE INDEX "PosSessionClose_originDeviceId_idx" ON "PosSessionClose"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PosSessionClose_tenantId_id_key" ON "PosSessionClose"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PosSessionClose_tenantId_posSessionId_currencyCode_key" ON "PosSessionClose"("tenantId", "posSessionId", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "PosSessionClose_tenantId_branchId_idempotencyKey_key" ON "PosSessionClose"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PosSessionClose_tenantId_branchId_sourceEventId_key" ON "PosSessionClose"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");

-- CreateIndex
CREATE INDEX "UserPreference_language_theme_idx" ON "UserPreference"("language", "theme");

-- CreateIndex
CREATE INDEX "UserPreference_locale_idx" ON "UserPreference"("locale");

-- CreateIndex
CREATE INDEX "UserPreference_updatedAt_idx" ON "UserPreference"("updatedAt");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_userId_status_idx" ON "UserDashboardLayout"("userId", "status");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_userId_workspaceKey_dashboardKey_idx" ON "UserDashboardLayout"("userId", "workspaceKey", "dashboardKey");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_userId_deviceClass_status_idx" ON "UserDashboardLayout"("userId", "deviceClass", "status");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_userId_isDefault_idx" ON "UserDashboardLayout"("userId", "isDefault");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_userId_isPinned_sortOrder_idx" ON "UserDashboardLayout"("userId", "isPinned", "sortOrder");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_userId_lastOpenedAt_idx" ON "UserDashboardLayout"("userId", "lastOpenedAt");

-- CreateIndex
CREATE INDEX "UserDashboardLayout_status_archivedAt_idx" ON "UserDashboardLayout"("status", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserDashboardLayout_userId_workspaceKey_dashboardKey_layoutKey_deviceClass_key" ON "UserDashboardLayout"("userId", "workspaceKey", "dashboardKey", "layoutKey", "deviceClass");

-- CreateIndex
CREATE INDEX "UserSavedView_tenantId_userId_status_idx" ON "UserSavedView"("tenantId", "userId", "status");

-- CreateIndex
CREATE INDEX "UserSavedView_tenantId_moduleKey_resourceKey_idx" ON "UserSavedView"("tenantId", "moduleKey", "resourceKey");

-- CreateIndex
CREATE INDEX "UserSavedView_tenantId_visibility_status_idx" ON "UserSavedView"("tenantId", "visibility", "status");

-- CreateIndex
CREATE INDEX "UserSavedView_userId_isDefault_idx" ON "UserSavedView"("userId", "isDefault");

-- CreateIndex
CREATE INDEX "UserSavedView_userId_isPinned_sortOrder_idx" ON "UserSavedView"("userId", "isPinned", "sortOrder");

-- CreateIndex
CREATE INDEX "UserSavedView_userId_lastUsedAt_idx" ON "UserSavedView"("userId", "lastUsedAt");

-- CreateIndex
CREATE INDEX "UserSavedView_status_archivedAt_idx" ON "UserSavedView"("status", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserSavedView_tenantId_id_key" ON "UserSavedView"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "UserSavedView_tenantId_userId_moduleKey_resourceKey_viewKey_key" ON "UserSavedView"("tenantId", "userId", "moduleKey", "resourceKey", "viewKey");

-- CreateIndex
CREATE UNIQUE INDEX "ProfilePrivacySetting_userId_key" ON "ProfilePrivacySetting"("userId");

-- CreateIndex
CREATE INDEX "ProfilePrivacySetting_status_updatedAt_idx" ON "ProfilePrivacySetting"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "ProfilePrivacySetting_defaultVisibility_idx" ON "ProfilePrivacySetting"("defaultVisibility");

-- CreateIndex
CREATE INDEX "ProfilePrivacySetting_allowDirectoryListing_allowProfileSearch_idx" ON "ProfilePrivacySetting"("allowDirectoryListing", "allowProfileSearch");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_status_type_idx" ON "PriceList"("tenantId", "status", "type");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_legalEntityId_status_idx" ON "PriceList"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_currencyCode_status_idx" ON "PriceList"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_customerGroupKey_idx" ON "PriceList"("tenantId", "customerGroupKey");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_isDefault_status_idx" ON "PriceList"("tenantId", "isDefault", "status");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_priority_idx" ON "PriceList"("tenantId", "priority");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_status_effectiveFrom_idx" ON "PriceList"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "PriceList_tenantId_status_effectiveUntil_idx" ON "PriceList"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "PriceList_createdById_idx" ON "PriceList"("createdById");

-- CreateIndex
CREATE INDEX "PriceList_updatedById_idx" ON "PriceList"("updatedById");

-- CreateIndex
CREATE INDEX "PriceList_originDeviceId_idx" ON "PriceList"("originDeviceId");

-- CreateIndex
CREATE INDEX "PriceList_archivedAt_idx" ON "PriceList"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PriceList_tenantId_id_key" ON "PriceList"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PriceList_tenantId_id_currencyCode_key" ON "PriceList"("tenantId", "id", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "PriceList_tenantId_code_key" ON "PriceList"("tenantId", "code");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_priceListId_status_idx" ON "PriceListItem"("tenantId", "priceListId", "status");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_productId_status_idx" ON "PriceListItem"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_productId_productVariantId_status_idx" ON "PriceListItem"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_priceListId_targetKey_idx" ON "PriceListItem"("tenantId", "priceListId", "targetKey");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_currencyCode_status_idx" ON "PriceListItem"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_productId_unitId_idx" ON "PriceListItem"("tenantId", "productId", "unitId");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_status_effectiveFrom_idx" ON "PriceListItem"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_status_effectiveUntil_idx" ON "PriceListItem"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "PriceListItem_tenantId_priceListId_priority_idx" ON "PriceListItem"("tenantId", "priceListId", "priority");

-- CreateIndex
CREATE INDEX "PriceListItem_createdById_idx" ON "PriceListItem"("createdById");

-- CreateIndex
CREATE INDEX "PriceListItem_updatedById_idx" ON "PriceListItem"("updatedById");

-- CreateIndex
CREATE INDEX "PriceListItem_originDeviceId_idx" ON "PriceListItem"("originDeviceId");

-- CreateIndex
CREATE INDEX "PriceListItem_archivedAt_idx" ON "PriceListItem"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PriceListItem_tenantId_id_key" ON "PriceListItem"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PriceListItem_tenantId_id_currencyCode_key" ON "PriceListItem"("tenantId", "id", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "PriceListItem_tenantId_priceListId_productId_targetKey_unitOwnerKey_unitId_minimumQuantityScaled_effectiveFrom_key" ON "PriceListItem"("tenantId", "priceListId", "productId", "targetKey", "unitOwnerKey", "unitId", "minimumQuantityScaled", "effectiveFrom");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_legalEntityId_branchId_status_idx" ON "BranchPrice"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_legalEntityId_branchId_productId_idx" ON "BranchPrice"("tenantId", "legalEntityId", "branchId", "productId");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_productId_productVariantId_status_idx" ON "BranchPrice"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_branchId_currencyCode_status_idx" ON "BranchPrice"("tenantId", "branchId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_branchId_targetKey_idx" ON "BranchPrice"("tenantId", "branchId", "targetKey");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_branchId_isManualOverride_idx" ON "BranchPrice"("tenantId", "branchId", "isManualOverride");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_branchId_isPromotional_idx" ON "BranchPrice"("tenantId", "branchId", "isPromotional");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_sourcePriceListItemId_idx" ON "BranchPrice"("tenantId", "sourcePriceListItemId");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_status_effectiveFrom_idx" ON "BranchPrice"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_status_effectiveUntil_idx" ON "BranchPrice"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "BranchPrice_tenantId_branchId_lastSyncedAt_idx" ON "BranchPrice"("tenantId", "branchId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "BranchPrice_createdById_idx" ON "BranchPrice"("createdById");

-- CreateIndex
CREATE INDEX "BranchPrice_updatedById_idx" ON "BranchPrice"("updatedById");

-- CreateIndex
CREATE INDEX "BranchPrice_originDeviceId_idx" ON "BranchPrice"("originDeviceId");

-- CreateIndex
CREATE INDEX "BranchPrice_archivedAt_idx" ON "BranchPrice"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BranchPrice_tenantId_id_key" ON "BranchPrice"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BranchPrice_tenantId_id_currencyCode_key" ON "BranchPrice"("tenantId", "id", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "BranchPrice_tenantId_legalEntityId_branchId_id_currencyCode_key" ON "BranchPrice"("tenantId", "legalEntityId", "branchId", "id", "currencyCode");

-- CreateIndex
CREATE UNIQUE INDEX "BranchPrice_tenantId_legalEntityId_branchId_productId_targetKey_unitOwnerKey_unitId_currencyCode_minimumQuantityScaled_effectiveFrom_key" ON "BranchPrice"("tenantId", "legalEntityId", "branchId", "productId", "targetKey", "unitOwnerKey", "unitId", "currencyCode", "minimumQuantityScaled", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "PriceChange_eventId_key" ON "PriceChange"("eventId");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_legalEntityId_branchId_occurredAt_idx" ON "PriceChange"("tenantId", "legalEntityId", "branchId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_productId_occurredAt_idx" ON "PriceChange"("tenantId", "productId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_productVariantId_occurredAt_idx" ON "PriceChange"("tenantId", "productVariantId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_priceListItemId_occurredAt_idx" ON "PriceChange"("tenantId", "priceListItemId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_branchPriceId_occurredAt_idx" ON "PriceChange"("tenantId", "branchPriceId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_source_changeType_idx" ON "PriceChange"("tenantId", "source", "changeType");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_currencyCode_occurredAt_idx" ON "PriceChange"("tenantId", "currencyCode", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_actorUserId_occurredAt_idx" ON "PriceChange"("tenantId", "actorUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_originDeviceId_occurredAt_idx" ON "PriceChange"("tenantId", "originDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "PriceChange_tenantId_sourceEventId_idx" ON "PriceChange"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PriceChange_effectiveAt_idx" ON "PriceChange"("effectiveAt");

-- CreateIndex
CREATE INDEX "PriceChange_occurredAt_idx" ON "PriceChange"("occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "PriceChange_tenantId_id_key" ON "PriceChange"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PriceChange_tenantId_idempotencyKey_key" ON "PriceChange"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_scope_status_idx" ON "DiscountRule"("tenantId", "scope", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_legalEntityId_status_idx" ON "DiscountRule"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_legalEntityId_branchId_status_idx" ON "DiscountRule"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_productId_status_idx" ON "DiscountRule"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_productId_productVariantId_status_idx" ON "DiscountRule"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_currencyCode_status_idx" ON "DiscountRule"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_target_status_idx" ON "DiscountRule"("tenantId", "target", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_discountType_status_idx" ON "DiscountRule"("tenantId", "discountType", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_priority_idx" ON "DiscountRule"("tenantId", "priority");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_status_effectiveFrom_idx" ON "DiscountRule"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_status_effectiveUntil_idx" ON "DiscountRule"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_customerGroupKey_idx" ON "DiscountRule"("tenantId", "customerGroupKey");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_couponCode_idx" ON "DiscountRule"("tenantId", "couponCode");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_isAutomatic_status_idx" ON "DiscountRule"("tenantId", "isAutomatic", "status");

-- CreateIndex
CREATE INDEX "DiscountRule_tenantId_requiresApproval_idx" ON "DiscountRule"("tenantId", "requiresApproval");

-- CreateIndex
CREATE INDEX "DiscountRule_createdById_idx" ON "DiscountRule"("createdById");

-- CreateIndex
CREATE INDEX "DiscountRule_updatedById_idx" ON "DiscountRule"("updatedById");

-- CreateIndex
CREATE INDEX "DiscountRule_originDeviceId_idx" ON "DiscountRule"("originDeviceId");

-- CreateIndex
CREATE INDEX "DiscountRule_archivedAt_idx" ON "DiscountRule"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiscountRule_tenantId_id_key" ON "DiscountRule"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DiscountRule_tenantId_code_key" ON "DiscountRule"("tenantId", "code");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_legalEntityId_branchId_status_idx" ON "PurchaseOrder"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_supplierPartyId_status_idx" ON "PurchaseOrder"("tenantId", "supplierPartyId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_receivingWarehouseId_status_idx" ON "PurchaseOrder"("tenantId", "receivingWarehouseId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_status_orderDate_idx" ON "PurchaseOrder"("tenantId", "status", "orderDate");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_status_expectedDeliveryAt_idx" ON "PurchaseOrder"("tenantId", "status", "expectedDeliveryAt");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_status_requestedDeliveryAt_idx" ON "PurchaseOrder"("tenantId", "status", "requestedDeliveryAt");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_source_status_idx" ON "PurchaseOrder"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_supplierReference_idx" ON "PurchaseOrder"("tenantId", "supplierReference");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_supplierQuotationNumber_idx" ON "PurchaseOrder"("tenantId", "supplierQuotationNumber");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_sourceKey_externalReference_idx" ON "PurchaseOrder"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_sourceEventId_idx" ON "PurchaseOrder"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_lastReceivedAt_idx" ON "PurchaseOrder"("tenantId", "lastReceivedAt");

-- CreateIndex
CREATE INDEX "PurchaseOrder_tenantId_lastSyncedAt_idx" ON "PurchaseOrder"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "PurchaseOrder_requestedById_idx" ON "PurchaseOrder"("requestedById");

-- CreateIndex
CREATE INDEX "PurchaseOrder_approvedById_idx" ON "PurchaseOrder"("approvedById");

-- CreateIndex
CREATE INDEX "PurchaseOrder_rejectedById_idx" ON "PurchaseOrder"("rejectedById");

-- CreateIndex
CREATE INDEX "PurchaseOrder_cancelledById_idx" ON "PurchaseOrder"("cancelledById");

-- CreateIndex
CREATE INDEX "PurchaseOrder_createdById_idx" ON "PurchaseOrder"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseOrder_updatedById_idx" ON "PurchaseOrder"("updatedById");

-- CreateIndex
CREATE INDEX "PurchaseOrder_originDeviceId_idx" ON "PurchaseOrder"("originDeviceId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_closedAt_idx" ON "PurchaseOrder"("closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_tenantId_id_key" ON "PurchaseOrder"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_tenantId_legalEntityId_branchId_id_key" ON "PurchaseOrder"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_tenantId_legalEntityId_branchId_orderCode_key" ON "PurchaseOrder"("tenantId", "legalEntityId", "branchId", "orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_tenantId_branchId_idempotencyKey_key" ON "PurchaseOrder"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_legalEntityId_branchId_purchaseOrderId_status_idx" ON "PurchaseOrderLine"("tenantId", "legalEntityId", "branchId", "purchaseOrderId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_productId_productVariantId_idx" ON "PurchaseOrderLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_productId_status_idx" ON "PurchaseOrderLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_unitOwnerKey_unitId_idx" ON "PurchaseOrderLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_currencyCode_status_idx" ON "PurchaseOrderLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_purchaseOrderId_expectedDeliveryAt_idx" ON "PurchaseOrderLine"("tenantId", "purchaseOrderId", "expectedDeliveryAt");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_purchaseOrderId_lastReceivedAt_idx" ON "PurchaseOrderLine"("tenantId", "purchaseOrderId", "lastReceivedAt");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_tenantId_sourceEventId_idx" ON "PurchaseOrderLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_originDeviceId_idx" ON "PurchaseOrderLine"("originDeviceId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_createdById_idx" ON "PurchaseOrderLine"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_updatedById_idx" ON "PurchaseOrderLine"("updatedById");

-- CreateIndex
CREATE INDEX "PurchaseOrderLine_cancelledAt_idx" ON "PurchaseOrderLine"("cancelledAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_tenantId_id_key" ON "PurchaseOrderLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_tenantId_legalEntityId_branchId_id_key" ON "PurchaseOrderLine"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_tenantId_legalEntityId_branchId_purchaseOrderId_id_key" ON "PurchaseOrderLine"("tenantId", "legalEntityId", "branchId", "purchaseOrderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_tenantId_purchaseOrderId_lineKey_key" ON "PurchaseOrderLine"("tenantId", "purchaseOrderId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_tenantId_purchaseOrderId_lineNumber_key" ON "PurchaseOrderLine"("tenantId", "purchaseOrderId", "lineNumber");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_legalEntityId_branchId_status_idx" ON "GoodsReceipt"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_warehouseId_status_idx" ON "GoodsReceipt"("tenantId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_purchaseOrderId_status_idx" ON "GoodsReceipt"("tenantId", "purchaseOrderId", "status");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_supplierPartyId_status_idx" ON "GoodsReceipt"("tenantId", "supplierPartyId", "status");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_source_status_idx" ON "GoodsReceipt"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_status_physicallyReceivedAt_idx" ON "GoodsReceipt"("tenantId", "status", "physicallyReceivedAt");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_status_postedAt_idx" ON "GoodsReceipt"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_sourceEventId_idx" ON "GoodsReceipt"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_correlationId_idx" ON "GoodsReceipt"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_supplierDeliveryNoteNumber_idx" ON "GoodsReceipt"("tenantId", "supplierDeliveryNoteNumber");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_supplierInvoiceNumber_idx" ON "GoodsReceipt"("tenantId", "supplierInvoiceNumber");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_lastSyncedAt_idx" ON "GoodsReceipt"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "GoodsReceipt_receivedById_idx" ON "GoodsReceipt"("receivedById");

-- CreateIndex
CREATE INDEX "GoodsReceipt_inspectedById_idx" ON "GoodsReceipt"("inspectedById");

-- CreateIndex
CREATE INDEX "GoodsReceipt_approvedById_idx" ON "GoodsReceipt"("approvedById");

-- CreateIndex
CREATE INDEX "GoodsReceipt_postedById_idx" ON "GoodsReceipt"("postedById");

-- CreateIndex
CREATE INDEX "GoodsReceipt_createdById_idx" ON "GoodsReceipt"("createdById");

-- CreateIndex
CREATE INDEX "GoodsReceipt_updatedById_idx" ON "GoodsReceipt"("updatedById");

-- CreateIndex
CREATE INDEX "GoodsReceipt_originDeviceId_idx" ON "GoodsReceipt"("originDeviceId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_cancelledAt_idx" ON "GoodsReceipt"("cancelledAt");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_id_key" ON "GoodsReceipt"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_legalEntityId_branchId_id_key" ON "GoodsReceipt"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_legalEntityId_branchId_warehouseId_id_key" ON "GoodsReceipt"("tenantId", "legalEntityId", "branchId", "warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_legalEntityId_branchId_receiptCode_key" ON "GoodsReceipt"("tenantId", "legalEntityId", "branchId", "receiptCode");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_tenantId_branchId_idempotencyKey_key" ON "GoodsReceipt"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_legalEntityId_branchId_warehouseId_goodsReceiptId_idx" ON "GoodsReceiptLine"("tenantId", "legalEntityId", "branchId", "warehouseId", "goodsReceiptId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_goodsReceiptId_status_idx" ON "GoodsReceiptLine"("tenantId", "goodsReceiptId", "status");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_purchaseOrderId_purchaseOrderLineId_idx" ON "GoodsReceiptLine"("tenantId", "purchaseOrderId", "purchaseOrderLineId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_productId_productVariantId_idx" ON "GoodsReceiptLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_productId_status_idx" ON "GoodsReceiptLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_unitOwnerKey_unitId_idx" ON "GoodsReceiptLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_currencyCode_status_idx" ON "GoodsReceiptLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_storageLocationId_storageBinId_idx" ON "GoodsReceiptLine"("tenantId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_status_condition_idx" ON "GoodsReceiptLine"("tenantId", "status", "condition");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_requiresQualityInspection_qualityInspectionPassed_idx" ON "GoodsReceiptLine"("tenantId", "requiresQualityInspection", "qualityInspectionPassed");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_lotNumberSnapshot_idx" ON "GoodsReceiptLine"("tenantId", "lotNumberSnapshot");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_serialNumberSnapshot_idx" ON "GoodsReceiptLine"("tenantId", "serialNumberSnapshot");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_expiryDateSnapshot_idx" ON "GoodsReceiptLine"("tenantId", "expiryDateSnapshot");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_tenantId_sourceEventId_idx" ON "GoodsReceiptLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_countedById_idx" ON "GoodsReceiptLine"("countedById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_inspectedById_idx" ON "GoodsReceiptLine"("inspectedById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_approvedById_idx" ON "GoodsReceiptLine"("approvedById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_postedById_idx" ON "GoodsReceiptLine"("postedById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_createdById_idx" ON "GoodsReceiptLine"("createdById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_updatedById_idx" ON "GoodsReceiptLine"("updatedById");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_originDeviceId_idx" ON "GoodsReceiptLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_tenantId_id_key" ON "GoodsReceiptLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_tenantId_legalEntityId_branchId_id_key" ON "GoodsReceiptLine"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_tenantId_legalEntityId_branchId_warehouseId_goodsReceiptId_id_key" ON "GoodsReceiptLine"("tenantId", "legalEntityId", "branchId", "warehouseId", "goodsReceiptId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_tenantId_goodsReceiptId_lineKey_key" ON "GoodsReceiptLine"("tenantId", "goodsReceiptId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_tenantId_goodsReceiptId_lineNumber_key" ON "GoodsReceiptLine"("tenantId", "goodsReceiptId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_tenantId_branchId_idempotencyKey_key" ON "GoodsReceiptLine"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_status_idx" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_supplierPartyId_status_idx" ON "PurchaseInvoice"("tenantId", "supplierPartyId", "status");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_purchaseOrderId_idx" ON "PurchaseInvoice"("tenantId", "purchaseOrderId");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_supplierPartyId_supplierInvoiceNumber_idx" ON "PurchaseInvoice"("tenantId", "supplierPartyId", "supplierInvoiceNumber");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_status_invoiceDate_idx" ON "PurchaseInvoice"("tenantId", "status", "invoiceDate");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_status_accountingDate_idx" ON "PurchaseInvoice"("tenantId", "status", "accountingDate");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_status_dueDate_idx" ON "PurchaseInvoice"("tenantId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_source_status_idx" ON "PurchaseInvoice"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_sourceKey_externalReference_idx" ON "PurchaseInvoice"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_correlationId_idx" ON "PurchaseInvoice"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_status_postedAt_idx" ON "PurchaseInvoice"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_lastPaymentAt_idx" ON "PurchaseInvoice"("tenantId", "lastPaymentAt");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_lastReconciledAt_idx" ON "PurchaseInvoice"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_tenantId_lastSyncedAt_idx" ON "PurchaseInvoice"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_approvedById_idx" ON "PurchaseInvoice"("approvedById");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_postedById_idx" ON "PurchaseInvoice"("postedById");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_voidedById_idx" ON "PurchaseInvoice"("voidedById");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_createdById_idx" ON "PurchaseInvoice"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_updatedById_idx" ON "PurchaseInvoice"("updatedById");

-- CreateIndex
CREATE INDEX "PurchaseInvoice_originDeviceId_idx" ON "PurchaseInvoice"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_id_key" ON "PurchaseInvoice"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_id_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_supplierPartyId_id_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "supplierPartyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_invoiceCode_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "invoiceCode");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_legalEntityId_branchId_documentNumber_key" ON "PurchaseInvoice"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_branchId_idempotencyKey_key" ON "PurchaseInvoice"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoice_tenantId_branchId_sourceEventId_key" ON "PurchaseInvoice"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_legalEntityId_branchId_purchaseInvoiceId_status_idx" ON "PurchaseInvoiceLine"("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId", "status");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_purchaseOrderId_purchaseOrderLineId_idx" ON "PurchaseInvoiceLine"("tenantId", "purchaseOrderId", "purchaseOrderLineId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_goodsReceiptId_goodsReceiptLineId_idx" ON "PurchaseInvoiceLine"("tenantId", "goodsReceiptId", "goodsReceiptLineId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_warehouseId_idx" ON "PurchaseInvoiceLine"("tenantId", "warehouseId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_productId_productVariantId_idx" ON "PurchaseInvoiceLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_productId_status_idx" ON "PurchaseInvoiceLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_unitOwnerKey_unitId_idx" ON "PurchaseInvoiceLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_currencyCode_status_idx" ON "PurchaseInvoiceLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_sourceEventId_idx" ON "PurchaseInvoiceLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_tenantId_sourceLineReference_idx" ON "PurchaseInvoiceLine"("tenantId", "sourceLineReference");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_createdById_idx" ON "PurchaseInvoiceLine"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_updatedById_idx" ON "PurchaseInvoiceLine"("updatedById");

-- CreateIndex
CREATE INDEX "PurchaseInvoiceLine_originDeviceId_idx" ON "PurchaseInvoiceLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoiceLine_tenantId_id_key" ON "PurchaseInvoiceLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoiceLine_tenantId_legalEntityId_branchId_purchaseInvoiceId_id_key" ON "PurchaseInvoiceLine"("tenantId", "legalEntityId", "branchId", "purchaseInvoiceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoiceLine_tenantId_purchaseInvoiceId_lineKey_key" ON "PurchaseInvoiceLine"("tenantId", "purchaseInvoiceId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseInvoiceLine_tenantId_purchaseInvoiceId_lineNumber_key" ON "PurchaseInvoiceLine"("tenantId", "purchaseInvoiceId", "lineNumber");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_legalEntityId_branchId_status_idx" ON "PurchaseReturn"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_supplierPartyId_status_idx" ON "PurchaseReturn"("tenantId", "supplierPartyId", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_originalPurchaseInvoiceId_idx" ON "PurchaseReturn"("tenantId", "originalPurchaseInvoiceId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_status_returnDate_idx" ON "PurchaseReturn"("tenantId", "status", "returnDate");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_status_accountingDate_idx" ON "PurchaseReturn"("tenantId", "status", "accountingDate");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_reason_status_idx" ON "PurchaseReturn"("tenantId", "reason", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_supplierCreditNoteNumber_idx" ON "PurchaseReturn"("tenantId", "supplierCreditNoteNumber");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_correlationId_idx" ON "PurchaseReturn"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_status_postedAt_idx" ON "PurchaseReturn"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_lastSettledAt_idx" ON "PurchaseReturn"("tenantId", "lastSettledAt");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_lastReconciledAt_idx" ON "PurchaseReturn"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "PurchaseReturn_tenantId_lastSyncedAt_idx" ON "PurchaseReturn"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "PurchaseReturn_approvedById_idx" ON "PurchaseReturn"("approvedById");

-- CreateIndex
CREATE INDEX "PurchaseReturn_postedById_idx" ON "PurchaseReturn"("postedById");

-- CreateIndex
CREATE INDEX "PurchaseReturn_voidedById_idx" ON "PurchaseReturn"("voidedById");

-- CreateIndex
CREATE INDEX "PurchaseReturn_createdById_idx" ON "PurchaseReturn"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseReturn_updatedById_idx" ON "PurchaseReturn"("updatedById");

-- CreateIndex
CREATE INDEX "PurchaseReturn_originDeviceId_idx" ON "PurchaseReturn"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_id_key" ON "PurchaseReturn"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_legalEntityId_branchId_id_key" ON "PurchaseReturn"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_legalEntityId_branchId_originalPurchaseInvoiceId_id_key" ON "PurchaseReturn"("tenantId", "legalEntityId", "branchId", "originalPurchaseInvoiceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_legalEntityId_branchId_returnCode_key" ON "PurchaseReturn"("tenantId", "legalEntityId", "branchId", "returnCode");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_legalEntityId_branchId_documentNumber_key" ON "PurchaseReturn"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_branchId_idempotencyKey_key" ON "PurchaseReturn"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_tenantId_branchId_sourceEventId_key" ON "PurchaseReturn"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_legalEntityId_branchId_purchaseReturnId_status_idx" ON "PurchaseReturnLine"("tenantId", "legalEntityId", "branchId", "purchaseReturnId", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_originalPurchaseInvoiceId_originalPurchaseInvoiceLineId_idx" ON "PurchaseReturnLine"("tenantId", "originalPurchaseInvoiceId", "originalPurchaseInvoiceLineId");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_productId_productVariantId_idx" ON "PurchaseReturnLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_warehouseId_idx" ON "PurchaseReturnLine"("tenantId", "warehouseId");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_currencyCode_status_idx" ON "PurchaseReturnLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_reason_status_idx" ON "PurchaseReturnLine"("tenantId", "reason", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_disposition_status_idx" ON "PurchaseReturnLine"("tenantId", "disposition", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_tenantId_sourceEventId_idx" ON "PurchaseReturnLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_createdById_idx" ON "PurchaseReturnLine"("createdById");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_updatedById_idx" ON "PurchaseReturnLine"("updatedById");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_originDeviceId_idx" ON "PurchaseReturnLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturnLine_tenantId_id_key" ON "PurchaseReturnLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturnLine_tenantId_legalEntityId_branchId_purchaseReturnId_id_key" ON "PurchaseReturnLine"("tenantId", "legalEntityId", "branchId", "purchaseReturnId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturnLine_tenantId_purchaseReturnId_lineKey_key" ON "PurchaseReturnLine"("tenantId", "purchaseReturnId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturnLine_tenantId_purchaseReturnId_lineNumber_key" ON "PurchaseReturnLine"("tenantId", "purchaseReturnId", "lineNumber");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_legalEntityId_branchId_status_idx" ON "SavedReport"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_ownerMembershipId_status_idx" ON "SavedReport"("tenantId", "ownerMembershipId", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_visibility_status_idx" ON "SavedReport"("tenantId", "visibility", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_dataSource_status_idx" ON "SavedReport"("tenantId", "dataSource", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_calculationBasis_status_idx" ON "SavedReport"("tenantId", "calculationBasis", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_isSystemReport_status_idx" ON "SavedReport"("tenantId", "isSystemReport", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_isDefault_status_idx" ON "SavedReport"("tenantId", "isDefault", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_status_name_idx" ON "SavedReport"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_normalizedName_idx" ON "SavedReport"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_allowScheduling_status_idx" ON "SavedReport"("tenantId", "allowScheduling", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_allowExport_status_idx" ON "SavedReport"("tenantId", "allowExport", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_containsFinancialData_status_idx" ON "SavedReport"("tenantId", "containsFinancialData", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_containsPersonalData_status_idx" ON "SavedReport"("tenantId", "containsPersonalData", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_containsSensitiveData_status_idx" ON "SavedReport"("tenantId", "containsSensitiveData", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_requiresReconciliation_status_idx" ON "SavedReport"("tenantId", "requiresReconciliation", "status");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_permissionPolicyKey_idx" ON "SavedReport"("tenantId", "permissionPolicyKey");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_defaultCurrencyCode_idx" ON "SavedReport"("tenantId", "defaultCurrencyCode");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_definitionHash_idx" ON "SavedReport"("tenantId", "definitionHash");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_filterDefinitionHash_idx" ON "SavedReport"("tenantId", "filterDefinitionHash");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastSnapshotId_idx" ON "SavedReport"("tenantId", "lastSnapshotId");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastExecutionStatus_idx" ON "SavedReport"("tenantId", "lastExecutionStatus");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastExecutionAt_idx" ON "SavedReport"("tenantId", "lastExecutionAt");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastSuccessfulExecutionAt_idx" ON "SavedReport"("tenantId", "lastSuccessfulExecutionAt");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastSourceSyncAt_idx" ON "SavedReport"("tenantId", "lastSourceSyncAt");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastSourceReconciledAt_idx" ON "SavedReport"("tenantId", "lastSourceReconciledAt");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_sourceKey_externalReference_idx" ON "SavedReport"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_sourceEventId_idx" ON "SavedReport"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SavedReport_tenantId_lastSyncedAt_idx" ON "SavedReport"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "SavedReport_createdById_idx" ON "SavedReport"("createdById");

-- CreateIndex
CREATE INDEX "SavedReport_updatedById_idx" ON "SavedReport"("updatedById");

-- CreateIndex
CREATE INDEX "SavedReport_approvedById_idx" ON "SavedReport"("approvedById");

-- CreateIndex
CREATE INDEX "SavedReport_originDeviceId_idx" ON "SavedReport"("originDeviceId");

-- CreateIndex
CREATE INDEX "SavedReport_archivedAt_idx" ON "SavedReport"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SavedReport_tenantId_id_key" ON "SavedReport"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SavedReport_tenantId_reportKey_key" ON "SavedReport"("tenantId", "reportKey");

-- CreateIndex
CREATE UNIQUE INDEX "SavedReport_tenantId_reportCode_key" ON "SavedReport"("tenantId", "reportCode");

-- CreateIndex
CREATE UNIQUE INDEX "SavedReport_tenantId_ownerMembershipId_idempotencyKey_key" ON "SavedReport"("tenantId", "ownerMembershipId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_savedReportId_status_idx" ON "ReportSnapshot"("tenantId", "savedReportId", "status");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_savedReportId_generatedAt_idx" ON "ReportSnapshot"("tenantId", "savedReportId", "generatedAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_generatedByMembershipId_requestedAt_idx" ON "ReportSnapshot"("tenantId", "generatedByMembershipId", "requestedAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_status_requestedAt_idx" ON "ReportSnapshot"("tenantId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_status_generatedAt_idx" ON "ReportSnapshot"("tenantId", "status", "generatedAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_consistency_status_idx" ON "ReportSnapshot"("tenantId", "consistency", "status");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_dataSource_status_idx" ON "ReportSnapshot"("tenantId", "dataSource", "status");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_calculationBasis_status_idx" ON "ReportSnapshot"("tenantId", "calculationBasis", "status");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_reportDefinitionHash_idx" ON "ReportSnapshot"("tenantId", "reportDefinitionHash");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_queryPlanHash_idx" ON "ReportSnapshot"("tenantId", "queryPlanHash");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_reportPeriodStart_reportPeriodEnd_idx" ON "ReportSnapshot"("tenantId", "reportPeriodStart", "reportPeriodEnd");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_dataAsOfAt_idx" ON "ReportSnapshot"("tenantId", "dataAsOfAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceCutoffAt_idx" ON "ReportSnapshot"("tenantId", "sourceCutoffAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceLedgerWatermark_idx" ON "ReportSnapshot"("tenantId", "sourceLedgerWatermark");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceJournalWatermark_idx" ON "ReportSnapshot"("tenantId", "sourceJournalWatermark");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceStockMovementWatermark_idx" ON "ReportSnapshot"("tenantId", "sourceStockMovementWatermark");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceSyncCheckpointId_idx" ON "ReportSnapshot"("tenantId", "sourceSyncCheckpointId");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceSyncCheckpointHash_idx" ON "ReportSnapshot"("tenantId", "sourceSyncCheckpointHash");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceLastSyncedAt_idx" ON "ReportSnapshot"("tenantId", "sourceLastSyncedAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceHasPendingEvents_idx" ON "ReportSnapshot"("tenantId", "sourceHasPendingEvents");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceHasUnresolvedConflicts_idx" ON "ReportSnapshot"("tenantId", "sourceHasUnresolvedConflicts");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_isFinanciallyReconciled_idx" ON "ReportSnapshot"("tenantId", "isFinanciallyReconciled");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_isStockReconciled_idx" ON "ReportSnapshot"("tenantId", "isStockReconciled");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_hasPartialData_idx" ON "ReportSnapshot"("tenantId", "hasPartialData");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_hasStaleData_idx" ON "ReportSnapshot"("tenantId", "hasStaleData");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_resultContentHash_idx" ON "ReportSnapshot"("tenantId", "resultContentHash");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_snapshotHash_idx" ON "ReportSnapshot"("tenantId", "snapshotHash");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_manifestHash_idx" ON "ReportSnapshot"("tenantId", "manifestHash");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_backgroundJobId_idx" ON "ReportSnapshot"("tenantId", "backgroundJobId");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_sourceEventId_idx" ON "ReportSnapshot"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_correlationId_idx" ON "ReportSnapshot"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_originNodeKey_idx" ON "ReportSnapshot"("tenantId", "originNodeKey");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_originDeviceId_idx" ON "ReportSnapshot"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_failureCode_idx" ON "ReportSnapshot"("tenantId", "failureCode");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_status_expiresAt_idx" ON "ReportSnapshot"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_retentionUntil_idx" ON "ReportSnapshot"("tenantId", "retentionUntil");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_archivedAt_idx" ON "ReportSnapshot"("tenantId", "archivedAt");

-- CreateIndex
CREATE INDEX "ReportSnapshot_tenantId_lastVerifiedAt_idx" ON "ReportSnapshot"("tenantId", "lastVerifiedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSnapshot_tenantId_id_key" ON "ReportSnapshot"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSnapshot_tenantId_savedReportId_id_key" ON "ReportSnapshot"("tenantId", "savedReportId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSnapshot_tenantId_savedReportId_snapshotKey_key" ON "ReportSnapshot"("tenantId", "savedReportId", "snapshotKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSnapshot_tenantId_savedReportId_idempotencyKey_key" ON "ReportSnapshot"("tenantId", "savedReportId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_savedReportId_status_idx" ON "ReportSchedule"("tenantId", "savedReportId", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_ownerMembershipId_status_idx" ON "ReportSchedule"("tenantId", "ownerMembershipId", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_frequency_status_idx" ON "ReportSchedule"("tenantId", "frequency", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_status_nextRunAt_idx" ON "ReportSchedule"("tenantId", "status", "nextRunAt");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_status_scheduleStartAt_idx" ON "ReportSchedule"("tenantId", "status", "scheduleStartAt");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_status_scheduleEndAt_idx" ON "ReportSchedule"("tenantId", "status", "scheduleEndAt");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_destination_status_idx" ON "ReportSchedule"("tenantId", "destination", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_outputFormat_status_idx" ON "ReportSchedule"("tenantId", "outputFormat", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_requireFreshData_status_idx" ON "ReportSchedule"("tenantId", "requireFreshData", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_requireFinancialReconciliation_status_idx" ON "ReportSchedule"("tenantId", "requireFinancialReconciliation", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_requireStockReconciliation_status_idx" ON "ReportSchedule"("tenantId", "requireStockReconciliation", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_allowOfflineGeneration_status_idx" ON "ReportSchedule"("tenantId", "allowOfflineGeneration", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_requireEncryptedExport_status_idx" ON "ReportSchedule"("tenantId", "requireEncryptedExport", "status");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastRunAt_idx" ON "ReportSchedule"("tenantId", "lastRunAt");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastSuccessfulRunAt_idx" ON "ReportSchedule"("tenantId", "lastSuccessfulRunAt");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastSnapshotId_idx" ON "ReportSchedule"("tenantId", "lastSnapshotId");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastExportId_idx" ON "ReportSchedule"("tenantId", "lastExportId");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastRunKey_idx" ON "ReportSchedule"("tenantId", "lastRunKey");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_consecutiveFailureCount_idx" ON "ReportSchedule"("tenantId", "consecutiveFailureCount");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastErrorCode_idx" ON "ReportSchedule"("tenantId", "lastErrorCode");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_sourceEventId_idx" ON "ReportSchedule"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_correlationId_idx" ON "ReportSchedule"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_originDeviceId_idx" ON "ReportSchedule"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_lastSyncedAt_idx" ON "ReportSchedule"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "ReportSchedule_createdById_idx" ON "ReportSchedule"("createdById");

-- CreateIndex
CREATE INDEX "ReportSchedule_updatedById_idx" ON "ReportSchedule"("updatedById");

-- CreateIndex
CREATE INDEX "ReportSchedule_pausedById_idx" ON "ReportSchedule"("pausedById");

-- CreateIndex
CREATE INDEX "ReportSchedule_resumedById_idx" ON "ReportSchedule"("resumedById");

-- CreateIndex
CREATE INDEX "ReportSchedule_archivedAt_idx" ON "ReportSchedule"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSchedule_tenantId_id_key" ON "ReportSchedule"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSchedule_tenantId_savedReportId_id_key" ON "ReportSchedule"("tenantId", "savedReportId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSchedule_tenantId_savedReportId_scheduleKey_key" ON "ReportSchedule"("tenantId", "savedReportId", "scheduleKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSchedule_tenantId_scheduleCode_key" ON "ReportSchedule"("tenantId", "scheduleCode");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSchedule_tenantId_ownerMembershipId_idempotencyKey_key" ON "ReportSchedule"("tenantId", "ownerMembershipId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_savedReportId_status_idx" ON "ReportExport"("tenantId", "savedReportId", "status");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_reportSnapshotId_status_idx" ON "ReportExport"("tenantId", "reportSnapshotId", "status");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_reportScheduleId_status_idx" ON "ReportExport"("tenantId", "reportScheduleId", "status");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_requestedByMembershipId_requestedAt_idx" ON "ReportExport"("tenantId", "requestedByMembershipId", "requestedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_requestedByUserId_requestedAt_idx" ON "ReportExport"("tenantId", "requestedByUserId", "requestedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_parentExportId_idx" ON "ReportExport"("tenantId", "parentExportId");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_format_status_idx" ON "ReportExport"("tenantId", "format", "status");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_destination_status_idx" ON "ReportExport"("tenantId", "destination", "status");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_classification_status_idx" ON "ReportExport"("tenantId", "classification", "status");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_status_requestedAt_idx" ON "ReportExport"("tenantId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_status_readyAt_idx" ON "ReportExport"("tenantId", "status", "readyAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_status_expiresAt_idx" ON "ReportExport"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_sourceReportDefinitionHash_idx" ON "ReportExport"("tenantId", "sourceReportDefinitionHash");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_sourceSnapshotHash_idx" ON "ReportExport"("tenantId", "sourceSnapshotHash");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_sourceDataAsOfAt_idx" ON "ReportExport"("tenantId", "sourceDataAsOfAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_sourceLastSyncedAt_idx" ON "ReportExport"("tenantId", "sourceLastSyncedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_sourceConsistency_idx" ON "ReportExport"("tenantId", "sourceConsistency");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_isPartialData_idx" ON "ReportExport"("tenantId", "isPartialData");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_isStaleData_idx" ON "ReportExport"("tenantId", "isStaleData");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_storageProviderKey_idx" ON "ReportExport"("tenantId", "storageProviderKey");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_storageObjectReference_idx" ON "ReportExport"("tenantId", "storageObjectReference");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_fileContentSha256_idx" ON "ReportExport"("tenantId", "fileContentSha256");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_manifestHash_idx" ON "ReportExport"("tenantId", "manifestHash");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_encryptionKeyReference_idx" ON "ReportExport"("tenantId", "encryptionKeyReference");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_isEncrypted_idx" ON "ReportExport"("tenantId", "isEncrypted");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_requireDownloadAudit_idx" ON "ReportExport"("tenantId", "requireDownloadAudit");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_containsFinancialData_idx" ON "ReportExport"("tenantId", "containsFinancialData");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_containsPersonalData_idx" ON "ReportExport"("tenantId", "containsPersonalData");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_containsSensitiveData_idx" ON "ReportExport"("tenantId", "containsSensitiveData");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_downloadTokenHash_idx" ON "ReportExport"("tenantId", "downloadTokenHash");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_backgroundJobId_idx" ON "ReportExport"("tenantId", "backgroundJobId");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_executionReference_idx" ON "ReportExport"("tenantId", "executionReference");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_deliveryReference_idx" ON "ReportExport"("tenantId", "deliveryReference");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_deliveryStatusCode_idx" ON "ReportExport"("tenantId", "deliveryStatusCode");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_sourceEventId_idx" ON "ReportExport"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_correlationId_idx" ON "ReportExport"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_originDeviceId_idx" ON "ReportExport"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_originNodeKey_idx" ON "ReportExport"("tenantId", "originNodeKey");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_lastDownloadedAt_idx" ON "ReportExport"("tenantId", "lastDownloadedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_lastDownloadedByMembershipId_idx" ON "ReportExport"("tenantId", "lastDownloadedByMembershipId");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_legalHold_idx" ON "ReportExport"("tenantId", "legalHold");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_retentionPolicyKey_idx" ON "ReportExport"("tenantId", "retentionPolicyKey");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_retentionUntil_idx" ON "ReportExport"("tenantId", "retentionUntil");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_lastVerifiedAt_idx" ON "ReportExport"("tenantId", "lastVerifiedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_lastSyncedAt_idx" ON "ReportExport"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "ReportExport_tenantId_archivedAt_idx" ON "ReportExport"("tenantId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReportExport_tenantId_id_key" ON "ReportExport"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReportExport_tenantId_exportKey_key" ON "ReportExport"("tenantId", "exportKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReportExport_tenantId_exportNumber_key" ON "ReportExport"("tenantId", "exportNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ReportExport_tenantId_requestedByMembershipId_idempotencyKey_key" ON "ReportExport"("tenantId", "requestedByMembershipId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_legalEntityId_branchId_status_idx" ON "SalesOrder"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_customerPartyId_status_idx" ON "SalesOrder"("tenantId", "customerPartyId", "status");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_fulfillmentWarehouseId_status_idx" ON "SalesOrder"("tenantId", "fulfillmentWarehouseId", "status");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_source_status_idx" ON "SalesOrder"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_fulfillmentPolicy_status_idx" ON "SalesOrder"("tenantId", "fulfillmentPolicy", "status");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_status_orderDate_idx" ON "SalesOrder"("tenantId", "status", "orderDate");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_status_requestedDeliveryAt_idx" ON "SalesOrder"("tenantId", "status", "requestedDeliveryAt");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_status_promisedDeliveryAt_idx" ON "SalesOrder"("tenantId", "status", "promisedDeliveryAt");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_status_expiresAt_idx" ON "SalesOrder"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_customerReference_idx" ON "SalesOrder"("tenantId", "customerReference");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_quotationReference_idx" ON "SalesOrder"("tenantId", "quotationReference");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_purchaseOrderReference_idx" ON "SalesOrder"("tenantId", "purchaseOrderReference");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_requiresCreditCheck_creditCheckPassed_idx" ON "SalesOrder"("tenantId", "requiresCreditCheck", "creditCheckPassed");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_sourceKey_externalReference_idx" ON "SalesOrder"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_correlationId_idx" ON "SalesOrder"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_lastDeliveredAt_idx" ON "SalesOrder"("tenantId", "lastDeliveredAt");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_lastInvoicedAt_idx" ON "SalesOrder"("tenantId", "lastInvoicedAt");

-- CreateIndex
CREATE INDEX "SalesOrder_tenantId_lastSyncedAt_idx" ON "SalesOrder"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "SalesOrder_requestedById_idx" ON "SalesOrder"("requestedById");

-- CreateIndex
CREATE INDEX "SalesOrder_approvedById_idx" ON "SalesOrder"("approvedById");

-- CreateIndex
CREATE INDEX "SalesOrder_confirmedById_idx" ON "SalesOrder"("confirmedById");

-- CreateIndex
CREATE INDEX "SalesOrder_cancelledById_idx" ON "SalesOrder"("cancelledById");

-- CreateIndex
CREATE INDEX "SalesOrder_createdById_idx" ON "SalesOrder"("createdById");

-- CreateIndex
CREATE INDEX "SalesOrder_updatedById_idx" ON "SalesOrder"("updatedById");

-- CreateIndex
CREATE INDEX "SalesOrder_originDeviceId_idx" ON "SalesOrder"("originDeviceId");

-- CreateIndex
CREATE INDEX "SalesOrder_closedAt_idx" ON "SalesOrder"("closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_id_key" ON "SalesOrder"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_legalEntityId_branchId_id_key" ON "SalesOrder"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_legalEntityId_branchId_customerPartyId_id_key" ON "SalesOrder"("tenantId", "legalEntityId", "branchId", "customerPartyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_legalEntityId_branchId_orderCode_key" ON "SalesOrder"("tenantId", "legalEntityId", "branchId", "orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_legalEntityId_branchId_documentNumber_key" ON "SalesOrder"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_branchId_idempotencyKey_key" ON "SalesOrder"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrder_tenantId_branchId_sourceEventId_key" ON "SalesOrder"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_legalEntityId_branchId_salesOrderId_status_idx" ON "SalesOrderLine"("tenantId", "legalEntityId", "branchId", "salesOrderId", "status");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_productId_productVariantId_idx" ON "SalesOrderLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_productId_status_idx" ON "SalesOrderLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_unitOwnerKey_unitId_idx" ON "SalesOrderLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_currencyCode_status_idx" ON "SalesOrderLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_salesOrderId_expectedDeliveryAt_idx" ON "SalesOrderLine"("tenantId", "salesOrderId", "expectedDeliveryAt");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_salesOrderId_promisedDeliveryAt_idx" ON "SalesOrderLine"("tenantId", "salesOrderId", "promisedDeliveryAt");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_salesOrderId_lastReservedAt_idx" ON "SalesOrderLine"("tenantId", "salesOrderId", "lastReservedAt");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_salesOrderId_lastDeliveredAt_idx" ON "SalesOrderLine"("tenantId", "salesOrderId", "lastDeliveredAt");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_preferredLotId_idx" ON "SalesOrderLine"("tenantId", "preferredLotId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_preferredSerialNumberId_idx" ON "SalesOrderLine"("tenantId", "preferredSerialNumberId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_sourceEventId_idx" ON "SalesOrderLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_tenantId_sourceLineReference_idx" ON "SalesOrderLine"("tenantId", "sourceLineReference");

-- CreateIndex
CREATE INDEX "SalesOrderLine_createdById_idx" ON "SalesOrderLine"("createdById");

-- CreateIndex
CREATE INDEX "SalesOrderLine_updatedById_idx" ON "SalesOrderLine"("updatedById");

-- CreateIndex
CREATE INDEX "SalesOrderLine_originDeviceId_idx" ON "SalesOrderLine"("originDeviceId");

-- CreateIndex
CREATE INDEX "SalesOrderLine_cancelledAt_idx" ON "SalesOrderLine"("cancelledAt");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrderLine_tenantId_id_key" ON "SalesOrderLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrderLine_tenantId_legalEntityId_branchId_id_key" ON "SalesOrderLine"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrderLine_tenantId_legalEntityId_branchId_salesOrderId_id_key" ON "SalesOrderLine"("tenantId", "legalEntityId", "branchId", "salesOrderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrderLine_tenantId_salesOrderId_lineKey_key" ON "SalesOrderLine"("tenantId", "salesOrderId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "SalesOrderLine_tenantId_salesOrderId_lineNumber_key" ON "SalesOrderLine"("tenantId", "salesOrderId", "lineNumber");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_legalEntityId_branchId_status_idx" ON "DeliveryNote"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_warehouseId_status_idx" ON "DeliveryNote"("tenantId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_customerPartyId_status_idx" ON "DeliveryNote"("tenantId", "customerPartyId", "status");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_salesOrderId_status_idx" ON "DeliveryNote"("tenantId", "salesOrderId", "status");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_source_status_idx" ON "DeliveryNote"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_deliveryMethod_status_idx" ON "DeliveryNote"("tenantId", "deliveryMethod", "status");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_status_scheduledDeliveryAt_idx" ON "DeliveryNote"("tenantId", "status", "scheduledDeliveryAt");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_status_promisedDeliveryAt_idx" ON "DeliveryNote"("tenantId", "status", "promisedDeliveryAt");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_status_postedAt_idx" ON "DeliveryNote"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_status_dispatchedAt_idx" ON "DeliveryNote"("tenantId", "status", "dispatchedAt");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_status_deliveredAt_idx" ON "DeliveryNote"("tenantId", "status", "deliveredAt");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "DeliveryNote"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_correlationId_idx" ON "DeliveryNote"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_trackingNumber_idx" ON "DeliveryNote"("tenantId", "trackingNumber");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_carrierReference_idx" ON "DeliveryNote"("tenantId", "carrierReference");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_proofOfDeliveryReference_idx" ON "DeliveryNote"("tenantId", "proofOfDeliveryReference");

-- CreateIndex
CREATE INDEX "DeliveryNote_tenantId_lastSyncedAt_idx" ON "DeliveryNote"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "DeliveryNote_pickedById_idx" ON "DeliveryNote"("pickedById");

-- CreateIndex
CREATE INDEX "DeliveryNote_packedById_idx" ON "DeliveryNote"("packedById");

-- CreateIndex
CREATE INDEX "DeliveryNote_approvedById_idx" ON "DeliveryNote"("approvedById");

-- CreateIndex
CREATE INDEX "DeliveryNote_postedById_idx" ON "DeliveryNote"("postedById");

-- CreateIndex
CREATE INDEX "DeliveryNote_deliveredById_idx" ON "DeliveryNote"("deliveredById");

-- CreateIndex
CREATE INDEX "DeliveryNote_createdById_idx" ON "DeliveryNote"("createdById");

-- CreateIndex
CREATE INDEX "DeliveryNote_updatedById_idx" ON "DeliveryNote"("updatedById");

-- CreateIndex
CREATE INDEX "DeliveryNote_originDeviceId_idx" ON "DeliveryNote"("originDeviceId");

-- CreateIndex
CREATE INDEX "DeliveryNote_cancelledAt_idx" ON "DeliveryNote"("cancelledAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_id_key" ON "DeliveryNote"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_legalEntityId_branchId_id_key" ON "DeliveryNote"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_legalEntityId_branchId_warehouseId_id_key" ON "DeliveryNote"("tenantId", "legalEntityId", "branchId", "warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_legalEntityId_branchId_id_salesOrderId_key" ON "DeliveryNote"("tenantId", "legalEntityId", "branchId", "id", "salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_legalEntityId_branchId_deliveryCode_key" ON "DeliveryNote"("tenantId", "legalEntityId", "branchId", "deliveryCode");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_legalEntityId_branchId_documentNumber_key" ON "DeliveryNote"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_branchId_idempotencyKey_key" ON "DeliveryNote"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_tenantId_branchId_sourceEventId_key" ON "DeliveryNote"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_legalEntityId_branchId_warehouseId_deliveryNoteId_idx" ON "DeliveryNoteLine"("tenantId", "legalEntityId", "branchId", "warehouseId", "deliveryNoteId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_deliveryNoteId_status_idx" ON "DeliveryNoteLine"("tenantId", "deliveryNoteId", "status");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_salesOrderId_salesOrderLineId_idx" ON "DeliveryNoteLine"("tenantId", "salesOrderId", "salesOrderLineId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_productId_productVariantId_idx" ON "DeliveryNoteLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_productId_status_idx" ON "DeliveryNoteLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_unitOwnerKey_unitId_idx" ON "DeliveryNoteLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_warehouseId_storageLocationId_storageBinId_idx" ON "DeliveryNoteLine"("tenantId", "warehouseId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_lotId_idx" ON "DeliveryNoteLine"("tenantId", "lotId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_serialNumberId_idx" ON "DeliveryNoteLine"("tenantId", "serialNumberId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_lotNumberSnapshot_idx" ON "DeliveryNoteLine"("tenantId", "lotNumberSnapshot");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_serialNumberSnapshot_idx" ON "DeliveryNoteLine"("tenantId", "serialNumberSnapshot");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_expiryDateSnapshot_idx" ON "DeliveryNoteLine"("tenantId", "expiryDateSnapshot");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_requiresQualityInspection_qualityInspectionPassed_idx" ON "DeliveryNoteLine"("tenantId", "requiresQualityInspection", "qualityInspectionPassed");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_sourceStockMovementId_idx" ON "DeliveryNoteLine"("tenantId", "sourceStockMovementId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_sourceStockMovementEventId_idx" ON "DeliveryNoteLine"("tenantId", "sourceStockMovementEventId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_sourceEventId_idx" ON "DeliveryNoteLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_status_postedAt_idx" ON "DeliveryNoteLine"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_tenantId_status_deliveredAt_idx" ON "DeliveryNoteLine"("tenantId", "status", "deliveredAt");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_pickedById_idx" ON "DeliveryNoteLine"("pickedById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_packedById_idx" ON "DeliveryNoteLine"("packedById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_approvedById_idx" ON "DeliveryNoteLine"("approvedById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_postedById_idx" ON "DeliveryNoteLine"("postedById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_deliveredById_idx" ON "DeliveryNoteLine"("deliveredById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_createdById_idx" ON "DeliveryNoteLine"("createdById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_updatedById_idx" ON "DeliveryNoteLine"("updatedById");

-- CreateIndex
CREATE INDEX "DeliveryNoteLine_originDeviceId_idx" ON "DeliveryNoteLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNoteLine_tenantId_id_key" ON "DeliveryNoteLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNoteLine_tenantId_legalEntityId_branchId_id_key" ON "DeliveryNoteLine"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNoteLine_tenantId_legalEntityId_branchId_deliveryNoteId_id_key" ON "DeliveryNoteLine"("tenantId", "legalEntityId", "branchId", "deliveryNoteId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNoteLine_tenantId_deliveryNoteId_lineKey_key" ON "DeliveryNoteLine"("tenantId", "deliveryNoteId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNoteLine_tenantId_deliveryNoteId_lineNumber_key" ON "DeliveryNoteLine"("tenantId", "deliveryNoteId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNoteLine_tenantId_branchId_idempotencyKey_key" ON "DeliveryNoteLine"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_legalEntityId_branchId_status_idx" ON "SalesInvoice"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_customerPartyId_status_idx" ON "SalesInvoice"("tenantId", "customerPartyId", "status");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_salesOrderId_idx" ON "SalesInvoice"("tenantId", "salesOrderId");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_deliveryNoteId_idx" ON "SalesInvoice"("tenantId", "deliveryNoteId");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_source_status_idx" ON "SalesInvoice"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_type_status_idx" ON "SalesInvoice"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_status_invoiceDate_idx" ON "SalesInvoice"("tenantId", "status", "invoiceDate");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_status_accountingDate_idx" ON "SalesInvoice"("tenantId", "status", "accountingDate");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_status_dueDate_idx" ON "SalesInvoice"("tenantId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_status_postedAt_idx" ON "SalesInvoice"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_customerReference_idx" ON "SalesInvoice"("tenantId", "customerReference");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_purchaseOrderReference_idx" ON "SalesInvoice"("tenantId", "purchaseOrderReference");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_sourceKey_externalReference_idx" ON "SalesInvoice"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_posSessionId_idx" ON "SalesInvoice"("tenantId", "posSessionId");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_posTerminalId_idx" ON "SalesInvoice"("tenantId", "posTerminalId");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_cashierUserId_idx" ON "SalesInvoice"("tenantId", "cashierUserId");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_correlationId_idx" ON "SalesInvoice"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_lastPaymentAt_idx" ON "SalesInvoice"("tenantId", "lastPaymentAt");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_lastReturnAt_idx" ON "SalesInvoice"("tenantId", "lastReturnAt");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_lastReconciledAt_idx" ON "SalesInvoice"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "SalesInvoice_tenantId_lastSyncedAt_idx" ON "SalesInvoice"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "SalesInvoice_approvedById_idx" ON "SalesInvoice"("approvedById");

-- CreateIndex
CREATE INDEX "SalesInvoice_postedById_idx" ON "SalesInvoice"("postedById");

-- CreateIndex
CREATE INDEX "SalesInvoice_voidedById_idx" ON "SalesInvoice"("voidedById");

-- CreateIndex
CREATE INDEX "SalesInvoice_createdById_idx" ON "SalesInvoice"("createdById");

-- CreateIndex
CREATE INDEX "SalesInvoice_updatedById_idx" ON "SalesInvoice"("updatedById");

-- CreateIndex
CREATE INDEX "SalesInvoice_originDeviceId_idx" ON "SalesInvoice"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoice_tenantId_id_key" ON "SalesInvoice"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoice_tenantId_legalEntityId_branchId_id_key" ON "SalesInvoice"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoice_tenantId_legalEntityId_branchId_invoiceCode_key" ON "SalesInvoice"("tenantId", "legalEntityId", "branchId", "invoiceCode");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoice_tenantId_legalEntityId_branchId_documentNumber_key" ON "SalesInvoice"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoice_tenantId_branchId_idempotencyKey_key" ON "SalesInvoice"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoice_tenantId_branchId_sourceEventId_key" ON "SalesInvoice"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_legalEntityId_branchId_salesInvoiceId_status_idx" ON "SalesInvoiceLine"("tenantId", "legalEntityId", "branchId", "salesInvoiceId", "status");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_salesOrderId_salesOrderLineId_idx" ON "SalesInvoiceLine"("tenantId", "salesOrderId", "salesOrderLineId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_deliveryNoteId_deliveryNoteLineId_idx" ON "SalesInvoiceLine"("tenantId", "deliveryNoteId", "deliveryNoteLineId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_productId_productVariantId_idx" ON "SalesInvoiceLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_productId_status_idx" ON "SalesInvoiceLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_warehouseId_idx" ON "SalesInvoiceLine"("tenantId", "warehouseId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_unitOwnerKey_unitId_idx" ON "SalesInvoiceLine"("tenantId", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_currencyCode_status_idx" ON "SalesInvoiceLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_requiresStockMovement_idx" ON "SalesInvoiceLine"("tenantId", "requiresStockMovement");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_sourceEventId_idx" ON "SalesInvoiceLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_tenantId_sourceLineReference_idx" ON "SalesInvoiceLine"("tenantId", "sourceLineReference");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_createdById_idx" ON "SalesInvoiceLine"("createdById");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_updatedById_idx" ON "SalesInvoiceLine"("updatedById");

-- CreateIndex
CREATE INDEX "SalesInvoiceLine_originDeviceId_idx" ON "SalesInvoiceLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoiceLine_tenantId_id_key" ON "SalesInvoiceLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoiceLine_tenantId_legalEntityId_branchId_salesInvoiceId_id_key" ON "SalesInvoiceLine"("tenantId", "legalEntityId", "branchId", "salesInvoiceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoiceLine_tenantId_salesInvoiceId_lineKey_key" ON "SalesInvoiceLine"("tenantId", "salesInvoiceId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoiceLine_tenantId_salesInvoiceId_lineNumber_key" ON "SalesInvoiceLine"("tenantId", "salesInvoiceId", "lineNumber");

-- CreateIndex
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_legalEntityId_branchId_salesInvoiceId_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "legalEntityId", "branchId", "salesInvoiceId");

-- CreateIndex
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_currencyCode_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "currencyCode");

-- CreateIndex
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_currencyCode_isFinalized_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "currencyCode", "isFinalized");

-- CreateIndex
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_isFinalized_finalizedAt_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "isFinalized", "finalizedAt");

-- CreateIndex
CREATE INDEX "SalesInvoiceCurrencyTotal_tenantId_calculationHash_idx" ON "SalesInvoiceCurrencyTotal"("tenantId", "calculationHash");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoiceCurrencyTotal_tenantId_id_key" ON "SalesInvoiceCurrencyTotal"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesInvoiceCurrencyTotal_tenantId_salesInvoiceId_currencyCode_key" ON "SalesInvoiceCurrencyTotal"("tenantId", "salesInvoiceId", "currencyCode");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_legalEntityId_branchId_status_idx" ON "SalesReturn"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_customerPartyId_status_idx" ON "SalesReturn"("tenantId", "customerPartyId", "status");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_originalSalesInvoiceId_idx" ON "SalesReturn"("tenantId", "originalSalesInvoiceId");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_status_returnDate_idx" ON "SalesReturn"("tenantId", "status", "returnDate");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_status_accountingDate_idx" ON "SalesReturn"("tenantId", "status", "accountingDate");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_reason_status_idx" ON "SalesReturn"("tenantId", "reason", "status");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_status_postedAt_idx" ON "SalesReturn"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_customerReturnReference_idx" ON "SalesReturn"("tenantId", "customerReturnReference");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_correlationId_idx" ON "SalesReturn"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_lastRefundAt_idx" ON "SalesReturn"("tenantId", "lastRefundAt");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_lastSettledAt_idx" ON "SalesReturn"("tenantId", "lastSettledAt");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_lastReconciledAt_idx" ON "SalesReturn"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "SalesReturn_tenantId_lastSyncedAt_idx" ON "SalesReturn"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "SalesReturn_approvedById_idx" ON "SalesReturn"("approvedById");

-- CreateIndex
CREATE INDEX "SalesReturn_postedById_idx" ON "SalesReturn"("postedById");

-- CreateIndex
CREATE INDEX "SalesReturn_voidedById_idx" ON "SalesReturn"("voidedById");

-- CreateIndex
CREATE INDEX "SalesReturn_createdById_idx" ON "SalesReturn"("createdById");

-- CreateIndex
CREATE INDEX "SalesReturn_updatedById_idx" ON "SalesReturn"("updatedById");

-- CreateIndex
CREATE INDEX "SalesReturn_originDeviceId_idx" ON "SalesReturn"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_id_key" ON "SalesReturn"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_legalEntityId_branchId_id_key" ON "SalesReturn"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_legalEntityId_branchId_originalSalesInvoiceId_id_key" ON "SalesReturn"("tenantId", "legalEntityId", "branchId", "originalSalesInvoiceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_legalEntityId_branchId_returnCode_key" ON "SalesReturn"("tenantId", "legalEntityId", "branchId", "returnCode");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_legalEntityId_branchId_documentNumber_key" ON "SalesReturn"("tenantId", "legalEntityId", "branchId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_branchId_idempotencyKey_key" ON "SalesReturn"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturn_tenantId_branchId_sourceEventId_key" ON "SalesReturn"("tenantId", "branchId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_legalEntityId_branchId_salesReturnId_status_idx" ON "SalesReturnLine"("tenantId", "legalEntityId", "branchId", "salesReturnId", "status");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_originalSalesInvoiceId_originalSalesInvoiceLineId_idx" ON "SalesReturnLine"("tenantId", "originalSalesInvoiceId", "originalSalesInvoiceLineId");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_productId_productVariantId_idx" ON "SalesReturnLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_warehouseId_idx" ON "SalesReturnLine"("tenantId", "warehouseId");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_currencyCode_status_idx" ON "SalesReturnLine"("tenantId", "currencyCode", "status");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_reason_status_idx" ON "SalesReturnLine"("tenantId", "reason", "status");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_disposition_status_idx" ON "SalesReturnLine"("tenantId", "disposition", "status");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_condition_status_idx" ON "SalesReturnLine"("tenantId", "condition", "status");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_requiresSerialVerification_idx" ON "SalesReturnLine"("tenantId", "requiresSerialVerification");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_qualityInspectionRequired_qualityInspectionPassed_idx" ON "SalesReturnLine"("tenantId", "qualityInspectionRequired", "qualityInspectionPassed");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_lotNumberSnapshot_idx" ON "SalesReturnLine"("tenantId", "lotNumberSnapshot");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_serialNumberSnapshot_idx" ON "SalesReturnLine"("tenantId", "serialNumberSnapshot");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_expiryDateSnapshot_idx" ON "SalesReturnLine"("tenantId", "expiryDateSnapshot");

-- CreateIndex
CREATE INDEX "SalesReturnLine_tenantId_sourceEventId_idx" ON "SalesReturnLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SalesReturnLine_createdById_idx" ON "SalesReturnLine"("createdById");

-- CreateIndex
CREATE INDEX "SalesReturnLine_updatedById_idx" ON "SalesReturnLine"("updatedById");

-- CreateIndex
CREATE INDEX "SalesReturnLine_originDeviceId_idx" ON "SalesReturnLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturnLine_tenantId_id_key" ON "SalesReturnLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturnLine_tenantId_legalEntityId_branchId_salesReturnId_id_key" ON "SalesReturnLine"("tenantId", "legalEntityId", "branchId", "salesReturnId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturnLine_tenantId_salesReturnId_lineKey_key" ON "SalesReturnLine"("tenantId", "salesReturnId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "SalesReturnLine_tenantId_salesReturnId_lineNumber_key" ON "SalesReturnLine"("tenantId", "salesReturnId", "lineNumber");

-- CreateIndex
CREATE INDEX "UserSession_userId_status_absoluteExpiresAt_idx" ON "UserSession"("userId", "status", "absoluteExpiresAt");

-- CreateIndex
CREATE INDEX "UserSession_userId_lastActivityAt_idx" ON "UserSession"("userId", "lastActivityAt");

-- CreateIndex
CREATE INDEX "UserSession_tenantId_status_idx" ON "UserSession"("tenantId", "status");

-- CreateIndex
CREATE INDEX "UserSession_deviceId_status_idx" ON "UserSession"("deviceId", "status");

-- CreateIndex
CREATE INDEX "UserSession_authenticatorId_idx" ON "UserSession"("authenticatorId");

-- CreateIndex
CREATE INDEX "UserSession_refreshTokenHash_idx" ON "UserSession"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "UserSession_accessTokenHash_idx" ON "UserSession"("accessTokenHash");

-- CreateIndex
CREATE INDEX "UserSession_refreshTokenFamilyId_idx" ON "UserSession"("refreshTokenFamilyId");

-- CreateIndex
CREATE INDEX "UserSession_status_absoluteExpiresAt_idx" ON "UserSession"("status", "absoluteExpiresAt");

-- CreateIndex
CREATE INDEX "UserSession_refreshExpiresAt_idx" ON "UserSession"("refreshExpiresAt");

-- CreateIndex
CREATE INDEX "UserSession_revokedAt_idx" ON "UserSession"("revokedAt");

-- CreateIndex
CREATE INDEX "UserSession_compromisedAt_idx" ON "UserSession"("compromisedAt");

-- CreateIndex
CREATE INDEX "UserSession_revokedBySessionId_idx" ON "UserSession"("revokedBySessionId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_userId_id_key" ON "UserSession"("userId", "id");

-- CreateIndex
CREATE INDEX "AuthChallenge_userId_challengeType_status_idx" ON "AuthChallenge"("userId", "challengeType", "status");

-- CreateIndex
CREATE INDEX "AuthChallenge_sessionId_status_idx" ON "AuthChallenge"("sessionId", "status");

-- CreateIndex
CREATE INDEX "AuthChallenge_deviceId_status_idx" ON "AuthChallenge"("deviceId", "status");

-- CreateIndex
CREATE INDEX "AuthChallenge_challengeType_status_expiresAt_idx" ON "AuthChallenge"("challengeType", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "AuthChallenge_challengeTokenHash_idx" ON "AuthChallenge"("challengeTokenHash");

-- CreateIndex
CREATE INDEX "AuthChallenge_verificationCodeHash_idx" ON "AuthChallenge"("verificationCodeHash");

-- CreateIndex
CREATE INDEX "AuthChallenge_challengeNonceHash_idx" ON "AuthChallenge"("challengeNonceHash");

-- CreateIndex
CREATE INDEX "AuthChallenge_destinationHash_challengeType_idx" ON "AuthChallenge"("destinationHash", "challengeType");

-- CreateIndex
CREATE INDEX "AuthChallenge_requestId_idx" ON "AuthChallenge"("requestId");

-- CreateIndex
CREATE INDEX "AuthChallenge_status_createdAt_idx" ON "AuthChallenge"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AuthChallenge_expiresAt_idx" ON "AuthChallenge"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserAuthenticator_credentialId_key" ON "UserAuthenticator"("credentialId");

-- CreateIndex
CREATE INDEX "UserAuthenticator_userId_authenticatorType_status_idx" ON "UserAuthenticator"("userId", "authenticatorType", "status");

-- CreateIndex
CREATE INDEX "UserAuthenticator_userId_isPrimary_idx" ON "UserAuthenticator"("userId", "isPrimary");

-- CreateIndex
CREATE INDEX "UserAuthenticator_status_lastUsedAt_idx" ON "UserAuthenticator"("status", "lastUsedAt");

-- CreateIndex
CREATE INDEX "UserAuthenticator_rpId_idx" ON "UserAuthenticator"("rpId");

-- CreateIndex
CREATE INDEX "UserAuthenticator_aaguid_idx" ON "UserAuthenticator"("aaguid");

-- CreateIndex
CREATE INDEX "UserAuthenticator_registrationExpiresAt_idx" ON "UserAuthenticator"("registrationExpiresAt");

-- CreateIndex
CREATE INDEX "UserAuthenticator_revokedAt_idx" ON "UserAuthenticator"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserAuthenticator_userId_id_key" ON "UserAuthenticator"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RecoveryCode_codeHash_key" ON "RecoveryCode"("codeHash");

-- CreateIndex
CREATE INDEX "RecoveryCode_userId_generationId_status_idx" ON "RecoveryCode"("userId", "generationId", "status");

-- CreateIndex
CREATE INDEX "RecoveryCode_userId_status_idx" ON "RecoveryCode"("userId", "status");

-- CreateIndex
CREATE INDEX "RecoveryCode_status_expiresAt_idx" ON "RecoveryCode"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "RecoveryCode_usedAt_idx" ON "RecoveryCode"("usedAt");

-- CreateIndex
CREATE INDEX "RecoveryCode_revokedAt_idx" ON "RecoveryCode"("revokedAt");

-- CreateIndex
CREATE INDEX "RecoveryCode_usedFromDeviceId_idx" ON "RecoveryCode"("usedFromDeviceId");

-- CreateIndex
CREATE INDEX "RecoveryCode_usedFromSessionId_idx" ON "RecoveryCode"("usedFromSessionId");

-- CreateIndex
CREATE INDEX "CredentialEvent_userId_occurredAt_idx" ON "CredentialEvent"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "CredentialEvent_userId_eventType_occurredAt_idx" ON "CredentialEvent"("userId", "eventType", "occurredAt");

-- CreateIndex
CREATE INDEX "CredentialEvent_sessionId_occurredAt_idx" ON "CredentialEvent"("sessionId", "occurredAt");

-- CreateIndex
CREATE INDEX "CredentialEvent_deviceId_occurredAt_idx" ON "CredentialEvent"("deviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "CredentialEvent_authenticatorId_idx" ON "CredentialEvent"("authenticatorId");

-- CreateIndex
CREATE INDEX "CredentialEvent_challengeId_idx" ON "CredentialEvent"("challengeId");

-- CreateIndex
CREATE INDEX "CredentialEvent_eventType_outcome_occurredAt_idx" ON "CredentialEvent"("eventType", "outcome", "occurredAt");

-- CreateIndex
CREATE INDEX "CredentialEvent_requestId_idx" ON "CredentialEvent"("requestId");

-- CreateIndex
CREATE INDEX "CredentialEvent_correlationId_idx" ON "CredentialEvent"("correlationId");

-- CreateIndex
CREATE INDEX "CredentialEvent_occurredAt_idx" ON "CredentialEvent"("occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "TenantSettings_tenantId_key" ON "TenantSettings"("tenantId");

-- CreateIndex
CREATE INDEX "TenantSettings_defaultCurrencyCode_idx" ON "TenantSettings"("defaultCurrencyCode");

-- CreateIndex
CREATE INDEX "TenantSettings_updatedAt_idx" ON "TenantSettings"("updatedAt");

-- CreateIndex
CREATE INDEX "LegalEntitySettings_tenantId_functionalCurrencyCode_idx" ON "LegalEntitySettings"("tenantId", "functionalCurrencyCode");

-- CreateIndex
CREATE INDEX "LegalEntitySettings_tenantId_defaultCurrencyCode_idx" ON "LegalEntitySettings"("tenantId", "defaultCurrencyCode");

-- CreateIndex
CREATE INDEX "LegalEntitySettings_updatedAt_idx" ON "LegalEntitySettings"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "LegalEntitySettings_tenantId_legalEntityId_key" ON "LegalEntitySettings"("tenantId", "legalEntityId");

-- CreateIndex
CREATE INDEX "BranchSettings_tenantId_defaultCurrencyCode_idx" ON "BranchSettings"("tenantId", "defaultCurrencyCode");

-- CreateIndex
CREATE INDEX "BranchSettings_updatedAt_idx" ON "BranchSettings"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BranchSettings_tenantId_legalEntityId_branchId_key" ON "BranchSettings"("tenantId", "legalEntityId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "Currency_code_key" ON "Currency"("code");

-- CreateIndex
CREATE INDEX "Currency_status_code_idx" ON "Currency"("status", "code");

-- CreateIndex
CREATE INDEX "Currency_numericCode_idx" ON "Currency"("numericCode");

-- CreateIndex
CREATE INDEX "Currency_isIso4217_status_idx" ON "Currency"("isIso4217", "status");

-- CreateIndex
CREATE INDEX "Currency_isCustom_status_idx" ON "Currency"("isCustom", "status");

-- CreateIndex
CREATE INDEX "Currency_retiredAt_idx" ON "Currency"("retiredAt");

-- CreateIndex
CREATE INDEX "ExchangeRate_tenantId_legalEntityId_status_idx" ON "ExchangeRate"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "ExchangeRate_tenantId_legalEntityId_baseCurrencyCode_quoteCurrencyCode_effectiveFrom_idx" ON "ExchangeRate"("tenantId", "legalEntityId", "baseCurrencyCode", "quoteCurrencyCode", "effectiveFrom");

-- CreateIndex
CREATE INDEX "ExchangeRate_tenantId_legalEntityId_sourceKey_idx" ON "ExchangeRate"("tenantId", "legalEntityId", "sourceKey");

-- CreateIndex
CREATE INDEX "ExchangeRate_status_effectiveFrom_idx" ON "ExchangeRate"("status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "ExchangeRate_status_effectiveUntil_idx" ON "ExchangeRate"("status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "ExchangeRate_approvedAt_idx" ON "ExchangeRate"("approvedAt");

-- CreateIndex
CREATE INDEX "ExchangeRate_revokedAt_idx" ON "ExchangeRate"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExchangeRate_tenantId_legalEntityId_baseCurrencyCode_quoteCurrencyCode_effectiveFrom_sourceKey_key" ON "ExchangeRate"("tenantId", "legalEntityId", "baseCurrencyCode", "quoteCurrencyCode", "effectiveFrom", "sourceKey");

-- CreateIndex
CREATE INDEX "DocumentSequence_tenantId_legalEntityId_branchId_status_idx" ON "DocumentSequence"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "DocumentSequence_tenantId_legalEntityId_branchId_documentType_idx" ON "DocumentSequence"("tenantId", "legalEntityId", "branchId", "documentType");

-- CreateIndex
CREATE INDEX "DocumentSequence_tenantId_legalEntityId_fiscalYearId_idx" ON "DocumentSequence"("tenantId", "legalEntityId", "fiscalYearId");

-- CreateIndex
CREATE INDEX "DocumentSequence_status_lastIssuedAt_idx" ON "DocumentSequence"("status", "lastIssuedAt");

-- CreateIndex
CREATE INDEX "DocumentSequence_status_updatedAt_idx" ON "DocumentSequence"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSequence_tenantId_legalEntityId_branchId_documentType_seriesKey_periodKey_issuerKey_key" ON "DocumentSequence"("tenantId", "legalEntityId", "branchId", "documentType", "seriesKey", "periodKey", "issuerKey");

-- CreateIndex
CREATE INDEX "FiscalYear_tenantId_legalEntityId_status_idx" ON "FiscalYear"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "FiscalYear_tenantId_legalEntityId_startsAt_idx" ON "FiscalYear"("tenantId", "legalEntityId", "startsAt");

-- CreateIndex
CREATE INDEX "FiscalYear_tenantId_legalEntityId_endsAt_idx" ON "FiscalYear"("tenantId", "legalEntityId", "endsAt");

-- CreateIndex
CREATE INDEX "FiscalYear_status_closedAt_idx" ON "FiscalYear"("status", "closedAt");

-- CreateIndex
CREATE INDEX "FiscalYear_status_lockedAt_idx" ON "FiscalYear"("status", "lockedAt");

-- CreateIndex
CREATE UNIQUE INDEX "FiscalYear_tenantId_legalEntityId_id_key" ON "FiscalYear"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FiscalYear_tenantId_legalEntityId_code_key" ON "FiscalYear"("tenantId", "legalEntityId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_eventId_key" ON "StockMovement"("eventId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_legalEntityId_branchId_warehouseId_postedAt_idx" ON "StockMovement"("tenantId", "legalEntityId", "branchId", "warehouseId", "postedAt");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_productId_productVariantId_postedAt_idx" ON "StockMovement"("tenantId", "productId", "productVariantId", "postedAt");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_warehouseId_productId_postedAt_idx" ON "StockMovement"("tenantId", "warehouseId", "productId", "postedAt");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_storageLocationId_storageBinId_idx" ON "StockMovement"("tenantId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_lotId_idx" ON "StockMovement"("tenantId", "lotId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_serialNumberId_idx" ON "StockMovement"("tenantId", "serialNumberId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_movementType_postedAt_idx" ON "StockMovement"("tenantId", "movementType", "postedAt");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_sourceType_sourceDocumentId_idx" ON "StockMovement"("tenantId", "sourceType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_sourceEventId_idx" ON "StockMovement"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_originDeviceId_occurredAt_idx" ON "StockMovement"("tenantId", "originDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_correlationId_idx" ON "StockMovement"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_reversesMovementId_idx" ON "StockMovement"("tenantId", "reversesMovementId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_effectiveAt_idx" ON "StockMovement"("tenantId", "effectiveAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_tenantId_id_key" ON "StockMovement"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_tenantId_legalEntityId_branchId_warehouseId_id_key" ON "StockMovement"("tenantId", "legalEntityId", "branchId", "warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_tenantId_branchId_sourceEventId_sourceLineKey_movementIndex_key" ON "StockMovement"("tenantId", "branchId", "sourceEventId", "sourceLineKey", "movementIndex");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_legalEntityId_branchId_status_idx" ON "StockBalance"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_warehouseId_productId_productVariantId_idx" ON "StockBalance"("tenantId", "warehouseId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_warehouseId_storageLocationId_storageBinId_idx" ON "StockBalance"("tenantId", "warehouseId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_productId_productVariantId_lotId_idx" ON "StockBalance"("tenantId", "productId", "productVariantId", "lotId");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_status_calculatedAt_idx" ON "StockBalance"("tenantId", "status", "calculatedAt");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_status_invalidatedAt_idx" ON "StockBalance"("tenantId", "status", "invalidatedAt");

-- CreateIndex
CREATE INDEX "StockBalance_tenantId_sourceEventWatermark_idx" ON "StockBalance"("tenantId", "sourceEventWatermark");

-- CreateIndex
CREATE INDEX "StockBalance_lastMovementPostedAt_idx" ON "StockBalance"("lastMovementPostedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockBalance_tenantId_id_key" ON "StockBalance"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockBalance_tenantId_legalEntityId_branchId_warehouseId_balanceKey_key" ON "StockBalance"("tenantId", "legalEntityId", "branchId", "warehouseId", "balanceKey");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_legalEntityId_branchId_warehouseId_status_idx" ON "StockReservation"("tenantId", "legalEntityId", "branchId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_productId_productVariantId_status_idx" ON "StockReservation"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_warehouseId_productId_status_idx" ON "StockReservation"("tenantId", "warehouseId", "productId", "status");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_storageLocationId_storageBinId_idx" ON "StockReservation"("tenantId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_lotId_status_idx" ON "StockReservation"("tenantId", "lotId", "status");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_serialNumberId_status_idx" ON "StockReservation"("tenantId", "serialNumberId", "status");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_sourceType_sourceDocumentId_idx" ON "StockReservation"("tenantId", "sourceType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_sourceDocumentId_sourceLineKey_idx" ON "StockReservation"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_salesOrderLineId_idx" ON "StockReservation"("tenantId", "salesOrderLineId");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_status_expiresAt_idx" ON "StockReservation"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_priority_status_idx" ON "StockReservation"("tenantId", "priority", "status");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_sourceEventId_idx" ON "StockReservation"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockReservation_tenantId_originDeviceId_idx" ON "StockReservation"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "StockReservation_createdById_idx" ON "StockReservation"("createdById");

-- CreateIndex
CREATE INDEX "StockReservation_updatedById_idx" ON "StockReservation"("updatedById");

-- CreateIndex
CREATE INDEX "StockReservation_archivedAt_idx" ON "StockReservation"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_tenantId_id_key" ON "StockReservation"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_tenantId_branchId_reservationKey_key" ON "StockReservation"("tenantId", "branchId", "reservationKey");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_legalEntityId_branchId_status_idx" ON "StockAdjustment"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_warehouseId_status_idx" ON "StockAdjustment"("tenantId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_reason_status_idx" ON "StockAdjustment"("tenantId", "reason", "status");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_stockCountId_idx" ON "StockAdjustment"("tenantId", "stockCountId");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_sourceEventId_idx" ON "StockAdjustment"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "StockAdjustment"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_status_effectiveAt_idx" ON "StockAdjustment"("tenantId", "status", "effectiveAt");

-- CreateIndex
CREATE INDEX "StockAdjustment_tenantId_status_postedAt_idx" ON "StockAdjustment"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "StockAdjustment_requestedById_idx" ON "StockAdjustment"("requestedById");

-- CreateIndex
CREATE INDEX "StockAdjustment_approvedById_idx" ON "StockAdjustment"("approvedById");

-- CreateIndex
CREATE INDEX "StockAdjustment_postedById_idx" ON "StockAdjustment"("postedById");

-- CreateIndex
CREATE INDEX "StockAdjustment_originDeviceId_idx" ON "StockAdjustment"("originDeviceId");

-- CreateIndex
CREATE INDEX "StockAdjustment_archivedAt_idx" ON "StockAdjustment"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockAdjustment_tenantId_id_key" ON "StockAdjustment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockAdjustment_tenantId_legalEntityId_branchId_warehouseId_id_key" ON "StockAdjustment"("tenantId", "legalEntityId", "branchId", "warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockAdjustment_tenantId_legalEntityId_branchId_adjustmentCode_key" ON "StockAdjustment"("tenantId", "legalEntityId", "branchId", "adjustmentCode");

-- CreateIndex
CREATE UNIQUE INDEX "StockAdjustment_tenantId_branchId_idempotencyKey_key" ON "StockAdjustment"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_legalEntityId_branchId_status_idx" ON "StockCount"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_warehouseId_status_idx" ON "StockCount"("tenantId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_warehouseId_storageLocationId_idx" ON "StockCount"("tenantId", "warehouseId", "storageLocationId");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_type_status_idx" ON "StockCount"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_status_scheduledAt_idx" ON "StockCount"("tenantId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_status_startedAt_idx" ON "StockCount"("tenantId", "status", "startedAt");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_status_completedAt_idx" ON "StockCount"("tenantId", "status", "completedAt");

-- CreateIndex
CREATE INDEX "StockCount_tenantId_sourceEventId_idx" ON "StockCount"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockCount_assignedToUserId_idx" ON "StockCount"("assignedToUserId");

-- CreateIndex
CREATE INDEX "StockCount_startedById_idx" ON "StockCount"("startedById");

-- CreateIndex
CREATE INDEX "StockCount_approvedById_idx" ON "StockCount"("approvedById");

-- CreateIndex
CREATE INDEX "StockCount_postedById_idx" ON "StockCount"("postedById");

-- CreateIndex
CREATE INDEX "StockCount_originDeviceId_idx" ON "StockCount"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "StockCount_tenantId_id_key" ON "StockCount"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockCount_tenantId_legalEntityId_branchId_warehouseId_id_key" ON "StockCount"("tenantId", "legalEntityId", "branchId", "warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockCount_tenantId_legalEntityId_branchId_countCode_key" ON "StockCount"("tenantId", "legalEntityId", "branchId", "countCode");

-- CreateIndex
CREATE UNIQUE INDEX "StockCount_tenantId_branchId_idempotencyKey_key" ON "StockCount"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_legalEntityId_branchId_warehouseId_stockCountId_idx" ON "StockCountLine"("tenantId", "legalEntityId", "branchId", "warehouseId", "stockCountId");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_stockCountId_status_idx" ON "StockCountLine"("tenantId", "stockCountId", "status");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_productId_productVariantId_idx" ON "StockCountLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_warehouseId_storageLocationId_storageBinId_idx" ON "StockCountLine"("tenantId", "warehouseId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_lotId_idx" ON "StockCountLine"("tenantId", "lotId");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_serialNumberId_idx" ON "StockCountLine"("tenantId", "serialNumberId");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_status_requiresReview_idx" ON "StockCountLine"("tenantId", "status", "requiresReview");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_countedById_lastCountedAt_idx" ON "StockCountLine"("tenantId", "countedById", "lastCountedAt");

-- CreateIndex
CREATE INDEX "StockCountLine_tenantId_approvedById_idx" ON "StockCountLine"("tenantId", "approvedById");

-- CreateIndex
CREATE INDEX "StockCountLine_originDeviceId_idx" ON "StockCountLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "StockCountLine_tenantId_id_key" ON "StockCountLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockCountLine_tenantId_stockCountId_lineKey_key" ON "StockCountLine"("tenantId", "stockCountId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockCountLine_tenantId_stockCountId_lineNumber_key" ON "StockCountLine"("tenantId", "stockCountId", "lineNumber");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_legalEntityId_branchId_status_idx" ON "SyncPeer"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_deviceId_status_idx" ON "SyncPeer"("tenantId", "deviceId", "status");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_type_status_idx" ON "SyncPeer"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_trustStatus_status_idx" ON "SyncPeer"("tenantId", "trustStatus", "status");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_transport_status_idx" ON "SyncPeer"("tenantId", "transport", "status");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_endpointFingerprint_idx" ON "SyncPeer"("tenantId", "endpointFingerprint");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_publicKeyFingerprint_idx" ON "SyncPeer"("tenantId", "publicKeyFingerprint");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_certificateFingerprint_idx" ON "SyncPeer"("tenantId", "certificateFingerprint");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_protocolVersion_idx" ON "SyncPeer"("tenantId", "protocolVersion");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_schemaVersion_idx" ON "SyncPeer"("tenantId", "schemaVersion");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_isAuthoritativeHub_status_idx" ON "SyncPeer"("tenantId", "isAuthoritativeHub", "status");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_lastSuccessfulSyncAt_idx" ON "SyncPeer"("tenantId", "lastSuccessfulSyncAt");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_lastFailedSyncAt_idx" ON "SyncPeer"("tenantId", "lastFailedSyncAt");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_lastSeenAt_idx" ON "SyncPeer"("tenantId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_consecutiveFailureCount_idx" ON "SyncPeer"("tenantId", "consecutiveFailureCount");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_enrollmentReference_idx" ON "SyncPeer"("tenantId", "enrollmentReference");

-- CreateIndex
CREATE INDEX "SyncPeer_tenantId_revocationReference_idx" ON "SyncPeer"("tenantId", "revocationReference");

-- CreateIndex
CREATE INDEX "SyncPeer_createdById_idx" ON "SyncPeer"("createdById");

-- CreateIndex
CREATE INDEX "SyncPeer_updatedById_idx" ON "SyncPeer"("updatedById");

-- CreateIndex
CREATE INDEX "SyncPeer_originDeviceId_idx" ON "SyncPeer"("originDeviceId");

-- CreateIndex
CREATE INDEX "SyncPeer_revokedAt_idx" ON "SyncPeer"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncPeer_tenantId_id_key" ON "SyncPeer"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncPeer_tenantId_peerKey_key" ON "SyncPeer"("tenantId", "peerKey");

-- CreateIndex
CREATE UNIQUE INDEX "SyncPeer_tenantId_peerCode_key" ON "SyncPeer"("tenantId", "peerCode");

-- CreateIndex
CREATE UNIQUE INDEX "SyncOutbox_eventId_key" ON "SyncOutbox"("eventId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_status_deliveryPriority_createdAt_idx" ON "SyncOutbox"("tenantId", "status", "deliveryPriority", "createdAt");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_legalEntityId_branchId_status_idx" ON "SyncOutbox"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_originDeviceId_status_idx" ON "SyncOutbox"("tenantId", "originDeviceId", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_originBranchId_status_idx" ON "SyncOutbox"("tenantId", "originBranchId", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_originNodeKey_occurredAt_idx" ON "SyncOutbox"("tenantId", "originNodeKey", "occurredAt");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_aggregateType_aggregateId_idx" ON "SyncOutbox"("tenantId", "aggregateType", "aggregateId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_aggregateType_aggregateId_aggregateVersion_idx" ON "SyncOutbox"("tenantId", "aggregateType", "aggregateId", "aggregateVersion");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_eventType_status_idx" ON "SyncOutbox"("tenantId", "eventType", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_targetPeerId_status_idx" ON "SyncOutbox"("tenantId", "targetPeerId", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_sensitivity_status_idx" ON "SyncOutbox"("tenantId", "sensitivity", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_isFinancialEvent_status_idx" ON "SyncOutbox"("tenantId", "isFinancialEvent", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_requiresServerValidation_status_idx" ON "SyncOutbox"("tenantId", "requiresServerValidation", "status");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_correlationId_idx" ON "SyncOutbox"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_causationEventId_idx" ON "SyncOutbox"("tenantId", "causationEventId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "SyncOutbox"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_actorMembershipId_idx" ON "SyncOutbox"("tenantId", "actorMembershipId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_payloadHash_idx" ON "SyncOutbox"("tenantId", "payloadHash");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_lastBatchId_idx" ON "SyncOutbox"("tenantId", "lastBatchId");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_lastDeliveryAttemptAt_idx" ON "SyncOutbox"("tenantId", "lastDeliveryAttemptAt");

-- CreateIndex
CREATE INDEX "SyncOutbox_tenantId_status_retentionUntil_idx" ON "SyncOutbox"("tenantId", "status", "retentionUntil");

-- CreateIndex
CREATE UNIQUE INDEX "SyncOutbox_tenantId_id_key" ON "SyncOutbox"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncOutbox_tenantId_originNodeKey_originSequence_key" ON "SyncOutbox"("tenantId", "originNodeKey", "originSequence");

-- CreateIndex
CREATE UNIQUE INDEX "SyncOutbox_tenantId_aggregateType_aggregateId_aggregateVersion_eventOrdinal_key" ON "SyncOutbox"("tenantId", "aggregateType", "aggregateId", "aggregateVersion", "eventOrdinal");

-- CreateIndex
CREATE UNIQUE INDEX "SyncOutbox_tenantId_originNodeKey_idempotencyKey_key" ON "SyncOutbox"("tenantId", "originNodeKey", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_sourcePeerId_status_idx" ON "SyncInbox"("tenantId", "sourcePeerId", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_batchId_status_idx" ON "SyncInbox"("tenantId", "batchId", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_destinationBranchId_status_idx" ON "SyncInbox"("tenantId", "destinationBranchId", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_status_receivedAt_idx" ON "SyncInbox"("tenantId", "status", "receivedAt");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_status_appliedAt_idx" ON "SyncInbox"("tenantId", "status", "appliedAt");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_originNodeKey_originSequence_idx" ON "SyncInbox"("tenantId", "originNodeKey", "originSequence");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_originDeviceId_occurredAt_idx" ON "SyncInbox"("tenantId", "originDeviceId", "occurredAt");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_originBranchId_occurredAt_idx" ON "SyncInbox"("tenantId", "originBranchId", "occurredAt");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_aggregateType_aggregateId_idx" ON "SyncInbox"("tenantId", "aggregateType", "aggregateId");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_aggregateType_aggregateId_aggregateVersion_idx" ON "SyncInbox"("tenantId", "aggregateType", "aggregateId", "aggregateVersion");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_eventType_status_idx" ON "SyncInbox"("tenantId", "eventType", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_sensitivity_status_idx" ON "SyncInbox"("tenantId", "sensitivity", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_isFinancialEvent_status_idx" ON "SyncInbox"("tenantId", "isFinancialEvent", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_requiresManualReview_status_idx" ON "SyncInbox"("tenantId", "requiresManualReview", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_signatureVerified_status_idx" ON "SyncInbox"("tenantId", "signatureVerified", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_ownershipVerified_status_idx" ON "SyncInbox"("tenantId", "ownershipVerified", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_authorizationVerified_status_idx" ON "SyncInbox"("tenantId", "authorizationVerified", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_dependencyCheckPassed_status_idx" ON "SyncInbox"("tenantId", "dependencyCheckPassed", "status");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_correlationId_idx" ON "SyncInbox"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_causationEventId_idx" ON "SyncInbox"("tenantId", "causationEventId");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_sourceDocumentType_sourceDocumentId_idx" ON "SyncInbox"("tenantId", "sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_validationErrorCode_idx" ON "SyncInbox"("tenantId", "validationErrorCode");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_applicationErrorCode_idx" ON "SyncInbox"("tenantId", "applicationErrorCode");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_payloadHash_idx" ON "SyncInbox"("tenantId", "payloadHash");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_lastProcessingAttemptAt_idx" ON "SyncInbox"("tenantId", "lastProcessingAttemptAt");

-- CreateIndex
CREATE INDEX "SyncInbox_tenantId_lastAcknowledgedAt_idx" ON "SyncInbox"("tenantId", "lastAcknowledgedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncInbox_tenantId_id_key" ON "SyncInbox"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncInbox_tenantId_sourcePeerId_eventId_key" ON "SyncInbox"("tenantId", "sourcePeerId", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "SyncInbox_tenantId_sourcePeerId_originNodeKey_originSequence_key" ON "SyncInbox"("tenantId", "sourcePeerId", "originNodeKey", "originSequence");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_peerId_direction_idx" ON "SyncCursor"("tenantId", "peerId", "direction");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_peerId_streamKey_idx" ON "SyncCursor"("tenantId", "peerId", "streamKey");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_direction_scopeKey_idx" ON "SyncCursor"("tenantId", "direction", "scopeKey");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_aggregateTypeFilter_idx" ON "SyncCursor"("tenantId", "aggregateTypeFilter");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_branchScopeKey_idx" ON "SyncCursor"("tenantId", "branchScopeKey");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_hasSequenceGap_idx" ON "SyncCursor"("tenantId", "hasSequenceGap");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_requiresRescan_idx" ON "SyncCursor"("tenantId", "requiresRescan");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_requiresFullReconciliation_idx" ON "SyncCursor"("tenantId", "requiresFullReconciliation");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_lastCheckpointId_idx" ON "SyncCursor"("tenantId", "lastCheckpointId");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_lastBatchId_idx" ON "SyncCursor"("tenantId", "lastBatchId");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_lastReceivedAt_idx" ON "SyncCursor"("tenantId", "lastReceivedAt");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_lastAppliedAt_idx" ON "SyncCursor"("tenantId", "lastAppliedAt");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_lastAcknowledgedAt_idx" ON "SyncCursor"("tenantId", "lastAcknowledgedAt");

-- CreateIndex
CREATE INDEX "SyncCursor_tenantId_lastCheckpointAt_idx" ON "SyncCursor"("tenantId", "lastCheckpointAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncCursor_tenantId_id_key" ON "SyncCursor"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncCursor_tenantId_peerId_direction_streamKey_scopeKey_key" ON "SyncCursor"("tenantId", "peerId", "direction", "streamKey", "scopeKey");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_peerId_direction_status_idx" ON "SyncBatch"("tenantId", "peerId", "direction", "status");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_peerId_streamKey_scopeKey_idx" ON "SyncBatch"("tenantId", "peerId", "streamKey", "scopeKey");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_peerId_firstSequence_lastSequence_idx" ON "SyncBatch"("tenantId", "peerId", "firstSequence", "lastSequence");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_status_createdAt_idx" ON "SyncBatch"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_branchId_status_idx" ON "SyncBatch"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_status_nextRetryAt_idx" ON "SyncBatch"("tenantId", "status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_status_expiresAt_idx" ON "SyncBatch"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_originNodeKey_idx" ON "SyncBatch"("tenantId", "originNodeKey");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_originDeviceId_idx" ON "SyncBatch"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_originBranchId_idx" ON "SyncBatch"("tenantId", "originBranchId");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_manifestHash_idx" ON "SyncBatch"("tenantId", "manifestHash");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_payloadHash_idx" ON "SyncBatch"("tenantId", "payloadHash");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_remoteBatchReference_idx" ON "SyncBatch"("tenantId", "remoteBatchReference");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_localCheckpointId_idx" ON "SyncBatch"("tenantId", "localCheckpointId");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_remoteCheckpointId_idx" ON "SyncBatch"("tenantId", "remoteCheckpointId");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_requiresReconciliation_status_idx" ON "SyncBatch"("tenantId", "requiresReconciliation", "status");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_isSnapshotBatch_status_idx" ON "SyncBatch"("tenantId", "isSnapshotBatch", "status");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_sourceEventId_idx" ON "SyncBatch"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_correlationId_idx" ON "SyncBatch"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_transferStartedAt_idx" ON "SyncBatch"("tenantId", "transferStartedAt");

-- CreateIndex
CREATE INDEX "SyncBatch_tenantId_acknowledgedAt_idx" ON "SyncBatch"("tenantId", "acknowledgedAt");

-- CreateIndex
CREATE INDEX "SyncBatch_createdById_idx" ON "SyncBatch"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "SyncBatch_tenantId_id_key" ON "SyncBatch"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncBatch_tenantId_peerId_direction_batchKey_key" ON "SyncBatch"("tenantId", "peerId", "direction", "batchKey");

-- CreateIndex
CREATE UNIQUE INDEX "SyncBatch_tenantId_peerId_direction_idempotencyKey_key" ON "SyncBatch"("tenantId", "peerId", "direction", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_peerId_status_idx" ON "SyncConflict"("tenantId", "peerId", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_branchId_status_idx" ON "SyncConflict"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_inboxId_idx" ON "SyncConflict"("tenantId", "inboxId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_outboxId_idx" ON "SyncConflict"("tenantId", "outboxId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_aggregateType_aggregateId_idx" ON "SyncConflict"("tenantId", "aggregateType", "aggregateId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_aggregateType_aggregateId_status_idx" ON "SyncConflict"("tenantId", "aggregateType", "aggregateId", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_type_status_idx" ON "SyncConflict"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_resolution_status_idx" ON "SyncConflict"("tenantId", "resolution", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_isFinancialConflict_status_idx" ON "SyncConflict"("tenantId", "isFinancialConflict", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_requiresManualResolution_status_idx" ON "SyncConflict"("tenantId", "requiresManualResolution", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_requiresOnlineAuthorization_status_idx" ON "SyncConflict"("tenantId", "requiresOnlineAuthorization", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_localEventId_idx" ON "SyncConflict"("tenantId", "localEventId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_remoteEventId_idx" ON "SyncConflict"("tenantId", "remoteEventId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_localPayloadHash_idx" ON "SyncConflict"("tenantId", "localPayloadHash");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_remotePayloadHash_idx" ON "SyncConflict"("tenantId", "remotePayloadHash");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_resolutionEventId_idx" ON "SyncConflict"("tenantId", "resolutionEventId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_compensatingDocumentType_compensatingDocumentId_idx" ON "SyncConflict"("tenantId", "compensatingDocumentType", "compensatingDocumentId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_assignedToMembershipId_status_idx" ON "SyncConflict"("tenantId", "assignedToMembershipId", "status");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_resolvedByMembershipId_idx" ON "SyncConflict"("tenantId", "resolvedByMembershipId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_reviewedByMembershipId_idx" ON "SyncConflict"("tenantId", "reviewedByMembershipId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_sourceEventId_idx" ON "SyncConflict"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_correlationId_idx" ON "SyncConflict"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_status_detectedAt_idx" ON "SyncConflict"("tenantId", "status", "detectedAt");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_status_resolvedAt_idx" ON "SyncConflict"("tenantId", "status", "resolvedAt");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_lastRetriedAt_idx" ON "SyncConflict"("tenantId", "lastRetriedAt");

-- CreateIndex
CREATE INDEX "SyncConflict_tenantId_lastSyncedAt_idx" ON "SyncConflict"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncConflict_tenantId_id_key" ON "SyncConflict"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncConflict_tenantId_peerId_conflictKey_key" ON "SyncConflict"("tenantId", "peerId", "conflictKey");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_peerId_direction_status_idx" ON "SyncCheckpoint"("tenantId", "peerId", "direction", "status");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_branchId_status_idx" ON "SyncCheckpoint"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_peerId_type_status_idx" ON "SyncCheckpoint"("tenantId", "peerId", "type", "status");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_peerId_streamKey_scopeKey_idx" ON "SyncCheckpoint"("tenantId", "peerId", "streamKey", "scopeKey");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_peerId_lastSequence_idx" ON "SyncCheckpoint"("tenantId", "peerId", "lastSequence");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_batchId_idx" ON "SyncCheckpoint"("tenantId", "batchId");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_status_createdAt_idx" ON "SyncCheckpoint"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_status_committedAt_idx" ON "SyncCheckpoint"("tenantId", "status", "committedAt");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_type_status_idx" ON "SyncCheckpoint"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_originNodeKey_idx" ON "SyncCheckpoint"("tenantId", "originNodeKey");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_originDeviceId_idx" ON "SyncCheckpoint"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_snapshotHash_idx" ON "SyncCheckpoint"("tenantId", "snapshotHash");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_manifestHash_idx" ON "SyncCheckpoint"("tenantId", "manifestHash");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_checkpointHash_idx" ON "SyncCheckpoint"("tenantId", "checkpointHash");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_previousCheckpointId_idx" ON "SyncCheckpoint"("tenantId", "previousCheckpointId");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_previousCheckpointHash_idx" ON "SyncCheckpoint"("tenantId", "previousCheckpointHash");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_lastEventId_idx" ON "SyncCheckpoint"("tenantId", "lastEventId");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_lastEventHash_idx" ON "SyncCheckpoint"("tenantId", "lastEventHash");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_requiresReconciliation_status_idx" ON "SyncCheckpoint"("tenantId", "requiresReconciliation", "status");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_isLocallyVerified_isRemotelyVerified_idx" ON "SyncCheckpoint"("tenantId", "isLocallyVerified", "isRemotelyVerified");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_sourceEventId_idx" ON "SyncCheckpoint"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_correlationId_idx" ON "SyncCheckpoint"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_tenantId_lastReconciledAt_idx" ON "SyncCheckpoint"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "SyncCheckpoint_archivedAt_idx" ON "SyncCheckpoint"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncCheckpoint_tenantId_id_key" ON "SyncCheckpoint"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SyncCheckpoint_tenantId_peerId_checkpointKey_key" ON "SyncCheckpoint"("tenantId", "peerId", "checkpointKey");

-- CreateIndex
CREATE UNIQUE INDEX "SyncCheckpoint_tenantId_peerId_direction_streamKey_scopeKey_lastSequence_key" ON "SyncCheckpoint"("tenantId", "peerId", "direction", "streamKey", "scopeKey", "lastSequence");

-- CreateIndex
CREATE INDEX "TaxCategory_tenantId_status_name_idx" ON "TaxCategory"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "TaxCategory_tenantId_classificationSystem_classificationCode_idx" ON "TaxCategory"("tenantId", "classificationSystem", "classificationCode");

-- CreateIndex
CREATE INDEX "TaxCategory_tenantId_isDefault_status_idx" ON "TaxCategory"("tenantId", "isDefault", "status");

-- CreateIndex
CREATE INDEX "TaxCategory_tenantId_sortOrder_idx" ON "TaxCategory"("tenantId", "sortOrder");

-- CreateIndex
CREATE INDEX "TaxCategory_createdById_idx" ON "TaxCategory"("createdById");

-- CreateIndex
CREATE INDEX "TaxCategory_updatedById_idx" ON "TaxCategory"("updatedById");

-- CreateIndex
CREATE INDEX "TaxCategory_originDeviceId_idx" ON "TaxCategory"("originDeviceId");

-- CreateIndex
CREATE INDEX "TaxCategory_archivedAt_idx" ON "TaxCategory"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaxCategory_tenantId_id_key" ON "TaxCategory"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxCategory_tenantId_code_key" ON "TaxCategory"("tenantId", "code");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_legalEntityId_status_idx" ON "TaxRule"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_taxCategoryId_status_idx" ON "TaxRule"("tenantId", "taxCategoryId", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_productId_status_idx" ON "TaxRule"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_transactionType_status_idx" ON "TaxRule"("tenantId", "transactionType", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_mechanism_status_idx" ON "TaxRule"("tenantId", "mechanism", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_countryCode_regionCode_idx" ON "TaxRule"("tenantId", "countryCode", "regionCode");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_jurisdictionCode_status_idx" ON "TaxRule"("tenantId", "jurisdictionCode", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_taxAuthorityCode_idx" ON "TaxRule"("tenantId", "taxAuthorityCode");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_priority_status_idx" ON "TaxRule"("tenantId", "priority", "status");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_status_effectiveFrom_idx" ON "TaxRule"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "TaxRule_tenantId_status_effectiveUntil_idx" ON "TaxRule"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "TaxRule_approvedById_idx" ON "TaxRule"("approvedById");

-- CreateIndex
CREATE INDEX "TaxRule_createdById_idx" ON "TaxRule"("createdById");

-- CreateIndex
CREATE INDEX "TaxRule_updatedById_idx" ON "TaxRule"("updatedById");

-- CreateIndex
CREATE INDEX "TaxRule_originDeviceId_idx" ON "TaxRule"("originDeviceId");

-- CreateIndex
CREATE INDEX "TaxRule_archivedAt_idx" ON "TaxRule"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaxRule_tenantId_id_key" ON "TaxRule"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxRule_tenantId_code_key" ON "TaxRule"("tenantId", "code");

-- CreateIndex
CREATE INDEX "TaxRate_tenantId_taxRuleId_status_idx" ON "TaxRate"("tenantId", "taxRuleId", "status");

-- CreateIndex
CREATE INDEX "TaxRate_tenantId_taxRuleId_effectiveFrom_idx" ON "TaxRate"("tenantId", "taxRuleId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "TaxRate_tenantId_calculation_status_idx" ON "TaxRate"("tenantId", "calculation", "status");

-- CreateIndex
CREATE INDEX "TaxRate_tenantId_status_effectiveFrom_idx" ON "TaxRate"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "TaxRate_tenantId_status_effectiveUntil_idx" ON "TaxRate"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "TaxRate_tenantId_fixedCurrencyCode_idx" ON "TaxRate"("tenantId", "fixedCurrencyCode");

-- CreateIndex
CREATE INDEX "TaxRate_approvedById_idx" ON "TaxRate"("approvedById");

-- CreateIndex
CREATE INDEX "TaxRate_createdById_idx" ON "TaxRate"("createdById");

-- CreateIndex
CREATE INDEX "TaxRate_updatedById_idx" ON "TaxRate"("updatedById");

-- CreateIndex
CREATE INDEX "TaxRate_originDeviceId_idx" ON "TaxRate"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "TaxRate_tenantId_id_key" ON "TaxRate"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxRate_tenantId_taxRuleId_rateKey_effectiveFrom_key" ON "TaxRate"("tenantId", "taxRuleId", "rateKey", "effectiveFrom");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_legalEntityId_status_idx" ON "TaxExemption"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_taxRuleId_status_idx" ON "TaxExemption"("tenantId", "taxRuleId", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_taxCategoryId_status_idx" ON "TaxExemption"("tenantId", "taxCategoryId", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_partyId_status_idx" ON "TaxExemption"("tenantId", "partyId", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_productId_status_idx" ON "TaxExemption"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_targetType_status_idx" ON "TaxExemption"("tenantId", "targetType", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_exemptionType_status_idx" ON "TaxExemption"("tenantId", "exemptionType", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_countryCode_regionCode_idx" ON "TaxExemption"("tenantId", "countryCode", "regionCode");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_jurisdictionCode_idx" ON "TaxExemption"("tenantId", "jurisdictionCode");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_certificateNumber_idx" ON "TaxExemption"("tenantId", "certificateNumber");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_status_effectiveFrom_idx" ON "TaxExemption"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_status_effectiveUntil_idx" ON "TaxExemption"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_certificateExpiresAt_idx" ON "TaxExemption"("tenantId", "certificateExpiresAt");

-- CreateIndex
CREATE INDEX "TaxExemption_tenantId_priority_status_idx" ON "TaxExemption"("tenantId", "priority", "status");

-- CreateIndex
CREATE INDEX "TaxExemption_approvedById_idx" ON "TaxExemption"("approvedById");

-- CreateIndex
CREATE INDEX "TaxExemption_createdById_idx" ON "TaxExemption"("createdById");

-- CreateIndex
CREATE INDEX "TaxExemption_updatedById_idx" ON "TaxExemption"("updatedById");

-- CreateIndex
CREATE INDEX "TaxExemption_originDeviceId_idx" ON "TaxExemption"("originDeviceId");

-- CreateIndex
CREATE INDEX "TaxExemption_archivedAt_idx" ON "TaxExemption"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaxExemption_tenantId_id_key" ON "TaxExemption"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxExemption_tenantId_code_key" ON "TaxExemption"("tenantId", "code");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_productId_normalizedLotNumber_idx" ON "StockLot"("tenantId", "productId", "normalizedLotNumber");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_productId_batchNumber_idx" ON "StockLot"("tenantId", "productId", "batchNumber");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_productId_productVariantId_status_idx" ON "StockLot"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_legalEntityId_branchId_warehouseId_idx" ON "StockLot"("tenantId", "legalEntityId", "branchId", "warehouseId");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_status_qualityStatus_idx" ON "StockLot"("tenantId", "status", "qualityStatus");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_status_expiresOn_idx" ON "StockLot"("tenantId", "status", "expiresOn");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_requiresQualityInspection_qualityStatus_idx" ON "StockLot"("tenantId", "requiresQualityInspection", "qualityStatus");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_isRecallAffected_idx" ON "StockLot"("tenantId", "isRecallAffected");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_manufacturerLotNumber_idx" ON "StockLot"("tenantId", "manufacturerLotNumber");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_supplierLotNumber_idx" ON "StockLot"("tenantId", "supplierLotNumber");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_sourceKey_externalReference_idx" ON "StockLot"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_sourceEventId_idx" ON "StockLot"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_lastMovementAt_idx" ON "StockLot"("tenantId", "lastMovementAt");

-- CreateIndex
CREATE INDEX "StockLot_tenantId_lastReconciledAt_idx" ON "StockLot"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "StockLot_createdById_idx" ON "StockLot"("createdById");

-- CreateIndex
CREATE INDEX "StockLot_updatedById_idx" ON "StockLot"("updatedById");

-- CreateIndex
CREATE INDEX "StockLot_originDeviceId_idx" ON "StockLot"("originDeviceId");

-- CreateIndex
CREATE INDEX "StockLot_archivedAt_idx" ON "StockLot"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockLot_tenantId_id_key" ON "StockLot"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockLot_tenantId_productId_id_key" ON "StockLot"("tenantId", "productId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockLot_tenantId_productId_productVariantId_id_key" ON "StockLot"("tenantId", "productId", "productVariantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockLot_tenantId_productId_productVariantId_lotKey_key" ON "StockLot"("tenantId", "productId", "productVariantId", "lotKey");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_productId_productVariantId_status_idx" ON "SerialNumber"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_lotId_status_idx" ON "SerialNumber"("tenantId", "lotId", "status");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_legalEntityId_branchId_status_idx" ON "SerialNumber"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_legalEntityId_branchId_warehouseId_idx" ON "SerialNumber"("tenantId", "legalEntityId", "branchId", "warehouseId");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_warehouseId_storageLocationId_storageBinId_idx" ON "SerialNumber"("tenantId", "warehouseId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_status_lastMovementAt_idx" ON "SerialNumber"("tenantId", "status", "lastMovementAt");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_source_registeredAt_idx" ON "SerialNumber"("tenantId", "source", "registeredAt");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_manufacturerSerialNumber_idx" ON "SerialNumber"("tenantId", "manufacturerSerialNumber");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_lastMovementEventId_idx" ON "SerialNumber"("tenantId", "lastMovementEventId");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_sourceKey_externalReference_idx" ON "SerialNumber"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_sourceEventId_idx" ON "SerialNumber"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_warrantyEndsAt_idx" ON "SerialNumber"("tenantId", "warrantyEndsAt");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_requiresVerification_isVerified_idx" ON "SerialNumber"("tenantId", "requiresVerification", "isVerified");

-- CreateIndex
CREATE INDEX "SerialNumber_tenantId_lastReconciledAt_idx" ON "SerialNumber"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "SerialNumber_createdById_idx" ON "SerialNumber"("createdById");

-- CreateIndex
CREATE INDEX "SerialNumber_updatedById_idx" ON "SerialNumber"("updatedById");

-- CreateIndex
CREATE INDEX "SerialNumber_originDeviceId_idx" ON "SerialNumber"("originDeviceId");

-- CreateIndex
CREATE INDEX "SerialNumber_archivedAt_idx" ON "SerialNumber"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SerialNumber_tenantId_id_key" ON "SerialNumber"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SerialNumber_tenantId_productId_id_key" ON "SerialNumber"("tenantId", "productId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SerialNumber_tenantId_productId_productVariantId_id_key" ON "SerialNumber"("tenantId", "productId", "productVariantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SerialNumber_tenantId_productId_normalizedSerialNumber_key" ON "SerialNumber"("tenantId", "productId", "normalizedSerialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SerialNumber_tenantId_imei1Normalized_key" ON "SerialNumber"("tenantId", "imei1Normalized");

-- CreateIndex
CREATE UNIQUE INDEX "SerialNumber_tenantId_imei2Normalized_key" ON "SerialNumber"("tenantId", "imei2Normalized");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_legalEntityId_branchId_warehouseId_status_idx" ON "StockAllocation"("tenantId", "legalEntityId", "branchId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_warehouseId_productId_productVariantId_idx" ON "StockAllocation"("tenantId", "warehouseId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_warehouseId_storageLocationId_storageBinId_idx" ON "StockAllocation"("tenantId", "warehouseId", "storageLocationId", "storageBinId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_productId_productVariantId_status_idx" ON "StockAllocation"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_lotId_status_idx" ON "StockAllocation"("tenantId", "lotId", "status");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_serialNumberId_status_idx" ON "StockAllocation"("tenantId", "serialNumberId", "status");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_stockMovementId_idx" ON "StockAllocation"("tenantId", "stockMovementId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_salesInvoiceLineId_idx" ON "StockAllocation"("tenantId", "salesInvoiceLineId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_stockTransferLineId_idx" ON "StockAllocation"("tenantId", "stockTransferLineId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_sourceType_sourceDocumentId_idx" ON "StockAllocation"("tenantId", "sourceType", "sourceDocumentId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_sourceDocumentId_sourceLineKey_idx" ON "StockAllocation"("tenantId", "sourceDocumentId", "sourceLineKey");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_sourceEventId_idx" ON "StockAllocation"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_strategy_status_idx" ON "StockAllocation"("tenantId", "strategy", "status");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_status_expiresAt_idx" ON "StockAllocation"("tenantId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_status_allocatedAt_idx" ON "StockAllocation"("tenantId", "status", "allocatedAt");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_correlationId_idx" ON "StockAllocation"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "StockAllocation_tenantId_originDeviceId_idx" ON "StockAllocation"("tenantId", "originDeviceId");

-- CreateIndex
CREATE INDEX "StockAllocation_createdById_idx" ON "StockAllocation"("createdById");

-- CreateIndex
CREATE INDEX "StockAllocation_updatedById_idx" ON "StockAllocation"("updatedById");

-- CreateIndex
CREATE UNIQUE INDEX "StockAllocation_tenantId_id_key" ON "StockAllocation"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockAllocation_tenantId_branchId_allocationKey_key" ON "StockAllocation"("tenantId", "branchId", "allocationKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockAllocation_tenantId_branchId_sourceEventId_allocationKey_key" ON "StockAllocation"("tenantId", "branchId", "sourceEventId", "allocationKey");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_legalEntityId_status_idx" ON "StockTransfer"("tenantId", "legalEntityId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_legalEntityId_fromBranchId_status_idx" ON "StockTransfer"("tenantId", "legalEntityId", "fromBranchId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_legalEntityId_toBranchId_status_idx" ON "StockTransfer"("tenantId", "legalEntityId", "toBranchId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_fromWarehouseId_status_idx" ON "StockTransfer"("tenantId", "fromWarehouseId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_toWarehouseId_status_idx" ON "StockTransfer"("tenantId", "toWarehouseId", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_type_status_idx" ON "StockTransfer"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_status_requestedAt_idx" ON "StockTransfer"("tenantId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_status_plannedShipAt_idx" ON "StockTransfer"("tenantId", "status", "plannedShipAt");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_status_plannedReceiveAt_idx" ON "StockTransfer"("tenantId", "status", "plannedReceiveAt");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_sourceEventId_idx" ON "StockTransfer"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_correlationId_idx" ON "StockTransfer"("tenantId", "correlationId");

-- CreateIndex
CREATE INDEX "StockTransfer_tenantId_lastSyncedAt_idx" ON "StockTransfer"("tenantId", "lastSyncedAt");

-- CreateIndex
CREATE INDEX "StockTransfer_requestedById_idx" ON "StockTransfer"("requestedById");

-- CreateIndex
CREATE INDEX "StockTransfer_approvedById_idx" ON "StockTransfer"("approvedById");

-- CreateIndex
CREATE INDEX "StockTransfer_createdById_idx" ON "StockTransfer"("createdById");

-- CreateIndex
CREATE INDEX "StockTransfer_updatedById_idx" ON "StockTransfer"("updatedById");

-- CreateIndex
CREATE INDEX "StockTransfer_originDeviceId_idx" ON "StockTransfer"("originDeviceId");

-- CreateIndex
CREATE INDEX "StockTransfer_closedAt_idx" ON "StockTransfer"("closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_tenantId_id_key" ON "StockTransfer"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_tenantId_legalEntityId_id_key" ON "StockTransfer"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_tenantId_legalEntityId_fromBranchId_fromWarehouseId_id_key" ON "StockTransfer"("tenantId", "legalEntityId", "fromBranchId", "fromWarehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_tenantId_legalEntityId_toBranchId_toWarehouseId_id_key" ON "StockTransfer"("tenantId", "legalEntityId", "toBranchId", "toWarehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_tenantId_legalEntityId_fromBranchId_transferCode_key" ON "StockTransfer"("tenantId", "legalEntityId", "fromBranchId", "transferCode");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_tenantId_fromBranchId_idempotencyKey_key" ON "StockTransfer"("tenantId", "fromBranchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_legalEntityId_stockTransferId_status_idx" ON "StockTransferLine"("tenantId", "legalEntityId", "stockTransferId", "status");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_productId_productVariantId_idx" ON "StockTransferLine"("tenantId", "productId", "productVariantId");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_productId_status_idx" ON "StockTransferLine"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_unitId_idx" ON "StockTransferLine"("tenantId", "unitId");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_sourceLotId_idx" ON "StockTransferLine"("tenantId", "sourceLotId");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_requestedSerialNumberId_idx" ON "StockTransferLine"("tenantId", "requestedSerialNumberId");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_stockTransferId_approvedAt_idx" ON "StockTransferLine"("tenantId", "stockTransferId", "approvedAt");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_stockTransferId_lastShippedAt_idx" ON "StockTransferLine"("tenantId", "stockTransferId", "lastShippedAt");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_stockTransferId_lastReceivedAt_idx" ON "StockTransferLine"("tenantId", "stockTransferId", "lastReceivedAt");

-- CreateIndex
CREATE INDEX "StockTransferLine_tenantId_sourceEventId_idx" ON "StockTransferLine"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockTransferLine_createdById_idx" ON "StockTransferLine"("createdById");

-- CreateIndex
CREATE INDEX "StockTransferLine_updatedById_idx" ON "StockTransferLine"("updatedById");

-- CreateIndex
CREATE INDEX "StockTransferLine_originDeviceId_idx" ON "StockTransferLine"("originDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferLine_tenantId_id_key" ON "StockTransferLine"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferLine_tenantId_legalEntityId_stockTransferId_id_key" ON "StockTransferLine"("tenantId", "legalEntityId", "stockTransferId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferLine_tenantId_stockTransferId_lineKey_key" ON "StockTransferLine"("tenantId", "stockTransferId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferLine_tenantId_stockTransferId_lineNumber_key" ON "StockTransferLine"("tenantId", "stockTransferId", "lineNumber");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferShipment_eventId_key" ON "StockTransferShipment"("eventId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_legalEntityId_branchId_warehouseId_status_idx" ON "StockTransferShipment"("tenantId", "legalEntityId", "branchId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_stockTransferId_status_idx" ON "StockTransferShipment"("tenantId", "stockTransferId", "status");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_stockTransferId_stockTransferLineId_idx" ON "StockTransferShipment"("tenantId", "stockTransferId", "stockTransferLineId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_shipmentGroupKey_status_idx" ON "StockTransferShipment"("tenantId", "shipmentGroupKey", "status");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_sourceEventId_idx" ON "StockTransferShipment"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_sourceStockMovementId_idx" ON "StockTransferShipment"("tenantId", "sourceStockMovementId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_sourceStockMovementEventId_idx" ON "StockTransferShipment"("tenantId", "sourceStockMovementEventId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_lotId_idx" ON "StockTransferShipment"("tenantId", "lotId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_serialNumberId_idx" ON "StockTransferShipment"("tenantId", "serialNumberId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_trackingNumber_idx" ON "StockTransferShipment"("tenantId", "trackingNumber");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_status_shippedAt_idx" ON "StockTransferShipment"("tenantId", "status", "shippedAt");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_status_expectedArrivalAt_idx" ON "StockTransferShipment"("tenantId", "status", "expectedArrivalAt");

-- CreateIndex
CREATE INDEX "StockTransferShipment_tenantId_status_deliveredAt_idx" ON "StockTransferShipment"("tenantId", "status", "deliveredAt");

-- CreateIndex
CREATE INDEX "StockTransferShipment_originDeviceId_idx" ON "StockTransferShipment"("originDeviceId");

-- CreateIndex
CREATE INDEX "StockTransferShipment_shippedById_idx" ON "StockTransferShipment"("shippedById");

-- CreateIndex
CREATE INDEX "StockTransferShipment_createdById_idx" ON "StockTransferShipment"("createdById");

-- CreateIndex
CREATE INDEX "StockTransferShipment_updatedById_idx" ON "StockTransferShipment"("updatedById");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferShipment_tenantId_id_key" ON "StockTransferShipment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferShipment_tenantId_legalEntityId_stockTransferId_stockTransferLineId_id_key" ON "StockTransferShipment"("tenantId", "legalEntityId", "stockTransferId", "stockTransferLineId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferShipment_tenantId_stockTransferId_shipmentGroupKey_stockTransferLineId_shipmentLineKey_key" ON "StockTransferShipment"("tenantId", "stockTransferId", "shipmentGroupKey", "stockTransferLineId", "shipmentLineKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferShipment_tenantId_branchId_idempotencyKey_key" ON "StockTransferShipment"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferReceipt_eventId_key" ON "StockTransferReceipt"("eventId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_legalEntityId_branchId_warehouseId_status_idx" ON "StockTransferReceipt"("tenantId", "legalEntityId", "branchId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_stockTransferId_status_idx" ON "StockTransferReceipt"("tenantId", "stockTransferId", "status");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_stockTransferId_stockTransferLineId_idx" ON "StockTransferReceipt"("tenantId", "stockTransferId", "stockTransferLineId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_sourceShipmentId_idx" ON "StockTransferReceipt"("tenantId", "sourceShipmentId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_sourceShipmentEventId_idx" ON "StockTransferReceipt"("tenantId", "sourceShipmentEventId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_receiptGroupKey_status_idx" ON "StockTransferReceipt"("tenantId", "receiptGroupKey", "status");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_sourceEventId_idx" ON "StockTransferReceipt"("tenantId", "sourceEventId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_destinationStockMovementId_idx" ON "StockTransferReceipt"("tenantId", "destinationStockMovementId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_destinationStockMovementEventId_idx" ON "StockTransferReceipt"("tenantId", "destinationStockMovementEventId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_lotId_idx" ON "StockTransferReceipt"("tenantId", "lotId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_serialNumberId_idx" ON "StockTransferReceipt"("tenantId", "serialNumberId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_status_physicallyReceivedAt_idx" ON "StockTransferReceipt"("tenantId", "status", "physicallyReceivedAt");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_status_postedAt_idx" ON "StockTransferReceipt"("tenantId", "status", "postedAt");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_tenantId_qualityInspectionRequired_qualityInspectionPassed_idx" ON "StockTransferReceipt"("tenantId", "qualityInspectionRequired", "qualityInspectionPassed");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_originDeviceId_idx" ON "StockTransferReceipt"("originDeviceId");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_receivedById_idx" ON "StockTransferReceipt"("receivedById");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_approvedById_idx" ON "StockTransferReceipt"("approvedById");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_postedById_idx" ON "StockTransferReceipt"("postedById");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_createdById_idx" ON "StockTransferReceipt"("createdById");

-- CreateIndex
CREATE INDEX "StockTransferReceipt_updatedById_idx" ON "StockTransferReceipt"("updatedById");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferReceipt_tenantId_id_key" ON "StockTransferReceipt"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferReceipt_tenantId_stockTransferId_receiptGroupKey_stockTransferLineId_receiptLineKey_key" ON "StockTransferReceipt"("tenantId", "stockTransferId", "receiptGroupKey", "stockTransferLineId", "receiptLineKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransferReceipt_tenantId_branchId_idempotencyKey_key" ON "StockTransferReceipt"("tenantId", "branchId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Unit_tenantId_status_idx" ON "Unit"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Unit_tenantId_dimension_status_idx" ON "Unit"("tenantId", "dimension", "status");

-- CreateIndex
CREATE INDEX "Unit_ownerKey_status_name_idx" ON "Unit"("ownerKey", "status", "name");

-- CreateIndex
CREATE INDEX "Unit_ownerKey_normalizedName_idx" ON "Unit"("ownerKey", "normalizedName");

-- CreateIndex
CREATE INDEX "Unit_dimension_system_status_idx" ON "Unit"("dimension", "system", "status");

-- CreateIndex
CREATE INDEX "Unit_isStandard_status_idx" ON "Unit"("isStandard", "status");

-- CreateIndex
CREATE INDEX "Unit_isoCode_idx" ON "Unit"("isoCode");

-- CreateIndex
CREATE INDEX "Unit_sortOrder_idx" ON "Unit"("sortOrder");

-- CreateIndex
CREATE INDEX "Unit_createdById_idx" ON "Unit"("createdById");

-- CreateIndex
CREATE INDEX "Unit_updatedById_idx" ON "Unit"("updatedById");

-- CreateIndex
CREATE INDEX "Unit_originDeviceId_idx" ON "Unit"("originDeviceId");

-- CreateIndex
CREATE INDEX "Unit_archivedAt_idx" ON "Unit"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_ownerKey_id_key" ON "Unit"("ownerKey", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_ownerKey_code_key" ON "Unit"("ownerKey", "code");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_status_idx" ON "ProductUnit"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_productVariantId_status_idx" ON "ProductUnit"("tenantId", "productId", "productVariantId", "status");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_targetKey_idx" ON "ProductUnit"("tenantId", "productId", "targetKey");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isBaseUnit_idx" ON "ProductUnit"("tenantId", "productId", "isBaseUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isStockUnit_idx" ON "ProductUnit"("tenantId", "productId", "isStockUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isSalesUnit_idx" ON "ProductUnit"("tenantId", "productId", "isSalesUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isPurchaseUnit_idx" ON "ProductUnit"("tenantId", "productId", "isPurchaseUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isDefaultSalesUnit_idx" ON "ProductUnit"("tenantId", "productId", "isDefaultSalesUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isDefaultPurchaseUnit_idx" ON "ProductUnit"("tenantId", "productId", "isDefaultPurchaseUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_productId_isDefaultStockUnit_idx" ON "ProductUnit"("tenantId", "productId", "isDefaultStockUnit");

-- CreateIndex
CREATE INDEX "ProductUnit_unitOwnerKey_unitId_idx" ON "ProductUnit"("unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "ProductUnit_tenantId_status_updatedAt_idx" ON "ProductUnit"("tenantId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "ProductUnit_createdById_idx" ON "ProductUnit"("createdById");

-- CreateIndex
CREATE INDEX "ProductUnit_updatedById_idx" ON "ProductUnit"("updatedById");

-- CreateIndex
CREATE INDEX "ProductUnit_originDeviceId_idx" ON "ProductUnit"("originDeviceId");

-- CreateIndex
CREATE INDEX "ProductUnit_archivedAt_idx" ON "ProductUnit"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductUnit_tenantId_id_key" ON "ProductUnit"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductUnit_tenantId_productId_id_key" ON "ProductUnit"("tenantId", "productId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductUnit_tenantId_productId_targetKey_unitOwnerKey_unitId_key" ON "ProductUnit"("tenantId", "productId", "targetKey", "unitOwnerKey", "unitId");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_productId_status_idx" ON "UnitConversion"("tenantId", "productId", "status");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_productId_scopeKey_status_idx" ON "UnitConversion"("tenantId", "productId", "scopeKey", "status");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_productId_fromUnitId_status_idx" ON "UnitConversion"("tenantId", "productId", "fromUnitId", "status");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_productId_toUnitId_status_idx" ON "UnitConversion"("tenantId", "productId", "toUnitId", "status");

-- CreateIndex
CREATE INDEX "UnitConversion_fromUnitOwnerKey_fromUnitId_idx" ON "UnitConversion"("fromUnitOwnerKey", "fromUnitId");

-- CreateIndex
CREATE INDEX "UnitConversion_toUnitOwnerKey_toUnitId_idx" ON "UnitConversion"("toUnitOwnerKey", "toUnitId");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_productId_conversionCode_idx" ON "UnitConversion"("tenantId", "productId", "conversionCode");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_status_effectiveFrom_idx" ON "UnitConversion"("tenantId", "status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_status_effectiveUntil_idx" ON "UnitConversion"("tenantId", "status", "effectiveUntil");

-- CreateIndex
CREATE INDEX "UnitConversion_tenantId_source_status_idx" ON "UnitConversion"("tenantId", "source", "status");

-- CreateIndex
CREATE INDEX "UnitConversion_approvedById_idx" ON "UnitConversion"("approvedById");

-- CreateIndex
CREATE INDEX "UnitConversion_createdById_idx" ON "UnitConversion"("createdById");

-- CreateIndex
CREATE INDEX "UnitConversion_updatedById_idx" ON "UnitConversion"("updatedById");

-- CreateIndex
CREATE INDEX "UnitConversion_originDeviceId_idx" ON "UnitConversion"("originDeviceId");

-- CreateIndex
CREATE INDEX "UnitConversion_archivedAt_idx" ON "UnitConversion"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UnitConversion_tenantId_id_key" ON "UnitConversion"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "UnitConversion_tenantId_productId_scopeKey_fromUnitOwnerKey_fromUnitId_toUnitOwnerKey_toUnitId_effectiveFrom_key" ON "UnitConversion"("tenantId", "productId", "scopeKey", "fromUnitOwnerKey", "fromUnitId", "toUnitOwnerKey", "toUnitId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");

-- CreateIndex
CREATE INDEX "UserProfile_status_visibility_idx" ON "UserProfile"("status", "visibility");

-- CreateIndex
CREATE INDEX "UserProfile_displayName_idx" ON "UserProfile"("displayName");

-- CreateIndex
CREATE INDEX "UserProfile_avatarMediaAssetId_idx" ON "UserProfile"("avatarMediaAssetId");

-- CreateIndex
CREATE INDEX "UserProfile_updatedAt_idx" ON "UserProfile"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_id_key" ON "UserProfile"("userId", "id");

-- CreateIndex
CREATE INDEX "UserAddress_userProfileId_status_idx" ON "UserAddress"("userProfileId", "status");

-- CreateIndex
CREATE INDEX "UserAddress_userProfileId_addressType_idx" ON "UserAddress"("userProfileId", "addressType");

-- CreateIndex
CREATE INDEX "UserAddress_userProfileId_isDefault_idx" ON "UserAddress"("userProfileId", "isDefault");

-- CreateIndex
CREATE INDEX "UserAddress_userProfileId_sortOrder_idx" ON "UserAddress"("userProfileId", "sortOrder");

-- CreateIndex
CREATE INDEX "UserAddress_countryCode_province_city_idx" ON "UserAddress"("countryCode", "province", "city");

-- CreateIndex
CREATE INDEX "UserAddress_archivedAt_idx" ON "UserAddress"("archivedAt");

-- CreateIndex
CREATE INDEX "UserContactMethod_userProfileId_status_idx" ON "UserContactMethod"("userProfileId", "status");

-- CreateIndex
CREATE INDEX "UserContactMethod_userProfileId_contactType_isPrimary_idx" ON "UserContactMethod"("userProfileId", "contactType", "isPrimary");

-- CreateIndex
CREATE INDEX "UserContactMethod_userProfileId_isPreferred_idx" ON "UserContactMethod"("userProfileId", "isPreferred");

-- CreateIndex
CREATE INDEX "UserContactMethod_verificationStatus_verificationExpiresAt_idx" ON "UserContactMethod"("verificationStatus", "verificationExpiresAt");

-- CreateIndex
CREATE INDEX "UserContactMethod_archivedAt_idx" ON "UserContactMethod"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserContactMethod_userProfileId_contactType_normalizedValue_key" ON "UserContactMethod"("userProfileId", "contactType", "normalizedValue");

-- CreateIndex
CREATE INDEX "UserSocialLink_userProfileId_status_idx" ON "UserSocialLink"("userProfileId", "status");

-- CreateIndex
CREATE INDEX "UserSocialLink_userProfileId_platformKey_idx" ON "UserSocialLink"("userProfileId", "platformKey");

-- CreateIndex
CREATE INDEX "UserSocialLink_userProfileId_isFeatured_sortOrder_idx" ON "UserSocialLink"("userProfileId", "isFeatured", "sortOrder");

-- CreateIndex
CREATE INDEX "UserSocialLink_normalizedUrl_idx" ON "UserSocialLink"("normalizedUrl");

-- CreateIndex
CREATE INDEX "UserSocialLink_archivedAt_idx" ON "UserSocialLink"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserSocialLink_userProfileId_platformKey_profileUrl_key" ON "UserSocialLink"("userProfileId", "platformKey", "profileUrl");

-- CreateIndex
CREATE INDEX "UserProfilePhotoHistory_userId_changedAt_idx" ON "UserProfilePhotoHistory"("userId", "changedAt");

-- CreateIndex
CREATE INDEX "UserProfilePhotoHistory_userProfileId_changedAt_idx" ON "UserProfilePhotoHistory"("userProfileId", "changedAt");

-- CreateIndex
CREATE INDEX "UserProfilePhotoHistory_mediaAssetId_idx" ON "UserProfilePhotoHistory"("mediaAssetId");

-- CreateIndex
CREATE INDEX "UserProfilePhotoHistory_changeType_changedAt_idx" ON "UserProfilePhotoHistory"("changeType", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfilePhotoHistory_userProfileId_photoRevision_key" ON "UserProfilePhotoHistory"("userProfileId", "photoRevision");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_legalEntityId_branchId_status_idx" ON "Warehouse"("tenantId", "legalEntityId", "branchId", "status");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_legalEntityId_branchId_type_idx" ON "Warehouse"("tenantId", "legalEntityId", "branchId", "type");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_legalEntityId_branchId_isDefault_idx" ON "Warehouse"("tenantId", "legalEntityId", "branchId", "isDefault");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_legalEntityId_branchId_sortOrder_idx" ON "Warehouse"("tenantId", "legalEntityId", "branchId", "sortOrder");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_status_name_idx" ON "Warehouse"("tenantId", "status", "name");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_normalizedName_idx" ON "Warehouse"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_type_status_idx" ON "Warehouse"("tenantId", "type", "status");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_isQuarantineWarehouse_idx" ON "Warehouse"("tenantId", "isQuarantineWarehouse");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_isVirtualWarehouse_idx" ON "Warehouse"("tenantId", "isVirtualWarehouse");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_sourceKey_externalReference_idx" ON "Warehouse"("tenantId", "sourceKey", "externalReference");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_lastStockCountAt_idx" ON "Warehouse"("tenantId", "lastStockCountAt");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_lastReconciledAt_idx" ON "Warehouse"("tenantId", "lastReconciledAt");

-- CreateIndex
CREATE INDEX "Warehouse_tenantId_lastActivityAt_idx" ON "Warehouse"("tenantId", "lastActivityAt");

-- CreateIndex
CREATE INDEX "Warehouse_createdById_idx" ON "Warehouse"("createdById");

-- CreateIndex
CREATE INDEX "Warehouse_updatedById_idx" ON "Warehouse"("updatedById");

-- CreateIndex
CREATE INDEX "Warehouse_originDeviceId_idx" ON "Warehouse"("originDeviceId");

-- CreateIndex
CREATE INDEX "Warehouse_archivedAt_idx" ON "Warehouse"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_tenantId_id_key" ON "Warehouse"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_tenantId_legalEntityId_id_key" ON "Warehouse"("tenantId", "legalEntityId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_tenantId_legalEntityId_branchId_id_key" ON "Warehouse"("tenantId", "legalEntityId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_tenantId_legalEntityId_branchId_code_key" ON "Warehouse"("tenantId", "legalEntityId", "branchId", "code");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_legalEntityId_branchId_warehouseId_status_idx" ON "StorageLocation"("tenantId", "legalEntityId", "branchId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_legalEntityId_branchId_warehouseId_type_idx" ON "StorageLocation"("tenantId", "legalEntityId", "branchId", "warehouseId", "type");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_isDefault_idx" ON "StorageLocation"("tenantId", "warehouseId", "isDefault");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_zoneCode_idx" ON "StorageLocation"("tenantId", "warehouseId", "zoneCode");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_aisleCode_idx" ON "StorageLocation"("tenantId", "warehouseId", "aisleCode");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_rackCode_idx" ON "StorageLocation"("tenantId", "warehouseId", "rackCode");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_locationPath_idx" ON "StorageLocation"("tenantId", "warehouseId", "locationPath");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_isQuarantineLocation_idx" ON "StorageLocation"("tenantId", "warehouseId", "isQuarantineLocation");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_hasBins_idx" ON "StorageLocation"("tenantId", "warehouseId", "hasBins");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_warehouseId_sortOrder_idx" ON "StorageLocation"("tenantId", "warehouseId", "sortOrder");

-- CreateIndex
CREATE INDEX "StorageLocation_tenantId_status_lastStockCountAt_idx" ON "StorageLocation"("tenantId", "status", "lastStockCountAt");

-- CreateIndex
CREATE INDEX "StorageLocation_createdById_idx" ON "StorageLocation"("createdById");

-- CreateIndex
CREATE INDEX "StorageLocation_updatedById_idx" ON "StorageLocation"("updatedById");

-- CreateIndex
CREATE INDEX "StorageLocation_originDeviceId_idx" ON "StorageLocation"("originDeviceId");

-- CreateIndex
CREATE INDEX "StorageLocation_archivedAt_idx" ON "StorageLocation"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StorageLocation_tenantId_id_key" ON "StorageLocation"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StorageLocation_tenantId_legalEntityId_branchId_warehouseId_id_key" ON "StorageLocation"("tenantId", "legalEntityId", "branchId", "warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StorageLocation_tenantId_legalEntityId_branchId_warehouseId_code_key" ON "StorageLocation"("tenantId", "legalEntityId", "branchId", "warehouseId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "StorageLocation_tenantId_legalEntityId_branchId_warehouseId_barcodeNormalized_key" ON "StorageLocation"("tenantId", "legalEntityId", "branchId", "warehouseId", "barcodeNormalized");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_status_idx" ON "StorageBin"("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "status");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_warehouseId_storageLocationId_type_idx" ON "StorageBin"("tenantId", "warehouseId", "storageLocationId", "type");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_warehouseId_storageLocationId_isDefault_idx" ON "StorageBin"("tenantId", "warehouseId", "storageLocationId", "isDefault");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_warehouseId_storageLocationId_sortOrder_idx" ON "StorageBin"("tenantId", "warehouseId", "storageLocationId", "sortOrder");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_warehouseId_status_idx" ON "StorageBin"("tenantId", "warehouseId", "status");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_warehouseId_type_status_idx" ON "StorageBin"("tenantId", "warehouseId", "type", "status");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_warehouseId_isQuarantineBin_idx" ON "StorageBin"("tenantId", "warehouseId", "isQuarantineBin");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_storageLocationId_shelfLevel_positionIndex_idx" ON "StorageBin"("tenantId", "storageLocationId", "shelfLevel", "positionIndex");

-- CreateIndex
CREATE INDEX "StorageBin_tenantId_status_lastStockCountAt_idx" ON "StorageBin"("tenantId", "status", "lastStockCountAt");

-- CreateIndex
CREATE INDEX "StorageBin_createdById_idx" ON "StorageBin"("createdById");

-- CreateIndex
CREATE INDEX "StorageBin_updatedById_idx" ON "StorageBin"("updatedById");

-- CreateIndex
CREATE INDEX "StorageBin_originDeviceId_idx" ON "StorageBin"("originDeviceId");

-- CreateIndex
CREATE INDEX "StorageBin_archivedAt_idx" ON "StorageBin"("archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBin_tenantId_id_key" ON "StorageBin"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBin_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_id_key" ON "StorageBin"("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBin_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_code_key" ON "StorageBin"("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBin_tenantId_legalEntityId_branchId_warehouseId_storageLocationId_barcodeNormalized_key" ON "StorageBin"("tenantId", "legalEntityId", "branchId", "warehouseId", "storageLocationId", "barcodeNormalized");
