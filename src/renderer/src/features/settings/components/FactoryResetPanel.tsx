import { useState } from 'react'
import { ShieldAlert, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import FactoryResetDialog from './FactoryResetDialog'

export default function FactoryResetPanel(): React.JSX.Element {
  const { t } = useTranslation('settings')
  const [open,setOpen] = useState(false)
  return (
    <section className="mb-panel rounded-app-lg border border-danger/30 bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-app-md bg-danger/10 text-danger">
            <ShieldAlert size={22} aria-hidden />
          </div>
          <div>
            <h2 className="text-base font-semibold text-content">{t('factoryReset.title')}</h2>
            <p className="text-xs text-content-secondary">{t('factoryReset.subtitle')}</p>
          </div>
        </div>
        <button type="button" onClick={()=>setOpen(true)}
          className="inline-flex min-h-10 items-center gap-2 rounded-app-md border border-danger/40 px-3 text-sm font-semibold text-danger hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-danger">
          <Trash2 size={16} aria-hidden />{t('factoryReset.action')}
        </button>
      </div>
      {open && <FactoryResetDialog onClose={()=>setOpen(false)} />}
    </section>
  )
}
