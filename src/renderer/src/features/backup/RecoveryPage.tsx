// src/renderer/src/features/backup/RecoveryPage.tsx
import { useEffect,useRef,useState } from 'react'
import portableEn from '../../i18n/backup/en'
import portableFa from '../../i18n/backup/fa'
import portablePs from '../../i18n/backup/ps'

import { Link,useLocation } from 'react-router'
import { Database } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BACKUP_INSPECTION_METHOD,isBackupInspectionRequest,BACKUP_LOCAL_RESTORE_METHOD,isBackupLocalRestoreRequest,BACKUP_SELECT_METHOD,BACKUP_PRELOGIN_RESTORE_METHOD,isBackupPreloginRestoreRequest,type BackupFileSelection,type BackupInspectionResult } from '../../../../shared/contracts/backup/backup-inspection'
import { BACKUP_CONFIRM_PORTABLE_METHOD,BACKUP_CANCEL_PORTABLE_METHOD } from '../../../../shared/contracts/backup/backup-inspection'
import PreloginExport from './components/PreloginExport'
import { useBackupCopy } from './components/BackupInspectLink'
const field='w-full rounded-lg border border-line bg-field p-3 text-sm text-content'
const fresh={
 fa:{restore:'بازیابی در نصب جدید',notice:'فقط برای نصب خالی و ثبت‌نام‌نشده. اطلاعات موجود جایگزین نمی‌شوند. پس از آماده‌سازی، برنامه را کاملاً بسته و دوباره اجرا کنید.',prepared:'بازیابی آماده است. برنامه را کاملاً بسته و دوباره اجرا کنید؛ سپس با حساب قبلی وارد شوید.',notEmpty:'این نصب خالی نیست؛ برای حفاظت از اطلاعات، بازیابی روی آن مجاز نیست.'},
 ps:{restore:'په نوې نصب کې بېرته راګرځول',notice:'یوازې د تش او ناثبت شوي نصب لپاره. موجود معلومات نه بدلېږي. تر چمتو کېدو وروسته پروګرام بشپړ بند او بیا پرانیزئ.',prepared:'بېرته راګرځول چمتو دي. پروګرام بشپړ بند او بیا پرانیزئ، بیا له پخواني حساب سره ننوځئ.',notEmpty:'دا نصب تش نه دی؛ د معلوماتو د ساتنې لپاره بېرته راګرځول اجازه نه لري.'},
 en:{restore:'Restore to a new installation',notice:'Only for an empty, unregistered installation. Existing business data will not be replaced. After preparation, completely close and reopen MetaBase.',prepared:'Recovery prepared. Completely close and reopen MetaBase, then sign in with the previous account.',notEmpty:'This installation is not empty. Recovery is blocked to protect existing data.'}
} as const
const localCopy={
 fa:{title:'بازیابی روی همین کمپیوتر',notice:'فقط Backup همین نصب، سازمان و مالک پذیرفته می‌شود. داده‌های فعلی پس از راه‌اندازی مجدد با نسخه انتخابی جایگزین می‌شوند؛ نسخه ایمنی محلی حفظ می‌شود. پس از آماده شدن، کار جدید انجام ندهید و برنامه را ببندید و دوباره اجرا کنید.',current:'رمز عبور فعلی مالک',confirm:'جایگزینی اطلاعات فعلی را تأیید می‌کنم',prepared:'بازیابی آماده شد؛ برنامه را کاملاً ببندید و دوباره اجرا کنید.'},
 ps:{title:'په همدې کمپیوټر کې بېرته راګرځول',notice:'یوازې د همدې نصب، ادارې او مالک شاتړ منل کېږي. د پروګرام تر بیا پیل وروسته اوسني معلومات بدلېږي؛ محلي خوندي کاپي پاتې کېږي. تر چمتو کېدو وروسته کار مه کوئ او پروګرام بیا پیل کړئ.',current:'د مالک اوسنی پټنوم',confirm:'د اوسنیو معلوماتو بدلول تاییدوم',prepared:'بېرته راګرځول چمتو دي؛ پروګرام بشپړ بند او بیا پرانیزئ.'},
 en:{title:'Restore on this computer',notice:'Only a backup of this installation, organization and owner is accepted. Current data will be replaced after restart; a local safety copy is retained. Once prepared, stop working and fully restart MetaBase.',current:'Current owner password',confirm:'I confirm replacement of current data',prepared:'Recovery prepared. Fully close and reopen MetaBase.'}
} as const
export default function RecoveryPage(){
 const location=useLocation(),mode=new URLSearchParams(location.search).get('mode')
 return mode==='export'&&location.pathname==='/backup-inspect'?<PreloginExport/>:<RecoveryForm key={location.pathname+location.search} mode={location.pathname==='/backup-inspect'?mode:null}/>
}
function RecoveryForm({mode}:{mode:string|null}){
 const t=useBackupCopy(),{i18n}=useTranslation(),f=i18n.language.startsWith('ps')?fresh.ps:i18n.language.startsWith('en')?fresh.en:fresh.fa
 const portableText=i18n.language.startsWith('ps')?portablePs:i18n.language.startsWith('en')?portableEn:portableFa
 const [challenge,setChallenge]=useState<string|null>(null),[otp,setOtp]=useState('')
 const challengeRef=useRef<string|null>(null),mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;const id=challengeRef.current;challengeRef.current=null;if(id)void window.api.rpc.invoke(BACKUP_CANCEL_PORTABLE_METHOD,{challengeId:id}).catch(()=>undefined)}},[])
 const prelocal=mode==='local' ,local=useLocation().pathname==='/backup-restore'||prelocal,lc=i18n.language.startsWith('ps')?localCopy.ps:i18n.language.startsWith('en')?localCopy.en:localCopy.fa
 const [sameCredentials,setSameCredentials]=useState(true),[currentUsername,setCurrentUsername]=useState(''),[selection,setSelection]=useState<BackupFileSelection|null>(null),[currentPassword,setCurrentPassword]=useState(''),[confirmed,setConfirmed]=useState(false)
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[recoveryKey,setKey]=useState(''),[restoreNew,setRestoreNew]=useState(mode==='new'),[busy,setBusy]=useState(false),[result,setResult]=useState<BackupInspectionResult|null>(null),lock=useRef(false)
 const input={username,password,recoveryKey,restoreNew,...(restoreNew&&confirmed?{confirmed:true as const}:{}),...(selection?{selectionId:selection.selectionId}:{})}
 const localInput={username,password,recoveryKey,currentPassword:sameCredentials?password:currentPassword,confirmed,...(selection?{selectionId:selection.selectionId}:{})}
 const preInput={...localInput,currentUsername:sameCredentials?username:currentUsername}
 const valid=!!selection&&(prelocal?isBackupPreloginRestoreRequest(preInput):local?isBackupLocalRestoreRequest(localInput):isBackupInspectionRequest(input)&&(!restoreNew||confirmed))
 const prepared=result?.status==='RESTORE_PREPARED'
 const choose=async()=>{if(lock.current||prepared)return;lock.current=true;setBusy(true);setResult(null);setSelection(null);try{setSelection(await window.api.rpc.invoke<BackupFileSelection|null>(BACKUP_SELECT_METHOD,{}))}catch{setResult({status:'FAILED',reason:'UNAVAILABLE'})}finally{lock.current=false;setBusy(false)}}
 const submit=async()=>{
  if(lock.current||prepared||!valid||challenge)return
  lock.current=true;setBusy(true);setResult(null)
  try{
   const next=await window.api.rpc.invoke<BackupInspectionResult>(prelocal?BACKUP_PRELOGIN_RESTORE_METHOD:local?BACKUP_LOCAL_RESTORE_METHOD:BACKUP_INSPECTION_METHOD,prelocal?preInput:local?localInput:input)
   if(next.status==='CODE_REQUIRED'){
    if(!mounted.current){void window.api.rpc.invoke(BACKUP_CANCEL_PORTABLE_METHOD,{challengeId:next.challengeId}).catch(()=>undefined);return}
    challengeRef.current=next.challengeId;setChallenge(next.challengeId)
   }
   if(mounted.current)setResult(next)
  }catch{if(mounted.current)setResult({status:'FAILED',reason:'UNAVAILABLE'})}
  finally{lock.current=false;if(mounted.current){setPassword('');setCurrentPassword('');setKey('');setConfirmed(false);setSelection(null);setBusy(false)}}
 }
 const confirmCode=async()=>{
  if(lock.current||!challenge||!(/^[0-9]{6}$/.test(otp)))return
  lock.current=true;setBusy(true);setResult(null)
  try{
   const next=await window.api.rpc.invoke<BackupInspectionResult>(BACKUP_CONFIRM_PORTABLE_METHOD,{challengeId:challenge,code:otp})
   if(next.status!=='FAILED'||(next.reason!=='INVALID_CODE'&&next.reason!=='BUSY')){
    challengeRef.current=null;if(mounted.current)setChallenge(null)
   }
   if(mounted.current)setResult(next)
  }catch{if(mounted.current)setResult({status:'FAILED',reason:'UNAVAILABLE'})}
  finally{lock.current=false;if(mounted.current){setOtp('');setBusy(false)}}
 }
 const cancelCode=async()=>{
  if(lock.current||!challenge)return
  lock.current=true;setBusy(true)
  try{const next=await window.api.rpc.invoke<BackupInspectionResult>(BACKUP_CANCEL_PORTABLE_METHOD,{challengeId:challenge});if(next.status==='FAILED'){setResult(next);return}challengeRef.current=null;setChallenge(null);setResult(null);setOtp('')}
  catch{setResult({status:'FAILED',reason:'UNAVAILABLE'})}
  finally{lock.current=false;setBusy(false)}
 }

 const errorText={INVALID_BACKUP:t.invalid,UNAVAILABLE:t.unavailable,INSUFFICIENT_SPACE:t.space,RATE_LIMITED:t.rate,BUSY:t.busy,NOT_EMPTY:f.notEmpty,DEVICE_LICENSE_REQUIRED:t.deviceLicenseRequired,ORIGINAL_IDENTITY_UNAVAILABLE:t.originalIdentityUnavailable,AUTHENTICATOR_REQUIRED:portableText.authenticatorRequired,INVALID_CODE:portableText.otpInvalid,CHALLENGE_EXPIRED:portableText.otpExpired}
 return <main className="mb-auth-shell min-h-dvh bg-app px-4 py-6 text-content"><section className="mb-panel mx-auto max-w-[540px] space-y-3 rounded-app-lg border border-line bg-surface p-4">
 <h1 className="flex items-center gap-2 text-xl font-semibold"><Database size={22}/>{challenge?portableText.otpTitle:local?lc.title:restoreNew?f.restore:t.inspectTitle}</h1>
 <p className="rounded-app-md border border-line bg-surface-secondary p-3 text-sm leading-6 text-content-secondary">{challenge?portableText.otpInstruction:local?lc.notice:restoreNew?f.notice:t.inspectInfo}</p>
 {challenge?<form className="space-y-4" onSubmit={e=>{e.preventDefault();void confirmCode()}}>
 <label className="block text-sm font-medium">{portableText.otpCode}<input className={field+' mt-2 text-center text-2xl tracking-[0.45em] tabular-nums'} dir="ltr" autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={6} disabled={busy} value={otp} onChange={e=>setOtp(e.target.value.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[^0-9]/g,'').slice(0,6))}/></label>
 <button type="submit" className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-on-brand disabled:opacity-50" disabled={busy||otp.length!==6}>{portableText.otpConfirm}</button>
 <button type="button" className="w-full rounded-lg border border-line px-4 py-2 text-sm" disabled={busy} onClick={()=>void cancelCode()}>{portableText.otpCancel}</button>
 </form>:<form className="space-y-3" onSubmit={e=>{e.preventDefault();void submit()}}><fieldset disabled={busy||prepared} className="space-y-3">
 {!local&&mode!=='new'&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={restoreNew} onChange={e=>{setRestoreNew(e.target.checked);setResult(null)}}/>{f.restore}</label>}
 <div className="space-y-2"><button type="button" className="w-full rounded-lg border border-line px-4 py-2 text-sm" onClick={()=>void choose()}>{t.chooseFile}</button>{selection&&<p className="break-all text-xs" dir="ltr">{selection.name}</p>}</div><fieldset disabled={!selection} className="space-y-3"><label className="block text-sm">{t.username}<input className={field} dir="ltr" autoComplete="username" value={username} maxLength={256} onChange={e=>setUsername(e.target.value)}/></label>
 <label className="block text-sm">{t.password}<input className={field} dir="ltr" type="password" autoComplete="current-password" maxLength={512} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <label className="block text-sm">{t.key}<input className={field} dir="ltr" type="password" autoComplete="off" maxLength={49} value={recoveryKey} onChange={e=>setKey(e.target.value.trim())}/></label>
 {local&&<><label className="flex gap-2 text-sm"><input type="checkbox" checked={sameCredentials} onChange={e=>{setSameCredentials(e.target.checked);setCurrentPassword('');setCurrentUsername('')}}/>{t.sameCredentials}</label>{!sameCredentials&&<>{prelocal&&<label className="block text-sm">{t.currentUsername}<input className={field} dir="ltr" autoComplete="username" maxLength={32} value={currentUsername} onChange={e=>setCurrentUsername(e.target.value)}/></label>}<label className="block text-sm">{lc.current}<input className={field} dir="ltr" type="password" autoComplete="current-password" maxLength={512} value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label></>}<label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{lc.confirm}</label></>}
 {!local&&restoreNew&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t.restoreConfirm}</label>}<button type="submit" className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-on-brand disabled:opacity-50" disabled={busy||prepared||!valid}>{local?lc.title:restoreNew?f.restore:t.inspect}</button>
 </fieldset></fieldset></form>}{busy&&<p role="status">{t.working}</p>}
 {result?.status==='FAILED'&&<p role="alert" className="text-sm text-danger">{errorText[result.reason]}</p>}{result?.status==='CANCELLED'&&<p role="status">{t.cancelled}</p>}
 {result?.status==='VERIFIED'&&<div role="status" className="space-y-2 rounded-lg border border-line p-4 text-sm"><strong>{t.verified}</strong><p>{t.created}: {new Date(result.createdAt).toLocaleString()}</p><p>{t.noActivation}</p></div>}
 {prepared&&<p role="status" className="rounded-lg border border-line p-4 text-sm">{local?lc.prepared:f.prepared}</p>}
 {!busy&&!prepared&&!challenge&&<Link className="text-sm text-brand underline" to={local&&!prelocal?"/backup":"/startup"}>{t.back}</Link>}</section></main>
}
