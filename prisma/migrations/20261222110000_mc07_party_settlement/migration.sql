-- Add a documented cash loan/advance as an explicit allocation target.
-- Existing invoice and opening allocation records remain untouched.
ALTER TABLE "PaymentAllocation" ADD COLUMN "partyPaymentId" TEXT REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
 CHECK (("partyPaymentId" IS NULL AND "targetType" <> 'PARTY_PAYMENT') OR
        ("partyPaymentId" IS NOT NULL AND "targetType" = 'PARTY_PAYMENT'
          AND "partyAccountId" IS NOT NULL AND "partyOpeningId" IS NULL
          AND "salesInvoiceId" IS NULL AND "purchaseInvoiceId" IS NULL AND "salesReturnId" IS NULL AND "purchaseReturnId" IS NULL
          AND "partyPaymentId" <> "paymentId"));
CREATE INDEX "PaymentAllocation_tenantId_partyPaymentId_status_idx" ON "PaymentAllocation"("tenantId","partyPaymentId","status");
CREATE INDEX "Payment_tenantId_legalEntityId_branchId_partyAccountId_postedAt_idx" ON "Payment"("tenantId","legalEntityId","branchId","partyAccountId","postedAt");
