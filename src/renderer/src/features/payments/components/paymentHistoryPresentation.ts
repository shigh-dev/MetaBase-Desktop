import type { PaymentHistoryRow } from '../../../../../shared/contracts/payments/payment-history'

/** Exact decimal format for ledger aggregates as well as individual payments. */
export function historyMoney(minor:string,scale:number,group=true):string{
 if(!/^(?:0|-?[1-9][0-9]{0,39})$/.test(minor)||!Number.isInteger(scale)||scale<0||scale>6)return '—'
 const negative=minor.startsWith('-'),digits=(negative?minor.slice(1):minor).padStart(scale+1,'0')
 let integer=scale?digits.slice(0,-scale):digits
 if(group)integer=integer.replace(/\B(?=(\d{3})+(?!\d))/g,',')
 return (negative?'-':'')+integer+(scale?'.'+digits.slice(-scale):'')
}
export function historyDateTime(value:string,locale:string):string{
 const date=new Date(value)
 if(!Number.isFinite(date.getTime()))return '—'
 try{return new Intl.DateTimeFormat(locale,{calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date)}
 catch{return date.toISOString().slice(0,16).replace('T',' ')}
}
export function localDateInput(date:Date):string{
 return String(date.getFullYear()).padStart(4,'0')+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')
}
export type HistoryPeriod='ALL'|'TODAY'|'YESTERDAY'|'WEEK'|'MONTH'
export function historyPeriodDates(period:HistoryPeriod,now=new Date()):{from:string;to:string}{
 if(period==='ALL')return {from:'',to:''}
 const current=new Date(now.getFullYear(),now.getMonth(),now.getDate()),start=new Date(current)
 if(period==='YESTERDAY'){start.setDate(start.getDate()-1);return {from:localDateInput(start),to:localDateInput(start)}}
 // Afghan business week begins on Saturday.
 if(period==='WEEK')start.setDate(start.getDate()-(start.getDay()+1)%7)
 if(period==='MONTH')start.setDate(1)
 return {from:localDateInput(start),to:localDateInput(current)}
}
export function historyDocument(row:Pick<PaymentHistoryRow,'invoiceCode'|'receiptNumber'>):string{
 return row.invoiceCode??row.receiptNumber??'—'
}
