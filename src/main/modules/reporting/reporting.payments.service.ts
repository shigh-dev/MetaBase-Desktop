// src\main\modules\reporting\reporting.payments.service.ts
import { authorizePrintReport } from './reporting.print-access'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePayment, PAYMENTS_PERMISSIONS } from '../payments/payments.access'
import { isReportingPaymentsRequest } from '../../../shared/contracts/reporting/report-payments'
import type { ReportingPaymentsRequest, ReportingPaymentsSummary } from '../../../shared/contracts/reporting/report-payments'
import { REPORTING_PERMISSIONS } from './reporting.access'
import { requireReportingActiveScope } from './reporting.scope'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import { partyProofInclude,verifyPartySettlement } from '../payments/payments.party-settlements.integrity'
import { authorizePartyOpening } from '../accounting/accounting.party-opening.setup'
import { reportingWarnings } from './reporting.evidence'

export const reportingPaymentsService = {
  async summary(context: RpcContext, input: ReportingPaymentsRequest, mode: 'online'|'print' = 'online'): Promise<ReportingPaymentsSummary> {
    if (!isReportingPaymentsRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = mode==='print'?await authorizePrintReport(context,input,'PAYMENTS'):await authorizeFeatureOperation(context, REPORTING_PERMISSIONS.PAYMENTS_VIEW, {
      scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId
    })
    if(mode==='online'){
    await authorizePayment(context, PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW,
      input.legalEntityId, input.branchId)
    await authorizePayment(context, PAYMENTS_PERMISSIONS.CASH_VIEW,
      input.legalEntityId, input.branchId)
    }
    let partyAllowed=false
    try {
      const a=await authorizePartyOpening(context,input,false)
      const r=await authorizePayment(context,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,input.legalEntityId,input.branchId)
      const d=await authorizePayment(context,PAYMENTS_PERMISSIONS.DISBURSEMENTS_VIEW,input.legalEntityId,input.branchId)
      partyAllowed=[a,r,d].every(x=>x.tenantId===actor.tenantId&&x.userId===actor.userId&&x.sessionId===actor.sessionId&&x.deviceId===actor.deviceId)
    }catch(e){if(!(e instanceof RpcFault&&e.code==='ACCESS_DENIED'))throw e}
    const db = await connectDatabase()
    return db.$transaction(async tx => {
      await requireReportingActiveScope(tx, actor, input)
      const where = { tenantId: actor.tenantId,
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        paymentDate: { gte: new Date(input.fromInclusive), lt: new Date(input.toExclusive) } }
      const cashMethod = { method: { is: { type: 'CASH' as const } } }
      const [statuses, directions, settlements, missingEvidence, cashTotal, cashPosted] =
        await Promise.all([
          tx.payment.groupBy({ by: ['status'], where, _count: { _all: true } }),
          tx.payment.groupBy({ by: ['direction'], where, _count: { _all: true } }),
          tx.payment.groupBy({ by: ['settlementStatus'], where, _count: { _all: true } }),
          tx.payment.count({ where: { ...where, status: 'POSTED', OR: [
            { postedAt: null }, { postedById: null }
          ] } }),
          tx.payment.count({ where: { ...where, ...cashMethod } }),
          tx.payment.count({ where: { ...where, ...cashMethod, status: 'POSTED' } })
        ])
      const total = statuses.reduce((sum, row) => sum + row._count._all, 0)
      const directionTotal = directions.reduce((sum, row) => sum + row._count._all, 0)
      const settlementTotal = settlements.reduce((sum, row) => sum + row._count._all, 0)
      const postedTotal = statuses.find(row => row.status === 'POSTED')?._count._all ?? 0
      if (![total, directionTotal, settlementTotal, postedTotal, cashTotal, cashPosted]
        .every(Number.isSafeInteger) || total !== directionTotal ||
          total !== settlementTotal || missingEvidence > postedTotal ||
          cashPosted > cashTotal || cashTotal > total) throw new RpcFault('CONFLICT')
      let partySettlementTotals:ReportingPaymentsSummary['partySettlementTotals']=null
      if(partyAllowed){
        try {
          const rows=await tx.payment.findMany({where:{...where,status:'POSTED',source:'SYSTEM',sourceDocumentType:PARTY_SETTLEMENT_SOURCE},include:partyProofInclude,take:501})
          if(rows.length>500)throw new RpcFault('CONFLICT')
          const accounts=await tx.partyAccount.findMany({where:{tenantId:actor.tenantId,legalEntityId:input.legalEntityId,id:{in:rows.flatMap(p=>p.partyAccountId?[p.partyAccountId]:[])}},include:{currency:{select:{minorUnits:true}}}})
          const byId=new Map(accounts.map(a=>[a.id,a]))
          const totals=new Map<string,{currencyCode:string;minorUnits:number;purpose:Awaited<ReturnType<typeof verifyPartySettlement>>['purpose'];direction:'RECEIPT'|'DISBURSEMENT';count:number;amountMinor:bigint}>()
          for(const p of rows){
            const a=p.partyAccountId?byId.get(p.partyAccountId):undefined
            if(!a)throw new RpcFault('CONFLICT')
            const s=await verifyPartySettlement(tx,p,a)
            if(s.minorUnits!==a.currency.minorUnits)throw new RpcFault('CONFLICT')
            const key=[p.currencyCode,s.purpose,p.direction].join(':')
            const row=totals.get(key)??{currencyCode:p.currencyCode,minorUnits:s.minorUnits,purpose:s.purpose,direction:p.direction,count:0,amountMinor:0n}
            row.count++;row.amountMinor+=p.amountMinor;totals.set(key,row)
          }
          partySettlementTotals=[...totals.values()].map(x=>({...x,amountMinor:x.amountMinor.toString()}))
        }catch(e){if(!(e instanceof RpcFault))throw e}
      }
      return {
        partySettlementTotals,
        legalEntityId: input.legalEntityId, branchId: input.branchId,
        fromInclusive: input.fromInclusive, toExclusive: input.toExclusive,
        asOfUtc: new Date().toISOString(), dateBasis: 'PAYMENT_DATE_UTC_INTERVAL_CURRENT_STATUS',
        calculationBasis: 'OPERATIONAL_CURRENT', paymentsTotal: total,
        paymentsByStatus: statuses.map(row => ({ status: row.status, count: row._count._all })),
        paymentsByDirection: directions.map(row => ({ direction: row.direction, count: row._count._all })),
        paymentsBySettlement: settlements.map(row => ({ status: row.settlementStatus, count: row._count._all })),
        postedMissingBasicEvidence: missingEvidence,
        cashMethodPaymentsTotal: cashTotal, cashMethodPaymentsPosted: cashPosted,
        warnings: reportingWarnings(missingEvidence), cashDrawerBalanceVerified: false,
        bankBalanceVerified: false, settlementVerified: false,
        monetaryTotalsVerified: false, auditChainVerified: false,
        financialPostingPerformed: false
      } satisfies ReportingPaymentsSummary
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  }
}
