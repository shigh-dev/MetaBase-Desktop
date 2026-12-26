// src/renderer/src/features/backup/BackupPage.tsx
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import portableEn from '../../i18n/backup/en'
import portableFa from '../../i18n/backup/fa'
import portablePs from '../../i18n/backup/ps'

import { useCallback,useEffect,useRef,useState } from 'react'
import { Database,RefreshCw } from 'lucide-react'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { BACKUP_CONTROL as M,type BackupControlStatus,type BackupKeyDisplay } from '../../../../shared/contracts/backup/backup-control'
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

type Action='choose'|'save'|'generate'|'reveal'|'copy'|'configure'|'rotate'|'start'|'cancel'|'discard'
type CopyText=ReturnType<typeof useBackupCopy>
function actionError(t:CopyText,action:Action,cause:unknown):string{
 const message=typeof cause==='string'?cause:cause&&typeof cause==='object'&&'message' in cause&&typeof cause.message==='string'?cause.message:''
 const code=message.replace(/^Error: /,'')
 const messages:Record<string,string>={ACCESS_DENIED:t.ownerAuthFailed,AUTH_REQUIRED:t.ownerAuthFailed,RATE_LIMITED:t.ownerRateLimited,BUSY:t.operationBusy,BACKUP_COPY_EXPIRED:t.keyRequestExpired,BACKUP_KEY_CONFIRMATION_REQUIRED:t.keyRequestExpired,BACKUP_KEY_STALE:t.keyRequestExpired,BACKUP_CLIPBOARD_FAILED:t.copyFailed,BACKUP_ALREADY_CONFIGURED:t.keyAlreadyConfigured,BACKUP_NOT_CONFIGURED:t.keyNotConfigured,BACKUP_SETTINGS_REQUIRED:t.destinationRequired,BACKUP_PATH_INVALID:t.folderUnavailable,BACKUP_SPACE_INSUFFICIENT:t.space,BACKUP_LICENSE_MISMATCH:t.licenseRequired,BACKUP_LICENSE_INVALID:t.licenseRequired,BACKUP_SCHEMA_MISMATCH:t.schemaMismatch,BACKUP_CATALOG_LIMIT:t.catalogLimit,BACKUP_PROTECTION_UNAVAILABLE:t.protectionUnavailable}
 if(Object.prototype.hasOwnProperty.call(messages,code))return messages[code]
 const fallback:Record<Action,string>={choose:t.folderUnavailable,save:t.settingsFailed,generate:t.generateFailed,reveal:t.revealFailed,copy:t.copyFailed,configure:t.configureFailed,rotate:t.rotationFailed,start:t.failed,cancel:t.cancelFailed,discard:t.closeFailed}
 return fallback[action]
}
const field='w-full min-h-9 rounded-lg border border-line bg-field p-2 text-sm text-content'
const button='min-h-9 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-surface-secondary disabled:opacity-50'
function Content(){
 const t=useBackupCopy(),{status,unavailable,refresh,setStatus}=useBackup()
 const {i18n}=useTranslation()
 const portableText=i18n.language.startsWith('ps')?portablePs:i18n.language.startsWith('en')?portableEn:portableFa
 const [settings,setSettings]=useState<BackupSettings>({...DEFAULT_BACKUP_SETTINGS})
 const [password,setPassword]=useState(''),[recoveryKey,setRecoveryKey]=useState(''),[savedKey,setSavedKey]=useState(false),[copyToken,setCopyToken]=useState(''),[copied,setCopied]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[saved,setSaved]=useState(false),[authOpen,setAuthOpen]=useState(false),[mode,setMode]=useState<'manual'|'automatic'|'rotate'|'reveal'>('manual'),[rotationGeneration,setRotationGeneration]=useState<string|null>(null)
 const initialized=useRef(false),lock=useRef(false),active=useRef(true)
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
 useEffect(()=>{if(status&&!initialized.current){setSettings({...status.settings});initialized.current=true}},[status])
 const act=async(action:Action,fn:()=>Promise<void>,refreshAfter=true)=>{if(lock.current)return;lock.current=true;setBusy(true);setError(null);if(action!=='copy')setCopied(false);if(action==='save'||action==='choose')setSaved(false);try{await fn()}catch(e){if(active.current)setError(actionError(t,action,e))}finally{if(refreshAfter)await refresh();lock.current=false;if(active.current)setBusy(false)}}
 const change=<K extends keyof BackupSettings>(k:K,v:BackupSettings[K])=>{setSaved(false);setSettings(s=>({...s,[k]:v}))}
 const disabled=busy||!!status?.running||!status||authOpen
 const dirty=!!status&&(settings.destination!==status.settings.destination||settings.enabled!==status.settings.enabled||settings.intervalHours!==status.settings.intervalHours||settings.retentionCount!==status.settings.retentionCount||settings.runMissedOnStartup!==status.settings.runMissedOnStartup)
 const openAuth=(next:'manual'|'automatic'|'rotate'|'reveal')=>{setRotationGeneration(null);setMode(next);setPassword('');setRecoveryKey('');setSavedKey(false);setCopyToken('');setCopied(false);setError(null);setAuthOpen(true)}
 const save=()=>act('save',async()=>{
   if(!isBackupSettings(settings)||!status)throw new Error()
   const enroll=settings.enabled&&!status.configured
   const next=await window.api.rpc.invoke<BackupControlStatus>(M.UPDATE_SETTINGS,{settings:enroll?{...settings,enabled:false}:settings})
   if(active.current){setStatus(next);setSettings({...next.settings});setSaved(true);if(enroll)openAuth('automatic')}
 })
 const closeAuth=()=>{setAuthOpen(false);setPassword('');setRecoveryKey('');setSavedKey(false);setCopyToken('');setCopied(false)}
 const cancelAuth=()=>act('discard',async()=>{try{await window.api.rpc.invoke(M.DISCARD_KEY,{})}finally{if(active.current)closeAuth()}},false)
 const submit=()=>act(mode==='reveal'?'reveal':mode==='manual'&&status?.configured?'start':!recoveryKey?'generate':mode==='rotate'?'rotate':'configure',async()=>{
   if(!status||!status.licenseReady)throw new Error('BACKUP_LICENSE_INVALID')
   if(!password)throw new Error('ACCESS_DENIED')
   if(dirty)throw new Error('BACKUP_SETTINGS_REQUIRED')
   if(mode==='reveal'){
     const v=await window.api.rpc.invoke<BackupKeyDisplay>(M.REVEAL_KEY,{password});if(active.current){setRecoveryKey(v.recoveryKey);setCopyToken(v.copyToken);setPassword('')}return
   }
   if(!status.settings.destination)throw new Error('BACKUP_SETTINGS_REQUIRED')
   if(mode==='manual'&&status.configured){try{await window.api.rpc.invoke(M.START,{password});if(active.current)closeAuth()}finally{if(active.current)setPassword('')}return}
   if(!recoveryKey){const v=await window.api.rpc.invoke<BackupKeyDisplay>(M.GENERATE_KEY,{password,purpose:mode==='rotate'?'rotate':'setup'});if(active.current){setRecoveryKey(v.recoveryKey);setCopyToken(v.copyToken);setSavedKey(false)}return}
   if(!savedKey)throw new Error('BACKUP_KEY_CONFIRMATION_REQUIRED')
   try{
     if(mode==='rotate'){
       await window.api.rpc.invoke(M.ROTATE_KEY,{password,recoveryKey,confirmed:true});if(active.current){setRotationGeneration(status.keyGeneration);closeAuth()}
     }else{
       const next=await window.api.rpc.invoke<BackupControlStatus>(M.CONFIGURE,{password,recoveryKey,confirmed:true,startNow:true,enableAutomatic:mode==='automatic'});if(active.current){setStatus(next);setSettings({...next.settings});closeAuth()}
     }
   }catch(e){if(active.current){setRecoveryKey('');setSavedKey(false);setCopyToken('');setCopied(false)}throw e}
   finally{if(active.current)setPassword('')}
 })
 useEffect(()=>{if(authOpen&&status?.configured&&(mode==='automatic'||mode==='manual')&&recoveryKey){closeAuth();setSettings({...status.settings})}},[status?.configured,recoveryKey,authOpen,mode,status])
 // Only show a rotation success after the committed active generation changes.
 useEffect(()=>{if(rotationGeneration&&status&&!status.running&&status.keyGeneration===rotationGeneration&&status.lastError){setRotationGeneration(null)}},[rotationGeneration,status])
 useEffect(()=>{
   if(mode!=='reveal'||!recoveryKey)return
   const revoke=()=>{void window.api.rpc.invoke(M.DISCARD_KEY,{}).catch(()=>undefined);closeAuth()}
   const timer=window.setTimeout(revoke,60_000)
   const hide=()=>{if(document.hidden)revoke()}
   document.addEventListener('visibilitychange',hide)
   return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',hide)}
 },[mode,recoveryKey])
 useEffect(()=>{if(unavailable){closeAuth()}},[unavailable])
 const latest=status?.history[0]
 return <div className="space-y-3"><header className="flex flex-wrap items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-bold"><Database size={23}/>{t.title}</h1><button type="button" className={button} onClick={()=>void refresh()}><RefreshCw size={16} className="inline me-2"/>{t.refresh}</button></header>
 {unavailable&&<p role="alert" className="rounded-app-md border border-line p-4 text-danger">{t.access}</p>}
 {status&&<>
 {status.portableReadiness&&<p role="status" className="rounded-app-md border border-line bg-surface-secondary p-3 text-sm">
 {status.portableReadiness==='READY'?portableText.portableReady:status.portableReadiness==='LICENSE_REQUIRED'?portableText.portableLicenseNeeded:portableText.portableAuthenticatorNeeded}
 </p>}
 <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-app-md border border-line bg-surface p-4"><p className="text-sm text-content-secondary">{t.result}</p><p className="mt-2 font-semibold">{latest?new Date(latest.createdAt).toLocaleString():t.empty}</p>{latest&&<p dir="ltr" className="text-xs text-content-secondary">{(Number(latest.sizeBytes)/1048576).toFixed(2)} MiB</p>}</div><div className="rounded-app-md border border-line bg-surface p-4"><p className="text-sm text-content-secondary">{t.automatic}</p><p className="mt-2 font-semibold">{status.configured&&status.settings.enabled?t.scheduled:t.notReady}</p></div></div>
 <section className="space-y-3 rounded-app-md border border-line bg-surface p-4"><h2 className="font-semibold">{t.configure}</h2><fieldset disabled={disabled} className="space-y-3 disabled:opacity-60"><label className="block text-sm">{t.destination}<span className="mt-1 flex flex-wrap gap-2"><input className={`${field} flex-1`} readOnly value={settings.destination} dir="ltr"/><button type="button" className={button} onClick={()=>void act('choose',async()=>{const v=await window.api.rpc.invoke<{destination:string|null}>(M.DESTINATION,{});if(v.destination&&active.current)change('destination',v.destination)})}>{t.choose}</button></span></label>
 <label className="flex gap-2"><input type="checkbox" checked={settings.enabled} onChange={e=>change('enabled',e.target.checked)}/>{t.automatic}</label>
 {settings.enabled&&<><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t.interval}<input className={field} type="number" min={1} max={720} value={settings.intervalHours} onChange={e=>change('intervalHours',Number(e.target.value))}/></label><label className="text-sm">{t.retention}<input className={field} type="number" min={1} max={365} value={settings.retentionCount} onChange={e=>change('retentionCount',Number(e.target.value))}/></label></div>
 <label className="flex gap-2"><input type="checkbox" checked={settings.runMissedOnStartup} onChange={e=>change('runMissedOnStartup',e.target.checked)}/>{t.missed}</label></>}
 <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} disabled={!isBackupSettings(settings)||!dirty} onClick={()=>void save()}>{t.save}</button>{saved&&<span role="status" className="text-sm text-content-secondary">{t.saved}</span>}{dirty&&<span className="text-xs text-content-secondary">{t.unsaved}</span>}</div></fieldset>
 <div className="flex flex-wrap gap-2"><button type="button" className="min-h-9 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-brand disabled:opacity-50" disabled={disabled||dirty||!status.settings.destination||!status.licenseReady} onClick={()=>openAuth('manual')}>{t.start}</button><Link to="/backup-restore" className={button}>{t.localRestore}</Link></div>
 {!authOpen&&!status.running&&!status.settings.destination&&<p className="text-xs text-content-secondary">{t.destinationRequired}</p>}
 <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><div><p className="text-sm font-medium">{t.key}</p><p className="text-xs text-content-secondary">{status.configured?t.keyActive:t.keyNotConfigured}{status.keyChangedAt&&` · ${new Date(status.keyChangedAt).toLocaleString()}`}</p></div><div className="flex flex-wrap gap-2">{status.configured&&<><button type="button" className={button} disabled={disabled||dirty} onClick={()=>openAuth('reveal')}>{t.revealKey}</button><button type="button" className={button} disabled={disabled||dirty||!status.settings.destination} onClick={()=>openAuth('rotate')}>{t.rotateKey}</button></>}</div></div>
 {authOpen&&<form className="space-y-3 rounded-lg border border-line p-4" onSubmit={e=>{e.preventDefault();void submit()}}><h3 className="font-semibold">{mode==='rotate'?t.rotateKey:mode==='reveal'?t.revealKey:mode==='automatic'?t.activateAutomatic:t.start}</h3><fieldset disabled={busy||status.running} className="space-y-3">
 {mode==='rotate'&&<p className="text-sm text-content-secondary">{t.rotateWarning}</p>}
 {!(mode==='reveal'&&recoveryKey)&&<label className="block text-sm">{t.password}<input className={field} type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e=>setPassword(e.target.value)}/></label>}
 {recoveryKey&&<><label className="block text-sm">{t.key}<input className={field} readOnly dir="ltr" value={recoveryKey} spellCheck={false} onFocus={e=>e.target.select()}/></label><button type="button" className={button} disabled={!copyToken} onClick={()=>void act('copy',async()=>{setCopied(false);await window.api.rpc.invoke(M.COPY_KEY,{copyToken});if(active.current)setCopied(true)},false)}>{t.copyKey}</button>{copied&&<span role="status" className="ms-2 text-sm text-content-secondary">{t.copyDone}</span>}<p className="text-xs text-content-secondary">{t.keyWarning}</p>{mode!=='reveal'&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={savedKey} onChange={e=>setSavedKey(e.target.checked)}/>{t.keyConfirm}</label>}</>}
 <div className="flex gap-2">{!(mode==='reveal'&&recoveryKey)&&<button type="submit" className={button} disabled={!password||!!recoveryKey&&!savedKey}>{mode==='reveal'?t.revealKey:mode==='manual'&&status.configured?t.confirmStart:!recoveryKey?t.generate:mode==='rotate'?t.confirmRotate:mode==='automatic'?t.activateAutomatic:t.confirmStart}</button>}<button type="button" className={button} onClick={()=>void cancelAuth()}>{t.close}</button></div></fieldset></form>}
 {rotationGeneration&&status.keyGeneration!==rotationGeneration&&!status.running&&<p role="status" className="text-sm text-content-secondary">{t.rotationDone}</p>}
 {status.running&&<div role="status" className="flex flex-wrap items-center gap-3 text-sm">{status.rotating?t.rotating:t.working}{!status.rotating&&<button type="button" className={button} disabled={busy} onClick={()=>void act('cancel',async()=>{await window.api.rpc.invoke(M.CANCEL,{})})}>{t.cancel}</button>}</div>}
 {(error||(!authOpen&&status.lastError))&&<p role="alert" className="text-sm text-danger">{error??(status.lastError==='BACKUP_ROTATION_FAILED'?t.rotationFailed:status.lastError==='BACKUP_SCHEDULE_SAVE_FAILED'?t.scheduleSaveFailed:status.lastError==='BACKUP_CANCELLED'?t.backupCancelled:t.failed)}</p>}</section>
 <details className="rounded-app-md border border-line bg-surface p-4"><summary className="cursor-pointer font-semibold">{t.history}</summary>{status.history.length===0?<p className="mt-3 text-sm text-content-secondary">{t.empty}</p>:<div className="mt-3 space-y-2">{status.history.map(v=><div key={v.backupId} className="flex flex-wrap justify-between gap-2 border-b border-line py-2 text-sm"><div><time dateTime={v.createdAt}>{new Date(v.createdAt).toLocaleString()}</time>{v.keyStatus!=='CURRENT'&&<p className="text-xs text-content-secondary">{v.keyStatus==='HISTORICAL'?t.historicalKey:t.unknownKey}</p>}</div><span dir="ltr">{(Number(v.sizeBytes)/1048576).toFixed(2)} MiB</span></div>)}</div>}</details></>}
 <BackupInspectLink/></div>
}
export default function BackupPage(){return <WorkspaceLayout requiredPermission={{code:'organization.manage',scope:'TENANT'}}>{()=> <Content/>}</WorkspaceLayout>}
