// src/main/modules/sales-returns/sales-returns.history.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'

type Tx = Prisma.TransactionClient
type InvoiceScope = { tenantId: string; legalEntityId: string; branchId: string; originalSalesInvoiceId: string }

// A draft or retired return contributes no credit only when there is no posting evidence.
// The indirect source-document predicates also catch records without their nullable foreign key.
export async function inspectSalesReturnHistory(tx: Tx, scope: InvoiceScope) {
  const docs = await tx.salesReturn.findMany({
    where: scope,
    select: { id: true, status: true, postedAt: true, postedById: true,
      postedLineCount: true, lastRefundAt: true, lastSettledAt: true, lastReconciledAt: true,
      lines: { where: { OR: [{status: {in: ['POSTED', 'REVERSED']}}, {postedAt: {not: null}}, {reversedAt: {not: null}}] },
        select: { id: true }, take: 1 },
      _count: { select: { stockMovements: true, journalEntries: true, refunds: true, paymentAllocations: true } }
    }, take: 201
  })
  if (docs.length > 200) throw new RpcFault('CONFLICT')
  const inactive = docs.filter(d => d.status !== 'POSTED')
  if (inactive.some(d => d.postedAt || d.postedById || d.postedLineCount !== 0 ||
    d.lastRefundAt || d.lastSettledAt || d.lastReconciledAt || d.lines.length ||
    Object.values(d._count).some(n => n !== 0))) throw new RpcFault('CONFLICT')
  const ids = inactive.map(d => d.id)
  if (ids.length) {
    const {tenantId, legalEntityId, branchId} = scope
    const branch = {tenantId, legalEntityId, branchId}
    const [moves, journals, payments, allocations, audits] = await Promise.all([
      tx.stockMovement.count({where: {...branch, sourceType:'SALES_RETURN', sourceDocumentId:{in:ids}}}),
      tx.journalEntry.count({where: {...branch, sourceType:'SALES_RETURN', sourceDocumentId:{in:ids}}}),
      tx.payment.count({where: {...branch, sourceDocumentType:'SALES_RETURN', sourceDocumentId:{in:ids}}}),
      tx.paymentAllocation.count({where: {...branch, sourceDocumentType:'SALES_RETURN', sourceDocumentId:{in:ids}}}),
      tx.auditEvent.count({where: {...branch, resourceType:'SALES_RETURN', resourceId:{in:ids},
        outcome:'SUCCESS', isFinancialEvent:true, actionCode:{not:'SALES_RETURN_CREATE_DRAFT'}}})
    ])
    if (moves || journals || payments || allocations || audits) throw new RpcFault('CONFLICT')
  }
  const pending = docs.filter(d => !['VOIDED','CANCELLED','POSTED'].includes(d.status))
  const posted = docs.filter(d => d.status==='POSTED')
  if (pending.length > 1 || posted.some(d=>!d.postedAt || !d.postedById)) throw new RpcFault('CONFLICT')
  const ordered=posted.sort((a,b)=>a.postedAt!.getTime()-b.postedAt!.getTime()||a.id.localeCompare(b.id))
  // Never resolve ambiguous historic posting order with a guessed carrying cost.
  if(ordered.some((d,i)=>i>0&&d.postedAt!.getTime()===ordered[i-1].postedAt!.getTime()))throw new RpcFault('CONFLICT')
  return {pending:pending[0]??null,posted:ordered}
}

// Cumulative quantity at the moment this document was posted, immutable for historical proof.
export async function salesReturnPriorQuantities(tx:Tx,scope:InvoiceScope,doc:{id:string;status:string;postedAt:Date|null}){
 const history=await inspectSalesReturnHistory(tx,scope)
 if(doc.status==='POSTED'&&!history.posted.some(p=>p.id===doc.id))throw new RpcFault('CONFLICT')
 const prior=history.posted.filter(p=>p.id!==doc.id&&(doc.status!=='POSTED'||p.postedAt!<doc.postedAt!))
 const quantities=new Map<string,bigint>()
 if(prior.length){
  const lines=await tx.salesReturnLine.findMany({where:{...scope,salesReturnId:{in:prior.map(p=>p.id)}},select:{originalSalesInvoiceLineId:true,returnedQuantityScaled:true,status:true},take:20001})
  if(lines.length>20000||lines.some(l=>l.status!=='POSTED'||l.returnedQuantityScaled<=0n))throw new RpcFault('CONFLICT')
  for(const line of lines)quantities.set(line.originalSalesInvoiceLineId,(quantities.get(line.originalSalesInvoiceLineId)??0n)+line.returnedQuantityScaled)
 }
 return {quantities,history}
}
