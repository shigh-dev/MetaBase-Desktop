// src/renderer/src/features/backup/BackupPage.tsx
import { Link } from 'react-router'
import { useCallback,useEffect,useRef,useState } from 'react'
import { Database,RefreshCw } from 'lucide-react'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { BACKUP_CONTROL as M,type BackupControlStatus } from '../../../../shared/contracts/backup/backup-control'
import { DEFAULT_BACKUP_SETTINGS,isBackupSettings,type BackupSettings } from '../../../../shared/contracts/backup/backup-settings'
import BackupInspectLink,{ useBackupCopy } from './components/BackupInspectLink'
function useBackup(){
  const [status,setStatus]=useState<BackupControlStatus|null>(null),[unavailable,setUnavailable]=useState(false)
  const mounted=useRef(false),pending=useRef(false),revision=useRef(0)
  const accept=useCallback((v:BackupControlStatus)=>{revision.current++;if(mounted.current){setStatus(v);setUnavailable(false)}},[])
  const refresh=useCallback(async()=>{if(!mounted.current||pending.current)return;pending.current=true;const version=revision.current;try{const v=await window.api.rpc.invoke<BackupControlStatus>(M.STATUS,{});if(mounted.current&&version===revision.current){setStatus(v);setUnavailable(false)}}catch{if(mounted.current&&version===revision.current){setUnavailable(true);setStatus(null)}}finally{pending.current=false}},[])
  useEffect(()=>{mounted.current=true;void refresh();const timer=window.setInterval(()=>void refresh(),3000);return()=>{mounted.current=false;window.clearInterval(timer)}},[refresh])
  return {status,unavailable,refresh,setStatus:accept}
}

const field='w-full min-h-10 rounded-lg border border-line bg-field p-2 text-sm text-content'
const button='min-h-10 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-surface-secondary disabled:opacity-50'
function Content(){
 const t=useBackupCopy(),{status,unavailable,refresh,setStatus}=useBackup()
 const [settings,setSettings]=useState<BackupSettings>({...DEFAULT_BACKUP_SETTINGS})
 const [password,setPassword]=useState(''),[recoveryKey,setRecoveryKey]=useState(''),[savedKey,setSavedKey]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[saved,setSaved]=useState(false),[authOpen,setAuthOpen]=useState(false)
 const initialized=useRef(false),lock=useRef(false),active=useRef(true)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 useEffect(()=>{if(status&&!initialized.current){setSettings({...status.settings});initialized.current=true}},[status])
 const act=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError(false);setSaved(false);try{await fn()}catch{if(active.current)setError(true)}finally{await refresh();lock.current=false;if(active.current)setBusy(false)}}
 const change=<K extends keyof BackupSettings>(k:K,v:BackupSettings[K])=>{setSaved(false);setSettings(s=>({...s,[k]:v}))}
 const disabled=busy||!!status?.running||!status||authOpen
 const dirty=!!status&&(settings.destination!==status.settings.destination||settings.enabled!==status.settings.enabled||settings.intervalHours!==status.settings.intervalHours||settings.retentionCount!==status.settings.retentionCount||settings.runMissedOnStartup!==status.settings.runMissedOnStartup)
 const save=()=>act(async()=>{if(!isBackupSettings(settings))throw new Error();const next=await window.api.rpc.invoke<BackupControlStatus>(M.UPDATE_SETTINGS,{settings});if(active.current){setStatus(next);setSettings({...next.settings});setSaved(true)}})
 const closeAuth=()=>{setAuthOpen(false);setPassword('');setRecoveryKey('');setSavedKey(false)}
 const submit=()=>act(async()=>{
   if(!status||!status.licenseReady||!password||dirty||!status.settings.destination)throw new Error()
   if(status.configured){try{await window.api.rpc.invoke(M.START,{password});if(active.current)closeAuth()}finally{if(active.current)setPassword('')}return}
   if(!recoveryKey){const v=await window.api.rpc.invoke<{recoveryKey:string}>(M.GENERATE_KEY,{password});if(active.current){setRecoveryKey(v.recoveryKey);setSavedKey(false)}return}
   if(!savedKey)throw new Error()
   try{const next=await window.api.rpc.invoke<BackupControlStatus>(M.CONFIGURE,{password,recoveryKey,startNow:true});if(active.current){setStatus(next);closeAuth()}}
   finally{if(active.current)setPassword('')}
 })
 useEffect(()=>{if(status?.configured&&recoveryKey){setRecoveryKey('');setSavedKey(false);setPassword('');setAuthOpen(false)}},[status?.configured,recoveryKey])
 const latest=status?.history[0]
 return <div className="space-y-5"><header className="flex flex-wrap items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-bold"><Database size={23}/>{t.title}</h1><button type="button" className={button} onClick={()=>void refresh()}><RefreshCw size={16} className="inline me-2"/>{t.refresh}</button></header>
 {unavailable&&<p role="alert" className="rounded-xl border border-line p-4 text-danger">{t.access}</p>}
 {status&&<>
 <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-line bg-surface p-4"><p className="text-sm text-content-secondary">{t.result}</p><p className="mt-2 font-semibold">{latest?new Date(latest.createdAt).toLocaleString():t.empty}</p>{latest&&<p dir="ltr" className="text-xs text-content-secondary">{(Number(latest.sizeBytes)/1048576).toFixed(2)} MiB</p>}</div><div className="rounded-xl border border-line bg-surface p-4"><p className="text-sm text-content-secondary">{t.automatic}</p><p className="mt-2 font-semibold">{status.configured&&status.settings.enabled?t.scheduled:t.notReady}</p></div></div>
 <section className="space-y-4 rounded-xl border border-line bg-surface p-4"><h2 className="font-semibold">{t.configure}</h2><fieldset disabled={disabled} className="space-y-4 disabled:opacity-60"><label className="block text-sm">{t.destination}<span className="mt-1 flex flex-wrap gap-2"><input className={`${field} flex-1`} readOnly value={settings.destination} dir="ltr"/><button type="button" className={button} onClick={()=>void act(async()=>{const v=await window.api.rpc.invoke<{destination:string|null}>(M.DESTINATION,{});if(v.destination&&active.current)change('destination',v.destination)})}>{t.choose}</button></span></label>
 <label className="flex gap-2"><input type="checkbox" checked={settings.enabled} onChange={e=>change('enabled',e.target.checked)}/>{t.automatic}</label>
 {settings.enabled&&<><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t.interval}<input className={field} type="number" min={1} max={720} value={settings.intervalHours} onChange={e=>change('intervalHours',Number(e.target.value))}/></label><label className="text-sm">{t.retention}<input className={field} type="number" min={1} max={365} value={settings.retentionCount} onChange={e=>change('retentionCount',Number(e.target.value))}/></label></div>
 <label className="flex gap-2"><input type="checkbox" checked={settings.runMissedOnStartup} onChange={e=>change('runMissedOnStartup',e.target.checked)}/>{t.missed}</label></>}
 <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} disabled={!isBackupSettings(settings)||!dirty} onClick={()=>void save()}>{t.save}</button>{saved&&<span role="status" className="text-sm text-content-secondary">{t.saved}</span>}{dirty&&<span className="text-xs text-content-secondary">{t.unsaved}</span>}</div></fieldset>
 <div className="flex flex-wrap gap-2"><button type="button" className="min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-brand disabled:opacity-50" disabled={disabled||dirty||!status.settings.destination||!status.licenseReady} onClick={()=>{setError(false);setAuthOpen(true)}}>{t.start}</button><Link to="/backup-restore" className={button}>{t.localRestore}</Link></div>
 {!authOpen&&!status.running&&!status.settings.destination&&<p className="text-xs text-content-secondary">{t.destinationRequired}</p>}
 {authOpen&&<form className="space-y-3 rounded-lg border border-line p-4" onSubmit={e=>{e.preventDefault();void submit()}}><fieldset disabled={busy||status.running} className="space-y-3"><label className="block text-sm">{t.password}<input className={field} type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 {!status.configured&&recoveryKey&&<><label className="block text-sm">{t.key}<input className={field} readOnly dir="ltr" value={recoveryKey} spellCheck={false}/></label><p className="text-xs text-content-secondary">{t.keyWarning}</p><label className="flex gap-2 text-sm"><input type="checkbox" checked={savedKey} onChange={e=>setSavedKey(e.target.checked)}/>{t.keyConfirm}</label></>}
 <div className="flex gap-2"><button type="submit" className={button} disabled={!password||(!status.configured&&!!recoveryKey&&!savedKey)}>{!status.configured&&!recoveryKey?t.generate:t.confirmStart}</button><button type="button" className={button} onClick={closeAuth}>{t.close}</button></div></fieldset></form>}
 {status.running&&<div role="status" className="flex flex-wrap items-center gap-3 text-sm">{t.working}<button type="button" className={button} disabled={busy} onClick={()=>void act(async()=>{await window.api.rpc.invoke(M.CANCEL,{})})}>{t.cancel}</button></div>}
 {(error||status.lastError)&&<p role="alert" className="text-sm text-danger">{t.failed}</p>}</section>
 <details className="rounded-xl border border-line bg-surface p-4"><summary className="cursor-pointer font-semibold">{t.history}</summary>{status.history.length===0?<p className="mt-3 text-sm text-content-secondary">{t.empty}</p>:<div className="mt-3 space-y-2">{status.history.map(v=><div key={v.backupId} className="flex flex-wrap justify-between gap-2 border-b border-line py-2 text-sm"><time dateTime={v.createdAt}>{new Date(v.createdAt).toLocaleString()}</time><span dir="ltr">{(Number(v.sizeBytes)/1048576).toFixed(2)} MiB</span></div>)}</div>}</details></>}
 <BackupInspectLink/></div>
}
export default function BackupPage(){return <WorkspaceLayout requiredPermission={{code:'organization.manage',scope:'TENANT'}}>{()=> <Content/>}</WorkspaceLayout>}
