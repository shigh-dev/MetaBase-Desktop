import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, ArrowLeft, KeyRound, ShieldCheck, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { UiDialog } from '../../../components/ui/UiDialog'
import RecoveryCodeInput from '../../password-recovery/components/RecoveryCodeInput'
import { RECOVERY_NS } from '../../password-recovery/translations'
import { isAuthPasswordInput } from '../../../../../shared/contracts/auth'
import { isRecoveryCode } from '../../../../../shared/contracts/password-recovery'
import { FACTORY_RESET_METHODS as M, FACTORY_RESET_PHRASE } from '../../../../../shared/contracts/factory-reset'
import type { FactoryResetError, FactoryResetGrant, FactoryResetQueued, FactoryResetResult } from '../../../../../shared/contracts/factory-reset'

const field = 'h-11 w-full rounded-app-md border border-line bg-field px-3 text-sm text-content outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-50'
const secondary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md border border-line px-3 py-2 text-sm font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md bg-brand px-4 py-2 text-sm font-semibold text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const danger = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md border border-danger bg-danger/10 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/20 focus-visible:outline-2 focus-visible:outline-danger disabled:opacity-50'

async function invoke<T>(method: string,payload: unknown): Promise<FactoryResetResult<T>> {
  try {
    const result = await window.api.rpc.invoke<FactoryResetResult<T>>(method,payload)
    if (result && (result.ok === true || result.ok === false)) return result
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    if (message === 'BUSY' || message === 'RATE_LIMITED' || message === 'ACCESS_DENIED')
      return {ok:false,error:message}
  }
  return {ok:false,error:'UNAVAILABLE'}
}

export default function FactoryResetDialog({onClose}:{onClose:()=>void}): React.JSX.Element {
  const {t} = useTranslation('settings')
  const {t: recovery} = useTranslation(RECOVERY_NS)
  const f = (key:string) => t('factoryReset.'+key)
  const [step,setStep] = useState<'password'|'code'|'queued'>('password')
  const [password,setPassword] = useState('')
  const [code,setCode] = useState('')
  const [confirmation,setConfirmation] = useState('')
  const [error,setError] = useState<FactoryResetError|null>(null)
  const [busy,setBusy] = useState(false)
  const [grant,setGrant] = useState<FactoryResetGrant|null>(null)
  const [remaining,setRemaining] = useState(0)
  const alive = useRef(false)
  const pending = useRef(false)
  const token = useRef<string|null>(null)
  useEffect(()=>{
    alive.current=true
    return ()=>{
      alive.current=false
      if(token.current) void invoke(M.CANCEL,{token:token.current})
      token.current=null
    }
  },[])
  function clearGrant(): void {
    const old=token.current
    token.current=null
    if(old) void invoke(M.CANCEL,{token:old})
    setGrant(null);setCode('');setConfirmation('');setRemaining(0)
  }
  useEffect(()=>{
    if(!grant)return
    const deadline=performance.now()+grant.expiresInMs
    function tick():void {
      const value=Math.max(0,Math.ceil((deadline-performance.now())/1000))
      setRemaining(value)
      if(value===0&&!pending.current){
        const old=token.current
        token.current=null
        if(old) void invoke(M.CANCEL,{token:old})
        setGrant(null);setCode('');setConfirmation('');setStep('password');setError('EXPIRED')
      }
    }
    tick()
    const interval=window.setInterval(tick,1000)
    return ()=>window.clearInterval(interval)
  },[grant])
  function cancel():void {
    if(pending.current||step==='queued')return
    clearGrant();setPassword('');onClose()
  }
  function back():void {
    if(pending.current)return
    clearGrant();setStep('password');setError(null)
  }
  async function submit(event:FormEvent<HTMLFormElement>):Promise<void>{
    event.preventDefault()
    if(pending.current||step==='queued')return
    if(step==='password'&&!isAuthPasswordInput(password))return
    if(step==='code'&&(!grant||!token.current||!isRecoveryCode(code)||confirmation!==FACTORY_RESET_PHRASE||remaining===0))return
    pending.current=true;setBusy(true);setError(null)
    try{
      if(step==='password'){
        const value=password;setPassword('')
        const result=await invoke<FactoryResetGrant>(M.BEGIN,{password:value})
        if(!alive.current){if(result.ok)void invoke(M.CANCEL,{token:result.data.token});return}
        if(!result.ok){setError(result.error);return}
        token.current=result.data.token;setGrant(result.data);setRemaining(Math.ceil(result.data.expiresInMs/1000));setStep('code')
      }else{
        const value=token.current!
        const result=await invoke<FactoryResetQueued>(M.COMMIT,{token:value,code,confirmation:FACTORY_RESET_PHRASE})
        if(!alive.current)return
        clearGrant()
        if(!result.ok){setStep('password');setError(result.error);return}
        setStep('queued')
      }
    }finally{pending.current=false;if(alive.current)setBusy(false)}
  }
  const special=error==='COOLDOWN'||error==='UNSAFE_STORAGE'||error==='SCHEMA_MISMATCH'
  return (
    <UiDialog open title={<span className="flex items-center gap-2"><ShieldCheck size={19} className="text-danger" aria-hidden />{f('title')}</span>}
      closeLabel={f('cancel')} onCancel={cancel}>
      {step==='queued'?
        <div role="status" className="space-y-2 py-2 text-center">
          <ShieldCheck size={34} className="mx-auto text-brand" aria-hidden />
          <h3 className="font-semibold">{f('queued')}</h3><p className="text-sm text-content-secondary">{f('reopen')}</p>
        </div>:
        <form onSubmit={event=>void submit(event)} className="space-y-4" noValidate aria-busy={busy}>
          <div className="flex gap-3 rounded-app-md border border-danger/30 bg-danger/5 p-3">
            <AlertTriangle size={20} className="shrink-0 text-danger" aria-hidden />
            <div className="space-y-1 text-sm"><p className="font-semibold text-danger">{f('warning')}</p>
              <p className="text-content-secondary">{f('scope')}</p><p className="text-content-secondary">{f('backup')}</p></div>
          </div>
          {step==='password'?
            <label className="block space-y-2"><span className="text-sm font-medium">{f('password')}</span>
              <input autoFocus type="password" autoComplete="current-password" dir="ltr" className={field} maxLength={512}
                value={password} onChange={e=>{setPassword(e.target.value);setError(null)}} disabled={busy} />
            </label>:
            <div className="space-y-3">
              <RecoveryCodeInput autoFocus label={f('code')} value={code} onChange={setCode} disabled={busy} />
              <p className="text-xs text-content-secondary">{t('factoryReset.expires',{seconds:remaining})}</p>
              <label className="block space-y-2"><span className="text-sm font-medium">{f('confirmation')}</span>
                <input value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={busy} dir="ltr" spellCheck={false}
                  autoComplete="off" maxLength={5} className={field} placeholder={FACTORY_RESET_PHRASE} />
              </label>
            </div>}
          {error&&<p role="alert" className="text-sm text-danger">{special?f('errors.'+error):recovery('errors.'+error)}</p>}
          <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3">
            <button type="button" className={secondary} disabled={busy} onClick={step==='code'?back:cancel}>
              <ArrowLeft size={16} className="rtl:rotate-180" aria-hidden />{f(step==='code'?'back':'cancel')}
            </button>
            <button type="submit" className={step==='code'?danger:primary}
              disabled={busy||(step==='password'?!isAuthPasswordInput(password):!isRecoveryCode(code)||confirmation!==FACTORY_RESET_PHRASE||remaining===0)}>
              {step==='code'?<Trash2 size={16} aria-hidden />:<KeyRound size={16} aria-hidden />}
              {f(busy?'working':step==='code'?'confirm':'continue')}
            </button>
          </div>
        </form>}
    </UiDialog>
  )
}
