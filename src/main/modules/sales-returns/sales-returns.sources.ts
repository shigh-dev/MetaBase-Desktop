// src/main/modules/sales-returns/sales-returns.sources.ts
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesReturn } from './sales-returns.access'
import { verifySalesScope, verifySalesCustomer } from '../sales/sales.orders.eligibility'
import { verifyPostedSalesJournal } from '../sales/sales.invoices.posting'
import { isSalesReturnSourceQuery, isSalesReturnSourceId, remainingReturnQuantity } from '../../../shared/contracts/sales/sales-returns/sales-return-sources'
import type { SalesReturnSourceQuery, SalesReturnSourceId, SalesReturnSourcePage, SalesReturnSourceDetail } from '../../../shared/contracts/sales/sales-returns/sales-return-sources'

export const salesReturnSourcesService = {
  async list(context: RpcContext, q: SalesReturnSourceQuery): Promise<SalesReturnSourcePage> {
    if (!isSalesReturnSourceQuery(q)) throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorizeSalesReturn(context,q,false), db=await connectDatabase()
    return db.$transaction(async tx=>{
      await verifySalesScope(tx,actor,q.legalEntityId,q.branchId)
      const search=q.search.trim()
      const where={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,status:'POSTED' as const,postedAt:{not:null},source:'DELIVERY_NOTE' as const,
        ...(search?{OR:[{invoiceCode:{contains:search}},{customerNameSnapshot:{contains:search}}]}:{})}
      const [rows,total]=await Promise.all([tx.salesInvoice.findMany({where,select:{id:true,invoiceCode:true,customerNameSnapshot:true,postedAt:true},orderBy:[{postedAt:'desc'},{id:'desc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),tx.salesInvoice.count({where})])
      return {legalEntityId:q.legalEntityId,branchId:q.branchId,page:q.page,pageSize:q.pageSize,total,items:rows.map(row=>{
        if(!row.postedAt)throw new RpcFault('CONFLICT')
        return {id:row.id,invoiceCode:row.invoiceCode,customerName:row.customerNameSnapshot,postedAt:row.postedAt.toISOString()}
      })}
    })
  },
  async get(context: RpcContext,q: SalesReturnSourceId): Promise<SalesReturnSourceDetail> {
    if(!isSalesReturnSourceId(q))throw new RpcFault('INVALID_PAYLOAD')
    const actor=await authorizeSalesReturn(context,q,false),db=await connectDatabase()
    return db.$transaction(async tx=>{
      await verifySalesScope(tx,actor,q.legalEntityId,q.branchId)
      const scope={tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
      const invoice=await tx.salesInvoice.findFirst({where:{...scope,id:q.invoiceId,status:'POSTED'},include:{lines:true,currencyTotals:true}})
      if(!invoice||!invoice.customerPartyId||!invoice.postedAt||invoice.lines.length<1||invoice.lines.length>100||!await verifyPostedSalesJournal(tx,actor,invoice))throw new RpcFault('CONFLICT')
      await verifySalesCustomer(tx,actor,invoice.customerPartyId,true)
      const history=await tx.salesReturnLine.findMany({where:{...scope,originalSalesInvoiceId:invoice.id},select:{originalSalesInvoiceLineId:true,returnedQuantityScaled:true,salesReturn:{select:{status:true}}}})
      const lines=invoice.lines.sort((a,b)=>a.lineNumber-b.lineNumber).map(line=>{
        const previous=history.filter(h=>h.originalSalesInvoiceLineId===line.id)
        const posted=previous.filter(h=>h.salesReturn.status==='POSTED').reduce((sum,h)=>sum+h.returnedQuantityScaled,0n)
        const pending=previous.filter(h=>['DRAFT','PENDING_APPROVAL','APPROVED'].includes(h.salesReturn.status)).reduce((sum,h)=>sum+h.returnedQuantityScaled,0n)
        let remaining:bigint
        try{remaining=remainingReturnQuantity(line.invoicedQuantityScaled,line.returnedQuantityScaled,posted,pending)}catch{throw new RpcFault('CONFLICT')}
        if(!line.isStockItem||line.requiresLotTracking||line.requiresSerialTracking||line.requiresExpiryCheck)remaining=0n
        return {id:line.id,productName:line.productNameSnapshot,unitName:line.unitNameSnapshot??line.unitCodeSnapshot??'',quantityScale:line.quantityScale,remainingQuantityScaled:remaining.toString()}
      })
      return {legalEntityId:q.legalEntityId,branchId:q.branchId,id:invoice.id,invoiceCode:invoice.invoiceCode,customerName:invoice.customerNameSnapshot,postedAt:invoice.postedAt.toISOString(),lines}
    })
  }
}
