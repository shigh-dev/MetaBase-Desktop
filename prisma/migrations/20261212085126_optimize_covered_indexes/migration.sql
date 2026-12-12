-- DropIndex
DROP INDEX "ApprovalDecision_tenantId_originDeviceId_idx";

-- DropIndex
DROP INDEX "ApprovalRequest_tenantId_resourceType_resourceId_idx";

-- DropIndex
DROP INDEX "AuditEvent_tenantId_resourceType_resourceId_idx";

-- DropIndex
DROP INDEX "DocumentAttachment_tenantId_documentType_documentId_idx";

-- DropIndex
DROP INDEX "ExchangeRate_tenantId_legalEntityId_baseCurrencyCode_quoteCurrencyCode_effectiveFrom_idx";

-- DropIndex
DROP INDEX "FieldChangeEvent_tenantId_resourceType_resourceId_idx";

-- DropIndex
DROP INDEX "FieldChangeEvent_tenantId_auditEventId_idx";

-- DropIndex
DROP INDEX "GoodsReceiptLine_tenantId_legalEntityId_branchId_warehouseId_goodsReceiptId_idx";

-- DropIndex
DROP INDEX "JournalLine_tenantId_legalEntityId_journalEntryId_idx";

-- DropIndex
DROP INDEX "MediaAsset_tenantId_legalEntityId_idx";

-- DropIndex
DROP INDEX "NotificationPreference_tenantId_userId_idx";

-- DropIndex
DROP INDEX "PartyContact_tenantId_partyId_contactType_idx";

-- DropIndex
DROP INDEX "PrintJob_tenantId_documentType_documentId_idx";

-- DropIndex
DROP INDEX "ProductUnit_tenantId_productId_targetKey_idx";

-- DropIndex
DROP INDEX "SalesInvoiceCurrencyTotal_tenantId_currencyCode_idx";

-- DropIndex
DROP INDEX "SyncConflict_tenantId_aggregateType_aggregateId_idx";

-- DropIndex
DROP INDEX "SyncCursor_tenantId_peerId_direction_idx";

-- DropIndex
DROP INDEX "SyncInbox_tenantId_aggregateType_aggregateId_idx";

-- DropIndex
DROP INDEX "SyncOutbox_tenantId_aggregateType_aggregateId_aggregateVersion_idx";

-- DropIndex
DROP INDEX "SyncOutbox_tenantId_aggregateType_aggregateId_idx";

-- DropIndex
DROP INDEX "UserDashboardLayout_userId_workspaceKey_dashboardKey_idx";

-- DropIndex
DROP INDEX "UserSocialLink_userProfileId_platformKey_idx";
