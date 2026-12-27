import { useSyncExternalStore } from 'react'
import { isPrintSource,type PrintSource } from '../../../../shared/contracts/printing/printing'
import { DEFAULT_PRINT_SETTINGS,isPrintSettings,isPrintTemplateChoice,type PrintSettings,type PrintTemplateChoice } from '../../../../shared/contracts/printing/printing-template'
import type { InvoiceAnalyticsQuery } from '../../../../shared/contracts/invoice-analytics'
import type { DashboardResolvedPeriod } from '../../../../shared/contracts/dashboard/dashboard'
export interface PreviewSelection {readonly id:number;readonly source:PrintSource;readonly settings:PrintSettings;readonly template?:PrintTemplateChoice}
let current:PreviewSelection|null=null,serial=0
const listeners=new Set<()=>void>()
const emit=()=>{for(const fn of listeners)fn()}
export function openPrintPreview(source:PrintSource,settings:Partial<PrintSettings>={},template?:PrintTemplateChoice):void{
 const resolved={...DEFAULT_PRINT_SETTINGS,...settings}
 if(!isPrintSource(source)||!isPrintSettings(resolved)||(template&&!isPrintTemplateChoice(template)))return
 current={id:++serial,source:structuredClone(source),settings:resolved,...(template?{template:{...template}}:{})};emit()
}
export function analyticsPrintSource(documentType:'parties.analytics'|'dashboard.labor',q:InvoiceAnalyticsQuery&{partyId?:string},period:DashboardResolvedPeriod):PrintSource{
 return {documentType,legalEntityId:q.legalEntityId,branchId:q.branchId,filters:{periodKind:'CUSTOM',fromDate:period.fromDate,toDate:period.toDate,kind:q.kind,search:q.search,page:String(q.page),pageSize:String(q.pageSize),...(documentType==='parties.analytics'&&q.partyId?{partyId:q.partyId}:{})}}
}
export function closePrintPreview():void{if(current){current=null;emit()}}
export function usePrintSelection(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn)}},()=>current)}
