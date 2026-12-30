// src/renderer/src/features/connect/BranchWorkspaceRoot.tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import { Building2, RefreshCw, X } from 'lucide-react'
import { BRANCH_WORKSPACE_METHODS as M, isBranchWorkspaceView, type BranchWorkspaceView } from '../../../../shared/contracts/connect/connect.workspace'
import { isBranchBusinessView,type BranchBusinessView } from '../../../../shared/contracts/connect/connect.business'
import { getNavigationFeatures } from '../../app/navigation/registry'
import { formatConnectDeviceId } from '../../../../shared/contracts/connect/connect.device-id'
import WorkspaceShell from '../workspace/components/WorkspaceShell'
import { WorkspacePreferenceControls } from '../workspace/components/WorkspacePreferences'
import { useTheme } from '../../theme/theme-provider'
import { setLanguage } from '../../i18n'
import { useConnectText, connectErrorText } from './hooks/useConnectText'
import { actionClass, panelClass } from './connect.ui'
import BranchBusinessPage from './components/BranchBusinessPage'
import BranchSummaryPanel from './components/BranchSummaryPanel'

const invoke = <T,>(method: string, payload: unknown) => window.api.rpc.invoke<T>(method, payload)
const codeOf = (error: unknown) => error instanceof Error ? error.message : 'UNAVAILABLE'

export default function BranchWorkspaceRoot(): React.JSX.Element {
  const {t, locale} = useConnectText()
  const {setMode} = useTheme()
  const [view, setView] = useState<BranchWorkspaceView | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [section, setSection] = useState<'overview' | '/reports' | BranchBusinessView>('overview')
  const active = useRef(false), operation = useRef(false), preferencesBusy = useRef(false)
  const current = useRef<BranchWorkspaceView | null>(null)
  const refresh = useCallback(async () => {
    if (!active.current || operation.current) return
    operation.current = true; setBusy(true)
    try {
      const v = await invoke<unknown>(M.CONTEXT, null)
      if (!isBranchWorkspaceView(v)) throw new Error('CONNECT_CACHE_INVALID')
      if (!active.current) return
      if(JSON.stringify(current.current)!==JSON.stringify(v)){current.current = v; setView(v)}setError(null)
    } catch (e) {
      if (!active.current) return
      // Do not clear a valid cache merely because the parent is performing another operation.
      if (codeOf(e) === 'BUSY' && current.current) return
      current.current = null; setView(null); setError(codeOf(e))
    } finally { operation.current = false; if (active.current) setBusy(false) }
  }, [])
  useEffect(() => {
    active.current = true
    void refresh()
    const timer = window.setInterval(() => { if (!document.hidden) void refresh() }, 10000)
    return () => { active.current = false; clearInterval(timer) }
  }, [refresh])
  useEffect(() => {
    if (!view?.info) return
    const info = view.info
    const timer = window.setTimeout(() => { if (current.current?.info === info) { current.current = {...view, info:null, revision:null}; setView(current.current) } }, Math.max(0, Math.min(info.expiresAt - Date.now(), 2147483647)))
    return () => clearTimeout(timer)
  }, [view])
  const close = () => { void invoke(M.CLOSE, null).catch(() => window.close()) }
  const updatePreferences = async (changes: {language?: 'fa'|'ps'|'en'; theme?: 'light'|'dark'}) => {
    if (preferencesBusy.current) return
    preferencesBusy.current = true; setSaving(true)
    try { if (changes.language) await setLanguage(changes.language); if (changes.theme) await setMode(changes.theme) }
    finally { preferencesBusy.current = false; if (active.current) setSaving(false) }
  }
  type Item={path:BranchBusinessView|'/reports';label:Record<'fa'|'ps'|'en',string>}
  const labels:Partial<Record<BranchBusinessView,string>>={'/accounting/periods':t.financePeriods,'/accounting/journals':t.financeJournals,'/accounting/journal-lines':t.financeJournalLines,'/payments/refunds':t.financeRefunds,'/payments/allocations':t.financeAllocations,'/payments/expenses':t.financeExpenses}
  const groups=getNavigationFeatures().map(feature=>({feature,items:feature.items.flatMap((item):Item[]=>{
    if(item.path==='/reports')return [{path:'/reports',label:item.label}]
    if(!isBranchBusinessView(item.path))return []
    const paths:BranchBusinessView[]=item.path==='/accounting'?['/accounting/periods','/accounting/journals','/accounting/journal-lines']:item.path==='/payments'?['/payments/refunds','/payments/allocations','/payments/expenses']:[]
    const first=item.path==='/accounting'?t.financeAccounts:item.path==='/payments'?t.financePayments:null
    const local=(value:string)=>({fa:value,ps:value,en:value})
    return [{path:item.path,label:first?local(first):item.label},...paths.map(path=>({path,label:local(labels[path]??path)}))]
  })})).filter(group=>group.items.length>0)
  const selected=groups.flatMap(group=>group.items).find(item=>item.path===section)
  const navigation=(onNavigate?:()=>void)=><nav className="space-y-1" aria-label={t.title}>
    <button type="button" aria-current={section==='overview'?'page':undefined} onClick={()=>{setSection('overview');onNavigate?.()}} className={`flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand ${section==='overview'?'border-line bg-brand-soft font-semibold':'border-transparent text-content-secondary hover:bg-surface-hover'}`}><Building2 className="size-4 shrink-0"/>{t.branchOverview}</button>
    {groups.map(({feature,items})=><section key={feature.id} className="space-y-1 pt-2"><h2 className="flex items-center gap-2 px-3 text-xs font-semibold text-content-muted"><feature.icon className="size-4 shrink-0"/>{feature.label[locale]}</h2>{items.map(item=><button key={item.path} type="button" aria-current={section===item.path?'page':undefined} className={`flex min-h-9 w-full items-center gap-2 rounded-lg border px-3 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand ${section===item.path?'border-line bg-brand-soft font-semibold':'border-transparent text-content-secondary hover:bg-surface-hover'}`} onClick={()=>{setSection(item.path);onNavigate?.()}}>{item.label[locale]}</button>)}</section>)}
  </nav>
  const closeAction = <button className={actionClass} type="button" onClick={close} title={t.closeWorkspace} aria-label={t.closeWorkspace}><X className="size-4"/></button>
  const info = view?.info
  return <WorkspaceShell language={locale} username="" branch={{label:view?.label??t.branchRole,navigation,closeLabel:t.closeWorkspace,preferences:<WorkspacePreferenceControls onError={()=>setError('UNAVAILABLE')} ready={!!view} saving={saving} updatePreferences={updatePreferences}/>}} lockAction={null} logoutAction={closeAction} onSettingsError={()=>setError('UNAVAILABLE')}>
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-content-secondary">{t.branchRole} · {t.readOnlyWorkspace}</p><h1 className="text-xl font-semibold" dir="auto">{view?.label??t.branchOverview}</h1>{view&&<bdi className="text-xs text-content-muted">{formatConnectDeviceId(view.deviceId)}</bdi>}</div><button type="button" className={actionClass} disabled={busy} onClick={()=>void refresh()}><RefreshCw className="size-4"/>{t.refresh}</button></header>
      {error&&<p role="alert" className="rounded-lg border border-line p-3 text-sm text-danger">{connectErrorText(t,error)}</p>}
      {info&&<p className="rounded-lg border border-line bg-surface p-3 text-xs text-content-secondary">{t.cached} · {t.captured}: <bdi>{new Date(info.capturedAt).toLocaleString()}</bdi></p>}
      {(section==='overview'||section==='/reports')&&<section className={`${panelClass} mb-panel mb-connect-panel`}><h2 className="font-semibold">{t.branchOverview}</h2><p className="text-sm text-content-secondary">{t.businessLimited}</p>{!info&&<p className="text-sm text-content-secondary">{t.noCache}</p>}</section>}
      {(section==='overview'||section==='/reports')&&info&&view?.revision&&<BranchSummaryPanel key={view.revision} revision={view.revision} expiresAt={info.expiresAt}/>}
      {isBranchBusinessView(section)&&selected&&(info&&view?.revision?<BranchBusinessPage key={section+':'+view.revision} view={section} revision={view.revision} expiresAt={info.expiresAt} title={selected.label[locale]}/>:<p className="text-sm text-content-secondary">{t.noCache}</p>)}
    </div>
  </WorkspaceShell>
}
