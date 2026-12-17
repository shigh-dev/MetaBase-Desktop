import { useState } from 'react'
import { Camera, Check, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ProfileImageKind } from '../../../../../shared/contracts/user-profile/user-profile-media'

interface Props { kind: ProfileImageKind; present: boolean; busy: boolean; onChange: (kind: ProfileImageKind,operation: 'import' | 'remove') => void }
const button = 'inline-flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-content transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export default function ProfileMediaEditor({kind,present,busy,onChange}: Props): React.JSX.Element {
  const {t} = useTranslation('user-profile')
  const [confirm,setConfirm] = useState(false)
  const edit = t(kind === 'avatar' ? 'editAvatar' : 'editCover')
  const remove = t(kind === 'avatar' ? 'removeAvatar' : 'removeCover')
  return <div className="flex items-center gap-1.5">
    {confirm && present ? <div className="flex items-center gap-1 rounded-app-sm border border-line bg-surface p-1 shadow-sm" role="group" aria-label={remove}>
      <button type="button" className={`${button} text-danger`} title={t('confirmRemove')} aria-label={t('confirmRemove')} disabled={busy} onClick={()=>{setConfirm(false);onChange(kind,'remove')}}><Check size={16} aria-hidden="true"/></button>
      <button type="button" className={button} title={t('cancel')} aria-label={t('cancel')} disabled={busy} onClick={()=>setConfirm(false)}><X size={16} aria-hidden="true"/></button>
    </div> : <>
      <button type="button" className={button} title={edit} aria-label={edit} disabled={busy} onClick={()=>onChange(kind,'import')}><Camera size={17} strokeWidth={1.8} aria-hidden="true"/></button>
      {present && <button type="button" className={`${button} hover:text-danger`} title={remove} aria-label={remove} disabled={busy} onClick={()=>setConfirm(true)}><Trash2 size={16} strokeWidth={1.8} aria-hidden="true"/></button>}
    </>}
  </div>
}
