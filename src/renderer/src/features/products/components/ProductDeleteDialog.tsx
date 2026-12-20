// src/renderer/src/features/products/components/ProductDeleteDialog.tsx

import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, RefreshCw, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { ProductDeletePreview, ProductRecord } from '../../../../../shared/contracts/products'
import { productErrorKey, productsApi } from '../hooks/useProducts'

interface Props {
  product: ProductRecord
  onClose: () => void
  onDeleted: () => void
}

const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export default function ProductDeleteDialog({ product, onClose, onDeleted }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('products')
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef(false)
  const lock = useRef(false)
  const headingId = useId()
  const descriptionId = useId()
  const [revision, setRevision] = useState(0)
  const [preview, setPreview] = useState<ProductDeletePreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = { productId: product.id, version: product.version }
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    active.current = true
    const element = dialog.current
    if (element && !element.open) element.showModal()
    const unsubscribe = window.api.businessEvents.subscribe(event => {
      if (event.topics.some(topic => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        active.current = false
        closeRef.current()
      }
    })
    return () => { active.current = false; unsubscribe(); if (element?.open) element.close() }
  }, [])

  useEffect(() => {
    let cancelled = false
    setPreview(null)
    setError(null)
    setConfirmed(false)
    void productsApi.deletePreview({ productId: product.id, version: product.version }).then(result => {
      if (!cancelled && active.current) setPreview(result)
    }).catch((caught: unknown) => { if (!cancelled && active.current) setError(productErrorKey(caught)) })
    return () => { cancelled = true }
  }, [product.id, product.version, revision])

  function close(): void { if (!lock.current) onClose() }

  function retry(): void {
    if (lock.current) return
    if (error === 'errors.conflict' || error === 'errors.notFound') { onClose(); return }
    setPreview(null)
    setError(null)
    setConfirmed(false)
    setRevision(value => value + 1)
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (lock.current || !confirmed || !preview || error || preview.version !== product.version || preview.productId !== product.id) return
    lock.current = true
    setBusy(true)
    try {
      await productsApi.delete({ ...request, fingerprint: preview.fingerprint, confirmed: true })
    } catch (caught: unknown) {
      if (active.current) {
        const key = productErrorKey(caught)
        setError(key)
        setPreview(null)
        setConfirmed(false)
        toast.error(t(key))
      }
      return
    } finally { lock.current = false; if (active.current) setBusy(false) }
    if (active.current) { toast.success(t(preview.mode === 'REVERSE_OPENING' ? 'deletion.reversed' : 'messages.deleted')); onDeleted() }
  }

  return (
    <dialog ref={dialog} aria-labelledby={headingId} aria-describedby={descriptionId} dir={i18n.language.startsWith('en') ? 'ltr' : 'rtl'}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-xl backdrop:bg-black/60"
      onCancel={event => { event.preventDefault(); close() }}>
      <form onSubmit={event => void submit(event)} className="space-y-3 p-4" aria-busy={busy}>
        <header className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-app-md bg-danger/10 text-danger"><Trash2 size={21} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 id={headingId} className="text-lg font-semibold">{t('deletion.title')}</h2>
            <p className="break-words text-sm text-content-secondary">{product.name} · <bdi>{product.code}</bdi></p>
          </div>
          <button type="button" autoFocus disabled={busy} onClick={close} aria-label={t('actions.cancel')} className={`${button} size-10 px-0`}><X size={18} aria-hidden="true" /></button>
        </header>
        <div id={descriptionId} className="flex items-start gap-3 rounded-app-md border border-danger/30 bg-danger/5 p-3">
          <AlertTriangle size={20} className="shrink-0 text-danger" aria-hidden="true" />
          <div className="space-y-1"><p className="text-sm font-semibold text-danger">{t('deletion.warning')}</p><p className="text-sm text-content-secondary">{t(preview?.mode === 'REVERSE_OPENING' ? 'deletion.reverseDescription' : 'deletion.description')}</p></div>
        </div>
        {error ? <div role="alert" className="space-y-2 rounded-app-sm border border-line p-3 text-sm text-danger">
          <p>{t(error)}</p><button type="button" disabled={busy} onClick={retry} className={`${button} text-content`}><RefreshCw size={15} aria-hidden="true" />{t('actions.retry')}</button>
        </div> : preview ? <>
          <dl className="divide-y divide-line rounded-app-md border border-line px-3 text-sm">
            {([['openings', preview.openingCount], ['variants', preview.variantCount], ['barcodes', preview.barcodeCount], ['media', preview.mediaCount], ['prices', preview.priceCount]] as const).map(([key, count]) => (
              <div key={key} className="flex items-center justify-between gap-3 py-2.5"><dt className="text-content-secondary">{t(`deletion.${key}`)}</dt><dd className="font-semibold tabular-nums">{count.toLocaleString(i18n.language)}</dd></div>
            ))}
          </dl>
          {preview.mediaCount > 0 && <p className="text-xs text-content-secondary">{t('deletion.mediaRetention')}</p>}
          <label className="flex cursor-pointer items-start gap-2 rounded-app-sm border border-line p-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-brand" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />{t(preview.mode === 'REVERSE_OPENING' ? 'deletion.reverseConfirm' : 'deletion.confirm')}</label>
        </> : <p role="status" className="text-sm text-content-secondary">{t('deletion.checking')}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={close} disabled={busy} className={`${button} hover:bg-surface-secondary`}>{t('actions.cancel')}</button>
          <button type="submit" disabled={busy || !confirmed || !preview || error !== null} className={`${button} border-transparent bg-red-700 text-white hover:bg-red-800`}><Trash2 size={16} aria-hidden="true" />{t(busy ? 'deletion.deleting' : 'deletion.title')}</button>
        </footer>
      </form>
    </dialog>
  )
}
