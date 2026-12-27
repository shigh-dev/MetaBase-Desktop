CREATE TABLE "TenantUnitVisibility" (
 "tenantId" TEXT NOT NULL,
 "unitId" TEXT NOT NULL,
 "hidden" BOOLEAN NOT NULL DEFAULT true,
 "version" INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY ("tenantId","unitId"),
 CONSTRAINT "TenantUnitVisibility_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT "TenantUnitVisibility_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "TenantUnitVisibility_unitId_idx" ON "TenantUnitVisibility"("unitId");
