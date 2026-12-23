import {Link} from 'react-router'
import {Undo2,PackageMinus,BookOpen} from 'lucide-react'
import {useTranslation} from 'react-i18next'
import type {WorkspaceContextResult} from '../../../../../shared/contracts/workspace'
import {returnPermitted} from '../permissions'
export default function ReturnTabs({context,active,locked=false}:{context:WorkspaceContextResult;active:'sales'|'purchase'|'paper';locked?:boolean}){
 const {i18n}=useTranslation(),lang=i18n.language.startsWith('fa')?'fa':i18n.language.startsWith('ps')?'ps':'en'
 const labels={fa:['برگشت مشتری','برگشت فروشنده','برگشت کاغذی'],ps:['د پېرودونکي بېرته ستنول','پلورونکي ته ستنول','کاغذي بېرته ستنول'],en:['Customer returns','Supplier returns','Paper returns']}[lang]
 const sales=context.branches.some(b=>returnPermitted(context,b,'sales-returns.drafts.view')),purchase=context.branches.some(b=>returnPermitted(context,b,'purchase-returns.returns.view'))
 return <nav className="flex flex-wrap gap-2 border-b border-line pb-2" aria-label={labels[0]+' / '+labels[1]}>{([['sales',Undo2,sales],['purchase',PackageMinus,purchase],['paper',BookOpen,sales&&purchase]] as const).map(([key,Icon,visible],i)=>visible&&(locked?<span key={key} className="inline-flex gap-2 rounded-app-md border border-line p-2 text-xs opacity-50"><Icon size={16}/>{labels[i]}</span>:<Link key={key} to={'/returns?tab='+key} aria-current={active===key?'page':undefined} className={'inline-flex gap-2 items-center rounded-app-md border px-3 py-2 text-sm '+(active===key?'border-brand text-brand':'border-line hover:bg-surface-secondary')}><Icon size={16}/>{labels[i]}</Link>))}</nav>
}
