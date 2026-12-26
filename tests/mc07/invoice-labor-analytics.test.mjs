import {test} from 'node:test'
import assert from 'node:assert/strict'
import {load,id,id2,id3,scope} from './support.mjs'
const fee=await load('invoice-labor.ts')
const dashboard=await load('dashboard/dashboard.ts')
const labor=await load('dashboard/dashboard-labor.ts')
const party=await load('party-analytics.ts')
const analytics=await load('invoice-analytics.ts')

test('Labor is optional, exact, nonnegative and within SQLite int64',()=>{
  assert.equal(fee.parseLaborMinor('',2),0n)
  assert.equal(fee.parseLaborMinor('۱۲۳٫۴۵',2),12345n)
  assert.equal(fee.parseLaborMinor('١٢٣٫٤٥',2),12345n)
  assert.equal(fee.parseLaborMinor('0.00',2),0n)
  assert.equal(fee.parseLaborMinor('0.001',2),null)
  assert.equal(fee.parseLaborMinor('-1',2),null)
  assert.equal(fee.parseLaborMinor('1e3',2),null)
  assert.equal(fee.parseLaborMinor('9223372036854775808',0),null)
  assert.equal(fee.parseLaborMinor('9223372036854775807',0),fee.MAX_INVOICE_MINOR)
  assert(fee.isInvoiceLabor({currencyCode:'AFN',amountMinor:'100'}))
  assert(!fee.isInvoiceLabor({currencyCode:'AFN',amountMinor:'0'}))
  assert(!fee.isInvoiceLabor({currencyCode:'AFN',amountMinor:'-1'}))
  assert(!fee.isInvoiceLabor({currencyCode:'AFN',amountMinor:'100',tax:'10'}))
  assert.equal(fee.addInvoiceLabor(1500n,100n),1600n)
  assert.equal(fee.addInvoiceLabor(1500n,0n),1500n)
  assert.throws(()=>fee.addInvoiceLabor(fee.MAX_INVOICE_MINOR,1n))
})
const q={...scope,period:{kind:'THIS_WEEK'},kind:'ALL',page:1,pageSize:10,search:''}
test('Analytics requests are bounded and reject unknown scope filters',()=>{
  assert(dashboard.isDashboardPeriodSelection({kind:'THIS_WEEK'}))
  assert(labor.isDashboardLaborRequest(q))
  assert(!labor.isDashboardLaborRequest({...q,pageSize:1000}))
  assert(!labor.isDashboardLaborRequest({...q,branchId:'invalid'}))
  assert(!labor.isDashboardLaborRequest({...q,tenantId:id}))
  assert(party.isPartyAnalyticsRequest({...q,partyId:id3}))
  assert(!party.isPartyAnalyticsRequest({...q,partyId:'invalid'}))
})
const row={id:id3,branchId:id2,kind:'SALE',branchName:'Main',invoiceCode:'SI-000001',partyName:'Customer',date:'2026-12-26T00:00:00.000Z',itemCount:2,quantities:[{unit:'pcs',scaled:'5',scale:0}],currencyCode:'AFN',minorUnits:2,goodsMinor:'1000',laborMinor:'100',totalMinor:'1100',paidMinor:'500',returnedMinor:'300',refundedMinor:'0',outstandingMinor:'300',creditMinor:'0'}
const result={...scope,period:{kind:'THIS_WEEK',timeZone:'Asia/Kabul'},asOfUtc:'2026-12-26T10:00:00.000Z',sales:[],purchases:[],salesLabor:[],purchaseLabor:[],saleCount:1,purchaseCount:0,branchCount:1,rows:[row],page:1,pageSize:10,total:1}
test('Analytics respects scope and verifies remaining balance; unknown is not zero',()=>{
  assert(analytics.isInvoiceAnalyticsResult(result,q))
  assert(!analytics.isInvoiceAnalyticsResult({...result,branchId:id},q))
  assert(!analytics.isInvoiceAnalyticsResult({...result,rows:[{...row,totalMinor:'1000'}]},q))
  assert(!analytics.isInvoiceAnalyticsResult({...result,rows:[{...row,outstandingMinor:'0'}]},q))
  const unknown={...row,paidMinor:null,returnedMinor:null,refundedMinor:null,outstandingMinor:null,creditMinor:null}
  assert(analytics.isInvoiceAnalyticsResult({...result,rows:[unknown]},q))
  assert(!analytics.isInvoiceAnalyticsResult({...result,rows:[{...unknown,outstandingMinor:'0'}]},q))
})
