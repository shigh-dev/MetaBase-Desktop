import { Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PrintSource } from '../../../../../shared/contracts/printing/printing'
import type { PrintSettings } from '../../../../../shared/contracts/printing/printing-template'
import { openPrintPreview } from '../printing.store'
import en from '../../../i18n/printing/en'
import fa from '../../../i18n/printing/fa'
import ps from '../../../i18n/printing/ps'
export default function PrintButton({source,settings,disabled=false,className}:{source:PrintSource;settings?:Partial<PrintSettings>;disabled?:boolean;className?:string}){
 const {i18n}=useTranslation(),locale=i18n.language.startsWith('fa')?'fa':i18n.language.startsWith('ps')?'ps':'en',t={en,fa,ps}[locale]
 return <button type="button" disabled={disabled} className={className??'inline-flex min-h-9 items-center gap-2 rounded-app-sm border border-line px-3 text-sm hover:bg-surface-secondary disabled:opacity-40'} onClick={()=>openPrintPreview(source,{locale,direction:locale==='en'?'ltr':'rtl',...settings})}><Printer size={16} aria-hidden="true"/>{t.preview}</button>
}
