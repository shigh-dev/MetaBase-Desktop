import { useSyncExternalStore } from 'react'
import type { PrintSource } from '../../../../shared/contracts/printing/printing'
import { DEFAULT_PRINT_SETTINGS,type PrintSettings } from '../../../../shared/contracts/printing/printing-template'
export interface PreviewSelection {readonly id:number;readonly source:PrintSource;readonly settings:PrintSettings}
let current:PreviewSelection|null=null,serial=0
const listeners=new Set<()=>void>()
const emit=()=>{for(const fn of listeners)fn()}
export function openPrintPreview(source:PrintSource,settings:Partial<PrintSettings>={}):void{current={id:++serial,source,settings:{...DEFAULT_PRINT_SETTINGS,...settings}};emit()}
export function closePrintPreview():void{if(current){current=null;emit()}}
export function usePrintSelection(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn)}},()=>current)}
