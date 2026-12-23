// src\main\modules\accounting\accounting.sources.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { AccountingSourceType } from '../../../shared/contracts/accounting/accounting-source-readiness'

import { verifyPartyOpening } from '../parties/parties.opening.integrity'

export interface SourceEvidence {
  readonly status: string
  readonly version: number
  readonly postedAt: Date | null
  readonly postedById: string | null
  readonly requiresApproval: boolean
  readonly approvalReference: string | null
  readonly amountMinor?: bigint
  readonly settlementStatus?: string
}
export interface SourceScope {
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
}
export async function readAccountingSource(tx: Prisma.TransactionClient, scope: SourceScope,
  sourceType: AccountingSourceType, id: string): Promise<SourceEvidence | null> {
  const where = { ...scope, id }
  const select = { status: true, version: true, postedAt: true,
    postedById: true, requiresApproval: true, approvalReference: true } as const
  switch (sourceType) {
    case 'PARTY_OPENING': {
      const row=await tx.partyOpening.findFirst({where,include:{journal:{select:{approvalReference:true}}}})
      if(!row)return null
      await verifyPartyOpening(tx,row)
      return {status:'POSTED',version:row.version,postedAt:row.postedAt,postedById:row.createdById,requiresApproval:true,approvalReference:row.journal.approvalReference,amountMinor:row.amountMinor}
    }
    case 'SALES_INVOICE': return tx.salesInvoice.findFirst({ where, select })
    case 'SALES_RETURN': return tx.salesReturn.findFirst({ where, select })
    case 'PURCHASE_INVOICE': return tx.purchaseInvoice.findFirst({ where, select })
    case 'PURCHASE_RETURN': return tx.purchaseReturn.findFirst({ where, select })
    case 'PAYMENT': return tx.payment.findFirst({ where, select: { ...select,
      amountMinor: true, settlementStatus: true } })
    case 'REFUND': return tx.refund.findFirst({ where, select: { ...select, amountMinor: true } })
  }
}
