-- Nullable fields preserve historical documents.
ALTER TABLE "SalesOrderLine" ADD COLUMN "warehouseId" TEXT REFERENCES "Warehouse" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "SalesOrderLine_warehouseId_idx" ON "SalesOrderLine"("warehouseId");
ALTER TABLE "SalesOrderLine" ADD COLUMN "priceListIdSnapshot" TEXT;
ALTER TABLE "SalesOrderLine" ADD COLUMN "priceSelectionMode" TEXT;
ALTER TABLE "PurchaseOrderLine" ADD COLUMN "warehouseId" TEXT REFERENCES "Warehouse" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "PurchaseOrderLine_warehouseId_idx" ON "PurchaseOrderLine"("warehouseId");
ALTER TABLE "PurchaseOrderLine" ADD COLUMN "priceListIdSnapshot" TEXT;
ALTER TABLE "PurchaseOrderLine" ADD COLUMN "priceSelectionMode" TEXT;
ALTER TABLE "PurchaseOrderLine" ADD COLUMN "priceListItemIdSnapshot" TEXT;
ALTER TABLE "SalesInvoiceLine" ADD COLUMN "priceListIdSnapshot" TEXT;
ALTER TABLE "SalesInvoiceLine" ADD COLUMN "priceSelectionMode" TEXT;
ALTER TABLE "PurchaseInvoiceLine" ADD COLUMN "priceListIdSnapshot" TEXT;
ALTER TABLE "PurchaseInvoiceLine" ADD COLUMN "priceSelectionMode" TEXT;
ALTER TABLE "PurchaseInvoiceLine" ADD COLUMN "priceListItemIdSnapshot" TEXT;
