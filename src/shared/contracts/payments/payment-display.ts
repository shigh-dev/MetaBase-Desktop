// Presentation only. Never use these values as database identifiers or posting references.
export const PAYMENT_MOVEMENT_KINDS=['INVOICE','RETURN','OPENING','PAYMENT','REFUND','LOAN','ADVANCE','CORRECTION','OTHER'] as const
export type PaymentMovementKind=typeof PAYMENT_MOVEMENT_KINDS[number]
export function isPaymentMovementKind(value:unknown):value is PaymentMovementKind{
 return PAYMENT_MOVEMENT_KINDS.some(kind=>kind===value)
}
export function numericReceiptNumber(code:string|null|undefined):string|null{
 if(!code)return null
 return /^(?:PS|SR|PP|CR|PSJ|SRJ|PPJ)-(\d{1,12})$/.exec(code)?.[1]??(/^\d{1,12}$/.test(code)?code:null)
}
// An invoice number is displayed exactly, not truncated or derived from a UUID.
export function visibleInvoiceNumber(code:string|null|undefined):string|null{
 if(!code||!code.trim()||/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(code))return null
 return code
}
export function movementKind(source:string,lineSource:string|null,correction:boolean,paymentPurpose?:string|null):PaymentMovementKind{
 if(correction||lineSource==='PAPER_TRADE_CORRECTION_V1'||paymentPurpose==='REVERSAL')return 'CORRECTION'
 if(source==='SALES_RETURN'||source==='PURCHASE_RETURN'||lineSource==='PAPER_TRADE_RETURN_V1')return 'RETURN'
 if(source==='SALES_INVOICE'||source==='PURCHASE_INVOICE')return 'INVOICE'
 if(source==='PARTY_OPENING'||source==='OPENING_BALANCE')return 'OPENING'
 if(source==='REFUND'||paymentPurpose==='REFUND')return 'REFUND'
 if(source==='PAYMENT')return paymentPurpose==='LOAN'?'LOAN':paymentPurpose==='ADVANCE'?'ADVANCE':'PAYMENT'
 return 'OTHER'
}
export function movementAmounts(accountType:'RECEIVABLE'|'PAYABLE',debit:string,credit:string){
 return accountType==='RECEIVABLE'?{increase:debit,decrease:credit}:{increase:credit,decrease:debit}
}
export function settlementPurposeFromNotes(notes:string|null|undefined):string|null{
 if(!notes)return null
 try{const x=JSON.parse(notes);return x?.format==='party-settlement-v1'&&typeof x.purpose==='string'?x.purpose:null}catch{return null}
}
export function settlementInvoiceFromNotes(notes:string|null|undefined):string|null{
 if(!notes)return null
 try{const x=JSON.parse(notes);return x?.format==='party-settlement-v1'&&x.targetKind==='RETURN'&&typeof x.targetCode==='string'?x.targetCode:null}catch{return null}
}
