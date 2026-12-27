import {useCallback,useEffect,useState} from 'react'
import {Link} from 'react-router'
import {Palette,Printer,RefreshCw,Search,Maximize2,Minimize2} from 'lucide-react'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import {STUDIO_PERMISSIONS,type StudioScope,type StudioTemplateSummary} from '../../../../shared/contracts/design-studio/design-studio'
import {DEFAULT_PRINT_SETTINGS,type PrintLocale,type PrintTemplateChoice} from '../../../../shared/contracts/printing/printing-template'
import type {PrintSource} from '../../../../shared/contracts/printing/printing'
import type {StudioSourceDescriptor} from '../../../../shared/contracts/design-studio/design-catalog'
import {studioApi} from './design-studio.api'
import {openPrintPreview} from '../printing/printing.store'
import StudioWindow from './components/StudioWindow'
import ReportSourcePicker from './components/ReportSourcePicker'
import en from '../../i18n/design-studio/en'
import fa from '../../i18n/design-studio/fa'
import ps from '../../i18n/design-studio/ps'
const studioText=(l:PrintLocale)=>l==='fa'?fa:l==='ps'?ps:en
import '../printing/printing-view.css'
import './design-studio.css'
function Reports({scope,locale}:{scope:StudioScope;locale:PrintLocale}){
 const t=studioText(locale),[sources,setSources]=useState<readonly StudioSourceDescriptor[]>([]),[type,setType]=useState(''),[rows,setRows]=useState<StudioTemplateSummary[]>([]),[choice,setChoice]=useState('auto'),[source,setSource]=useState<PrintSource|null>(null),[valid,setValid]=useState(false),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading'),[refresh,setRefresh]=useState(0)
 const [fullscreen,setFullscreen]=useState(true),[search,setSearch]=useState('')
 const onSource=useCallback((s:PrintSource|null,v:boolean)=>{setSource(s);setValid(v)},[])
 useEffect(()=>{let live=true;setStatus('loading');void studioApi.catalog(scope).then(c=>{if(live){setSources(c.sources);setType(old=>c.sources.some(x=>x.type===old)?old:c.sources[0]?.type??'');setStatus('ready')}}).catch(()=>{if(live)setStatus('error')});return()=>{live=false}},[scope.legalEntityId,scope.branchId,refresh])
 useEffect(()=>{let live=true;setRows([]);setChoice('auto');if(type)void studioApi.list({...scope,documentType:type}).then(r=>{if(live)setRows(r.filter(x=>x.status==='ACTIVE'))}).catch(()=>{if(live)setStatus('error')});return()=>{live=false}},[scope.legalEntityId,scope.branchId,type,refresh])
 const descriptor=sources.find(x=>x.type===type)
 function print(){if(!descriptor||!source||!valid||source.documentType!==type)return;const row=rows.find(x=>x.id===choice);const template:PrintTemplateChoice|undefined=row?{id:row.id,revision:row.revision}:choice==='professional-report'?{id:choice,revision:1}:undefined;openPrintPreview(source,row?.settings??{...DEFAULT_PRINT_SETTINGS,locale,direction:locale==='en'?'ltr':'rtl',paper:descriptor.paper,orientation:type==='dashboard.labor'||type==='parties.analytics'?'landscape':'portrait'},template)}
 const visible=sources.filter(x=>x.label[locale].toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),FullIcon=fullscreen?Minimize2:Maximize2,fullLabel=fullscreen?t.exitFullscreen:t.fullscreen
 return <StudioWindow fullscreen={fullscreen} exitFullscreen={()=>setFullscreen(false)} label={t.reports} dir={locale==='en'?'ltr':'rtl'} className="ds-reports">
  <header className="ds-toolbar"><div className="ds-title"><h1>{t.reports}</h1><div className="ds-actions"><Link to="/design-studio" className="ds-btn"><Palette size={17}/>{t.title}</Link><button className="ds-btn ds-compact" type="button" title={t.refresh} aria-label={t.refresh} onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={17}/></button><button className="ds-btn ds-compact" type="button" title={fullLabel} aria-label={fullLabel} aria-pressed={fullscreen} onClick={()=>setFullscreen(v=>!v)}><FullIcon size={18}/></button></div></div></header>
  {status==='loading'&&<div className="ds-meta" role="status"><span className="ds-spinner" aria-hidden="true"/>{t.loading}</div>}
  {status==='error'&&<p className="ds-notice" role="alert">{t.error}</p>}
  <div className="ds-report-grid">
   <section className="ds-report-list ds-panel">
    <h3>{t.type}</h3><label className="ds-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t.searchReports} aria-label={t.searchReports}/></label>
    <div className="ds-source-list">{visible.map(x=><button type="button" className={'ds-btn '+(type===x.type?'is-selected':'')} aria-pressed={type===x.type} key={x.type} onClick={()=>{if(type!==x.type){setSource(null);setValid(false);setType(x.type)}}}>{x.label[locale]}</button>)}</div>
    {!visible.length&&status==='ready'&&<p className="ds-empty">{t.noResults}</p>}
   </section>
   <section className="ds-report-config ds-panel">{descriptor?<><h3>{descriptor.label[locale]}</h3><ReportSourcePicker key={type} scope={scope} descriptor={descriptor} t={t} disabled={status==='loading'} change={onSource} sampleAllowed={false}/><label>{t.template}<select value={choice} onChange={e=>setChoice(e.target.value)}><option value="auto">{t.automatic}</option><option value="professional-report">{t.builtin}</option>{rows.map(r=><option value={r.id} key={r.id}>{r.name} · {t.revision} {r.revision}</option>)}</select></label><button type="button" className="ds-btn ds-primary ds-report-print" disabled={!valid||!source||status==='loading'} onClick={print}><Printer size={18}/>{t.print}</button></>:<p className="ds-empty">{t.chooseDocument}</p>}</section>
  </div>
 </StudioWindow>
}
export default function DesignStudioReports(){return <WorkspaceLayout requiredPermission={{code:STUDIO_PERMISSIONS.MANAGE,scope:'BRANCH'}}>{({auth,workspace,language})=>{const b=workspace.branches.find(x=>x.id===workspace.device.branchId&&x.legalEntityId===workspace.device.legalEntityId);return b?<Reports key={auth.identity.userId+':'+b.id+':'+language} scope={{legalEntityId:b.legalEntityId,branchId:b.id}} locale={language}/>:<p role="alert">{studioText(language).noBranch}</p>}}</WorkspaceLayout>}
