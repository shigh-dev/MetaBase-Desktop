import { useState, type FormEvent } from 'react'
import { Check, Pencil, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PROFILE_LIMITS, isProfileUpdate, type UserProfileRecord, type UserProfileUpdateRequest } from '../../../../../shared/contracts/user-profile/user-profile'

type Field = 'firstName' | 'lastName' | 'displayName' | 'username' | 'email' | 'phoneE164' | 'bio'
const fields: {name: Field;max: number;type: string;direction?: 'ltr'}[] = [
  {name:'firstName',max:PROFILE_LIMITS.name,type:'text'}, {name:'lastName',max:PROFILE_LIMITS.name,type:'text'},
  {name:'displayName',max:PROFILE_LIMITS.displayName,type:'text'}, {name:'username',max:32,type:'text',direction:'ltr'},
  {name:'email',max:PROFILE_LIMITS.email,type:'email',direction:'ltr'}, {name:'phoneE164',max:16,type:'tel',direction:'ltr'},
  {name:'bio',max:PROFILE_LIMITS.bio,type:'text'}
]
const inputClass = 'min-h-10 w-full rounded-app-sm border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus:border-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60'
const iconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-app-sm border border-line text-content transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
function draftFrom(profile: UserProfileRecord): Record<Field,string> { return {firstName:profile.firstName ?? '',lastName:profile.lastName ?? '',displayName:profile.displayName,username:profile.username,email:profile.email ?? '',phoneE164:profile.phoneE164 ?? '',bio:profile.bio ?? ''} }
export default function ProfileEditForm({profile,busy,onSave}: {profile: UserProfileRecord;busy:boolean;onSave:(request:UserProfileUpdateRequest)=>Promise<boolean>}): React.JSX.Element {
  const {t} = useTranslation('user-profile')
  const [draft,setDraft] = useState<Record<Field,string> | null>(null)
  const [base,setBase] = useState<{userVersion:number;profileVersion:number} | null>(null)
  const [password,setPassword] = useState('')
  const [invalid,setInvalid] = useState(false)
  const sensitive = draft !== null && (draft.username.trim() !== profile.username || (draft.email.trim().toLowerCase() || null) !== (profile.email?.toLowerCase() ?? null) || (draft.phoneE164.trim() || null) !== profile.phoneE164)
  const start = (): void => { setDraft(draftFrom(profile));setBase({userVersion:profile.userVersion,profileVersion:profile.profileVersion});setInvalid(false);setPassword('') }
  const cancel = (): void => {setDraft(null);setBase(null);setPassword('');setInvalid(false)}
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!draft || !base || busy) return
    const nullable = (name:Field): string | null => draft[name].trim() || null
    const request: UserProfileUpdateRequest = {...base,firstName:nullable('firstName'),lastName:nullable('lastName'),displayName:draft.displayName.trim(),username:draft.username.trim(),email:nullable('email')?.toLowerCase() ?? null,phoneE164:nullable('phoneE164'),bio:nullable('bio'),currentPassword:sensitive ? password : null}
    if (!isProfileUpdate(request) || (sensitive && !password)) {setInvalid(true);return}
    setInvalid(false)
    setPassword('')
    if (await onSave(request)) cancel()
  }
  return <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-4">
    <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-base font-semibold text-content">{t('personal')}</h2>
      {!draft && <button type="button" className={iconButton} disabled={busy} title={t('edit')} aria-label={t('edit')} onClick={start}><Pencil size={17} strokeWidth={1.8} aria-hidden="true"/></button>}
    </div>
    {draft ? <form onSubmit={event=>void submit(event)} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">{fields.map(field=><label key={field.name} className={`block min-w-0 ${field.name === 'bio' ? 'sm:col-span-2' : ''}`}>
        <span className="mb-1.5 block text-xs font-medium text-content-secondary">{t(field.name)}</span>
        {field.name === 'bio' ? <textarea dir="auto" className={`${inputClass} min-h-24 resize-y`} maxLength={field.max} value={draft[field.name]} disabled={busy} onChange={e=>setDraft({...draft,[field.name]:e.target.value})}/> : <input dir={field.direction ?? 'auto'} className={inputClass} type={field.type} maxLength={field.max} required={field.name === 'username' || field.name === 'displayName'} value={draft[field.name]} disabled={busy} autoComplete={field.name === 'username' ? 'username' : field.name === 'email' ? 'email' : field.name === 'phoneE164' ? 'tel' : 'off'} onChange={e=>setDraft({...draft,[field.name]:e.target.value})}/>}
      </label>)}</div>
      {sensitive && <label className="block"><span className="mb-1.5 block text-xs font-medium text-content-secondary">{t('password')}</span><input type="password" autoComplete="current-password" maxLength={512} required dir="ltr" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)} className={inputClass}/></label>}
      {invalid && <p role="alert" className="text-sm text-danger">{t('invalid')}</p>}
      {base && (base.userVersion !== profile.userVersion || base.profileVersion !== profile.profileVersion) && <p role="alert" className="text-sm text-danger">{t('conflict')}</p>}
      <div className="flex justify-end gap-2"><button type="button" onClick={cancel} className={iconButton} title={t('cancel')} aria-label={t('cancel')} disabled={busy}><X size={18} aria-hidden="true"/></button><button type="submit" className={`${iconButton} border-brand text-brand`} title={t('save')} aria-label={t('save')} disabled={busy || (base !== null && (base.userVersion !== profile.userVersion || base.profileVersion !== profile.profileVersion))}><Check size={18} aria-hidden="true"/></button></div>
    </form> : <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">{fields.filter(field=>field.name !== 'bio').map(field=><div key={field.name} className="min-w-0"><dt className="text-xs text-content-muted">{t(field.name)}</dt><dd dir={field.direction ?? 'auto'} className="mt-1.5 break-words text-sm font-medium text-content">{profile[field.name] || t('notProvided')}</dd></div>)}</dl>}
  </section>
}
