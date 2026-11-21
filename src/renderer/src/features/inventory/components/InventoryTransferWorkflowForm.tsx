import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { InventoryTransferRecord, InventoryTransferLineListRequest, InventoryTransferLineRecord } from '../../../../../shared/contracts/inventory-transfers'
import {
  isInventoryTransferAddLineRequest, isInventoryTransferShipRequest,
  isInventoryTransferReceiveRequest, isInventoryTransferVersionRequest
} from '../../../../../shared/contracts/inventory-transfers'
import { inventoryApi, inventoryRpc, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryMutation, useInventoryPage } from '../hooks/useInventoryResources'
import { INVENTORY_TRANSFER_SHIPMENTS_METHOD } from '../../../../../shared/contracts/inventory-shipments'
import type { InventoryTransferShipmentListRequest, InventoryTransferShipmentListResult } from '../../../../../shared/contracts/inventory-shipments'
import InventoryWorkflowFeedback, { InventoryExplicitConfirmation } from './InventoryWorkflowFeedback'

export interface InventoryTransferWorkflowFormProps {
  readonly identityKey: string
  readonly transfer: InventoryTransferRecord
  readonly canManageSource: boolean
  readonly canManageDestination: boolean
  readonly canApprove: boolean
  readonly onSaved: (record: InventoryTransferRecord) => void
  readonly onCancel: () => void
}
type TransferAction = 'ADD_LINE' | 'SUBMIT' | 'APPROVE' | 'SHIP' | 'RECEIVE'
export default function InventoryTransferWorkflowForm({ identityKey, transfer, canManageSource,
  canManageDestination, canApprove, onSaved, onCancel }: InventoryTransferWorkflowFormProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [mode, setMode] = useState<TransferAction>('ADD_LINE')
  const [page, setPage] = useState(1)
  const [shipmentPage, setShipmentPage] = useState(1)
  const [confirmed, setConfirmed] = useState(false)
  const [lineKey, setLineKey] = useState('')
  const [lineId, setLineId] = useState('')
  const [productId, setProductId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [quantityScale, setQuantityScale] = useState(6)
  const [lotId, setLotId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [binId, setBinId] = useState('')
  const [shipmentId, setShipmentId] = useState('')
  const [entryKey, setEntryKey] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = useInventoryMutation()
  useEffect(() => { setMode('ADD_LINE'); setPage(1); setConfirmed(false); setLineKey(''); setLineId('');
    setProductId(''); setVariantId(''); setUnitId(''); setQuantity(''); setQuantityScale(6);
    setLotId(''); setLocationId(''); setBinId(''); setShipmentId(''); setShipmentPage(1); setEntryKey('');
    setValidationError(null); mutation.clearError() }, [identityKey, transfer.id])
  const query = useMemo<InventoryTransferLineListRequest>(() => ({ transferId: transfer.id, page, pageSize: 25 }), [transfer.id, page])
  const lines = useInventoryPage(identityKey, query, inventoryApi.transferLines,
    (row) => !!row.id && !!row.productId && !!row.unitId, transfer.version)
  const selectedLine: InventoryTransferLineRecord | undefined = lines.items.find((row) => row.id === lineId)
  const shipmentQuery = useMemo<InventoryTransferShipmentListRequest | null>(
    () => canManageDestination && mode === 'RECEIVE'
      ? { transferId: transfer.id, page: shipmentPage, pageSize: 50 }
      : null,
    [transfer.id, canManageDestination, mode, shipmentPage]
  )
  const shipments = useInventoryPage(identityKey, shipmentQuery,
    (request): Promise<InventoryTransferShipmentListResult> => inventoryRpc(
      INVENTORY_TRANSFER_SHIPMENTS_METHOD, request),
    (row, request) => row.stockTransferId === request.transferId &&
      typeof row.remainingQuantityScaled === 'string' &&
      row.remainingQuantityScaled !== '' &&
      row.quantityScale >= 0 && row.quantityScale <= 18,
    transfer.version
  )
  const selectedShipment = shipments.items.find((row) => row.id === shipmentId)

  const allowed: readonly TransferAction[] = transfer.status === 'DRAFT' ? ['ADD_LINE', 'SUBMIT'] :
    transfer.status === 'PENDING_APPROVAL' ? ['APPROVE'] :
      ['APPROVED', 'PARTIALLY_SHIPPED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status) ? ['SHIP', 'RECEIVE'] : []
  // A refreshed transfer may move from DRAFT to APPROVED: keep the action in sync.
  useEffect(() => {
    if (allowed.length > 0 && !allowed.includes(mode)) {
      setMode(allowed[0]); setConfirmed(false); setValidationError(null)
    }
  }, [transfer.status, mode])
  const permitted = (action: TransferAction): boolean => action === 'APPROVE' ? canApprove :
    action === 'RECEIVE' ? canManageDestination : canManageSource
  const commit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!allowed.includes(mode) || !permitted(mode) || mutation.saving) return
    if (!confirmed) { setValidationError('errors.confirmRequired'); return }
    const version = { transferId: transfer.id, expectedVersion: transfer.version }
    if (!isInventoryTransferVersionRequest(version)) { setValidationError('errors.invalidForm'); return }
    setValidationError(null)
    try {
      let updated: InventoryTransferRecord | null
      if (mode === 'ADD_LINE') {
        const request = { ...version, lineKey: lineKey.trim(), productId: productId.trim(),
          productVariantId: variantId.trim(), unitId: unitId.trim(), quantityScaled: quantity.trim(),
          quantityScale, ...(lotId.trim() ? { sourceLotId: lotId.trim() } : {}) }
        if (!isInventoryTransferAddLineRequest(request)) { setValidationError('errors.invalidForm'); return }
        updated = await mutation.execute(async () => { await inventoryApi.addTransferLine(request); return inventoryApi.transfer(transfer.id) })
      } else if (mode === 'SUBMIT') updated = await mutation.execute(() => inventoryApi.submitTransfer(version))
      else if (mode === 'APPROVE') updated = await mutation.execute(() => inventoryApi.approveTransfer(version))
      else if (mode === 'SHIP') {
        const request = { ...version, transferLineId: lineId, shipmentLineKey: entryKey.trim(),
          quantityScaled: quantity.trim(), ...(locationId.trim() ? { storageLocationId: locationId.trim() } : {}),
          ...(binId.trim() ? { storageBinId: binId.trim() } : {}), ...(lotId.trim() ? { lotId: lotId.trim() } : {}) }
        if (!selectedLine || !isInventoryTransferShipRequest(request)) { setValidationError('errors.invalidForm'); return }
        updated = await mutation.execute(() => inventoryApi.shipTransfer(request))
      } else {
        const request = { ...version, shipmentId: shipmentId.trim(), receiptLineKey: entryKey.trim(),
          acceptedQuantityScaled: quantity.trim(), ...(locationId.trim() ? { storageLocationId: locationId.trim() } : {}),
          ...(binId.trim() ? { storageBinId: binId.trim() } : {}) }
        if (!selectedShipment || !isInventoryTransferReceiveRequest(request) ||
          BigInt(request.acceptedQuantityScaled) > BigInt(selectedShipment.remainingQuantityScaled)) {
          setValidationError('errors.invalidForm'); return
        }
        updated = await mutation.execute(() => inventoryApi.receiveTransfer(request))
      }
      if (!updated || updated.id !== transfer.id) { setValidationError('errors.invalidResponse'); return }
      setConfirmed(false); setEntryKey(''); setQuantity(''); setLineId(''); setShipmentId(''); lines.refresh(); shipments.refresh(); onSaved(updated)
    } catch { /* hook exposes any failed remote operation */ }
  }
  return <form onSubmit={(event) => void commit(event)} className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('forms.transferWorkflow')}>
    <h2 className="text-lg font-bold">{t('forms.transferWorkflow')} · <span dir="ltr">{transfer.transferCode}</span></h2>
    <p className="text-sm">{t('fields.status')}: {t(`transferStatuses.${transfer.status}`)} · {t('fields.version')}: {transfer.version}</p>
    <label className="block text-sm">{t('fields.action')}<select className={inventoryUiControl} value={allowed.includes(mode) ? mode : (allowed[0] ?? '')}
      onChange={(event) => { setMode(event.target.value as TransferAction); setConfirmed(false); setValidationError(null) }} disabled={allowed.length === 0}>
      {allowed.map((option) => <option key={option} value={option}>{t(`transferActions.${option}`)}</option>)}
    </select></label>
    {allowed.length === 0 && <p className="text-sm text-content-secondary">{t('messages.noActions')}</p>}
    {allowed.includes(mode) && <>
      {mode === 'ADD_LINE' && <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">{t('fields.lineKey')}<input className={inventoryUiControl} dir="ltr" value={lineKey} maxLength={80} onChange={(e) => setLineKey(e.target.value)} /></label>
        <label className="text-sm">{t('fields.productId')}<input className={inventoryUiControl} dir="ltr" value={productId} maxLength={36} onChange={(e) => setProductId(e.target.value)} /></label>
        <label className="text-sm">{t('fields.variantId')}<input className={inventoryUiControl} dir="ltr" value={variantId} maxLength={36} onChange={(e) => setVariantId(e.target.value)} /></label>
        <label className="text-sm">{t('fields.unitId')}<input className={inventoryUiControl} dir="ltr" value={unitId} maxLength={36} onChange={(e) => setUnitId(e.target.value)} /></label>
      </div>}
      {mode === 'SHIP' && <label className="block text-sm">{t('fields.transferLine')}<select className={inventoryUiControl} value={lineId} onChange={(e) => { setLineId(e.target.value); setQuantity('') }}>
        <option value="">{t('placeholders.selectLine')}</option>{lines.items.map((row) => <option key={row.id} value={row.id}>{row.lineKey} · {row.productId} · {inventoryFormatScaled(row.requestedQuantityScaled, row.quantityScale)}</option>)}
      </select></label>}
      {mode === 'RECEIVE' && <div className="space-y-2">
        <label className="block text-sm">{t('fields.shipmentId')} *
          <select className={inventoryUiControl} dir="ltr" value={shipmentId}
            onChange={(e) => { setShipmentId(e.target.value); setQuantity(''); setConfirmed(false) }}>
            <option value="">{t('placeholders.selectLine')}</option>
            {shipments.items.filter((item) => item.remainingQuantityScaled !== '0').map((item) =>
              <option key={item.id} value={item.id}>
                {item.shipmentLineKey} · {item.id} · {inventoryFormatScaled(item.remainingQuantityScaled, item.quantityScale)}
              </option>)}
          </select>
        </label>
        {shipments.loading && <p role="status" className="text-sm">{t('messages.loading')}</p>}
        {shipments.error && <p role="alert" className="text-sm text-danger">{t(shipments.error)}</p>}
        {!shipments.loading && !shipments.error && shipments.total === 0 &&
          <p role="status" className="text-sm">{t('messages.empty')}</p>}
        <div className="flex items-center gap-3 text-sm">
          <button type="button" className={inventoryUiButton} disabled={shipmentPage <= 1 || shipments.loading}
            onClick={() => { setShipmentPage((v) => v - 1); setShipmentId('') }}>{t('actions.previous')}</button>
          <span>{shipmentPage} / {Math.max(1, Math.ceil(shipments.total / 50))}</span>
          <button type="button" className={inventoryUiButton}
            disabled={shipmentPage * 50 >= shipments.total || shipments.loading}
            onClick={() => { setShipmentPage((v) => v + 1); setShipmentId('') }}>{t('actions.next')}</button>
          <button type="button" className={inventoryUiButton} disabled={shipments.loading}
            onClick={shipments.refresh}>{t('actions.refresh')}</button>
        </div>
      </div>}
      {(mode === 'SHIP' || mode === 'RECEIVE') && <label className="block text-sm">{t('fields.entryKey')} *<input className={inventoryUiControl} dir="ltr" maxLength={80} value={entryKey}
        onChange={(e) => setEntryKey(e.target.value)} /></label>}
      {(['ADD_LINE', 'SHIP', 'RECEIVE'] as const).includes(mode as 'ADD_LINE' | 'SHIP' | 'RECEIVE') && <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">{t('fields.quantityScaled')} *<input className={inventoryUiControl} dir="ltr" inputMode="numeric" value={quantity}
          onChange={(e) => setQuantity(e.target.value)} placeholder={t('placeholders.scaledQuantity')} /></label>
        {mode === 'ADD_LINE' && <label className="text-sm">{t('fields.quantityScale')}<input type="number" min={0} max={18} step={1} className={inventoryUiControl}
          value={quantityScale} onChange={(e) => setQuantityScale(Number(e.target.value))} /></label>}
      </div>}
      {(mode === 'SHIP' || mode === 'RECEIVE') && <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">{t('fields.locationOptional')}<input className={inventoryUiControl} dir="ltr" maxLength={36} value={locationId} onChange={(e) => setLocationId(e.target.value)} /></label>
        <label className="text-sm">{t('fields.binOptional')}<input className={inventoryUiControl} dir="ltr" maxLength={36} value={binId} onChange={(e) => setBinId(e.target.value)} /></label>
      </div>}
      {(mode === 'ADD_LINE' || mode === 'SHIP') && <label className="block text-sm">{t('fields.lotOptional')}<input className={inventoryUiControl} dir="ltr" maxLength={36} value={lotId}
        onChange={(e) => setLotId(e.target.value)} /></label>}
      {(mode === 'SHIP' || mode === 'RECEIVE') && <p className="text-xs text-content-secondary">{t('messages.shipmentReferenceHelp')}</p>}
      <InventoryExplicitConfirmation checked={confirmed} onChange={setConfirmed} disabled={mutation.saving}/>
      <button type="submit" className={inventoryUiButton} disabled={!permitted(mode) || mutation.saving || !confirmed}>{t(`transferActions.${mode}`)}</button>
    </>}
    {lines.loading && <p role="status">{t('messages.loading')}</p>}{lines.error && <p role="alert">{t(lines.error)}</p>}
    <div className="flex gap-2"><button type="button" className={inventoryUiButton} disabled={page <= 1} onClick={() => { setPage((p) => p - 1); setLineId('') }}>{t('actions.previous')}</button>
      <span>{page} / {Math.max(1, Math.ceil(lines.total / 25))}</span><button type="button" className={inventoryUiButton}
        disabled={page * 25 >= lines.total} onClick={() => { setPage((p) => p + 1); setLineId('') }}>{t('actions.next')}</button></div>
    <InventoryWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    <button type="button" className={inventoryUiButton} onClick={onCancel}>{t('actions.close')}</button>
  </form>
}
