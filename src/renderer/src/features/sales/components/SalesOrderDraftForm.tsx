// src\renderer\src\features\sales\components\SalesOrderDraftForm.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateSalesOrderRequest,
  isReplaceDraftSalesOrderRequest } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderRecord, SalesOrderLineDraft, CreateSalesOrderRequest,
  ReplaceDraftSalesOrderRequest } from
  '../../../../../shared/contracts/sales/sales-orders'
import { salesOrderApi, salesUiButton, salesUiControl, salesUiCard,
  useSalesOrderMutation } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

type EditableLine = SalesOrderLineDraft
function blankLine(): EditableLine {
  return { lineKey: crypto.randomUUID(), productId: '', productVariantId: '', unitId: '',
    currencyCode: 'AFN', orderedQuantityScaled: '1', quantityScale: 0,
    baseQuantityScale: 0, conversionNumerator: '1', conversionDenominator: '1' }
}
function existingLines(record: SalesOrderRecord | null): EditableLine[] {
  return record ? record.lines.map((line) => ({
    lineKey: line.lineKey, productId: line.productId,
    productVariantId: line.productVariantId, unitId: line.unitId,
    currencyCode: line.currencyCode, orderedQuantityScaled: line.orderedQuantityScaled,
    quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator,
    conversionDenominator: line.conversionDenominator
  })) : [blankLine()]
}

export interface SalesOrderDraftFormProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly initial: SalesOrderRecord | null
  readonly canManage: boolean
  readonly onSaved: (record: SalesOrderRecord) => void
  readonly onCancel: () => void
}

export default function SalesOrderDraftForm({identityKey, scope, initial,
  canManage, onSaved, onCancel}: SalesOrderDraftFormProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [code, setCode] = useState('')
  const [customerPartyId, setCustomerPartyId] = useState('')
  const [fulfillmentWarehouseId, setFulfillmentWarehouseId] = useState('')
  const [description, setDescription] = useState('')
  const [allowPartialDelivery, setAllowPartialDelivery] = useState(true)
  const [lines, setLines] = useState<EditableLine[]>(() => existingLines(initial))
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [formError, setFormError] = useState<string | null>(null)
  const mutation = useSalesOrderMutation()
  const formIdentity = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${initial?.id ?? 'new'}:${initial?.version ?? 0}`
  const activeIdentity = useRef(formIdentity)
  activeIdentity.current = formIdentity
  useEffect(() => {
    activeIdentity.current = formIdentity
    setCode(initial?.orderCode ?? '')
    setCustomerPartyId(initial?.customerPartyId ?? '')
    setFulfillmentWarehouseId(initial?.fulfillmentWarehouseId ?? '')
    setDescription(initial?.description ?? '')
    setAllowPartialDelivery(initial?.allowPartialDelivery ?? true)
    setLines(existingLines(initial))
    setRequestKey(crypto.randomUUID())
    setFormError(null)
    return () => { activeIdentity.current = '' }
  }, [identityKey, scope.legalEntityId, scope.branchId, initial?.id, initial?.version])
  const sameScope = !initial || (initial.legalEntityId === scope.legalEntityId &&
    initial.branchId === scope.branchId && initial.status === 'DRAFT')
  const editable = canManage && sameScope && !mutation.saving
  const setLine = (id: string, field: keyof EditableLine, value: string | number) => {
    setLines((current) => current.map((line) => line.lineKey === id ?
      {...line, [field]: value} : line))
    setRequestKey(crypto.randomUUID())
  }
  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!editable) return
    const fields = {customerPartyId: customerPartyId.trim(),
      fulfillmentWarehouseId: fulfillmentWarehouseId.trim(), description: description.trim(),
      allowPartialDelivery, lines}
    const request = initial ? {...scope, orderId: initial.id, version: initial.version, ...fields} :
      {...scope, orderCode: code.trim().toUpperCase(), idempotencyKey: requestKey, ...fields}
    if (initial ? !isReplaceDraftSalesOrderRequest(request) : !isCreateSalesOrderRequest(request)) {
      setFormError('errors.invalidForm')
      return
    }
    setFormError(null)
    const submittedIdentity = formIdentity
    try {
      const saved = initial ? await mutation.execute(() =>
        salesOrderApi.replaceDraft(request as ReplaceDraftSalesOrderRequest)) :
        await mutation.execute(() => salesOrderApi.create(request as CreateSalesOrderRequest))
      if (activeIdentity.current !== submittedIdentity) return
      if (saved.status !== 'DRAFT' || saved.legalEntityId !== scope.legalEntityId ||
        saved.branchId !== scope.branchId || saved.customerPartyId !== customerPartyId.trim() ||
        saved.version !== (initial ? initial.version + 1 : 1)) {
        setFormError('errors.invalidResponse')
        return
      }
      onSaved(saved)
    } catch { return }
  }
  return <form onSubmit={(event) => void submit(event)} className={`${salesUiCard} space-y-4`}>
    <h3 className="font-semibold">{t(initial ? 'sections.editOrder' : 'sections.createOrder', {
      defaultValue: initial ? 'Edit order draft' : 'Create sales order draft'})}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{t('fields.orderCode', {defaultValue: 'Order code'})} *
        <input className={salesUiControl} required maxLength={64} disabled={!!initial || !editable}
          value={code} onChange={(event) => {setCode(event.target.value.toUpperCase());
            setRequestKey(crypto.randomUUID())}}/></label>
      <label className="text-sm">{t('fields.customerId', {defaultValue: 'Customer ID'})} *
        <input dir="ltr" className={salesUiControl} required maxLength={36} disabled={!editable}
          value={customerPartyId} onChange={(event) => {setCustomerPartyId(event.target.value);
            setRequestKey(crypto.randomUUID())}}/></label>
      <label className="text-sm">{t('fields.warehouseId', {defaultValue: 'Fulfillment warehouse ID'})} *
        <input dir="ltr" className={salesUiControl} required maxLength={36} disabled={!editable}
          value={fulfillmentWarehouseId} onChange={(event) => {setFulfillmentWarehouseId(event.target.value);
            setRequestKey(crypto.randomUUID())}}/></label>
      <label className="text-sm">{t('fields.description', {defaultValue: 'Description'})}
        <textarea className={salesUiControl} rows={2} maxLength={1000} disabled={!editable}
          value={description} onChange={(event) => {setDescription(event.target.value);
            setRequestKey(crypto.randomUUID())}}/></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!editable}
        checked={allowPartialDelivery} onChange={(event) => {setAllowPartialDelivery(event.target.checked);
          setRequestKey(crypto.randomUUID())}}/>
        {t('fields.allowPartialDelivery', {defaultValue: 'Allow partial delivery'})}</label>
    </div>
    <div className="flex items-center justify-between gap-2">
      <h4 className="font-semibold">{t('fields.lines', {defaultValue: 'Order lines'})}</h4>
      <button type="button" className={salesUiButton} disabled={!editable || lines.length >= 100}
        onClick={() => {setLines((current) => [...current, blankLine()]);
          setRequestKey(crypto.randomUUID())}}>{t('actions.addLine', {defaultValue: 'Add line'})}</button>
    </div>
    <div className="space-y-3">{lines.map((line, index) => <fieldset key={line.lineKey}
      className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-3">
      <legend className="text-sm font-semibold">{t('fields.line', {defaultValue: 'Line'})} {index + 1}</legend>
      <label className="text-sm">{t('fields.productId', {defaultValue: 'Product ID'})}
        <input dir="ltr" className={salesUiControl} required maxLength={36} disabled={!editable}
          value={line.productId} onChange={(event) => setLine(line.lineKey, 'productId', event.target.value)}/></label>
      <label className="text-sm">{t('fields.variantId', {defaultValue: 'Variant ID'})}
        <input dir="ltr" className={salesUiControl} required maxLength={36} disabled={!editable}
          value={line.productVariantId} onChange={(event) => setLine(line.lineKey, 'productVariantId', event.target.value)}/></label>
      <label className="text-sm">{t('fields.unitId', {defaultValue: 'Unit ID'})}
        <input dir="ltr" className={salesUiControl} required maxLength={36} disabled={!editable}
          value={line.unitId} onChange={(event) => setLine(line.lineKey, 'unitId', event.target.value)}/></label>
      <label className="text-sm">{t('fields.currency', {defaultValue: 'Currency'})}
        <select className={salesUiControl} disabled={!editable} value={line.currencyCode}
          onChange={(event) => setLine(line.lineKey, 'currencyCode', event.target.value)}>
          <option value="AFN">AFN</option><option value="USD">USD</option></select></label>
      <label className="text-sm">{t('fields.quantityScaled', {defaultValue: 'Scaled quantity (integer)'})}
        <input className={salesUiControl} required inputMode="numeric" dir="ltr"
          pattern="[1-9][0-9]*" disabled={!editable} value={line.orderedQuantityScaled}
          onChange={(event) => setLine(line.lineKey, 'orderedQuantityScaled', event.target.value)}/></label>
      {(['quantityScale', 'baseQuantityScale'] as const).map((field) => <label key={field} className="text-sm">
        {t(`fields.${field}`, {defaultValue: field})}
        <input type="number" min={0} max={18} step={1} className={salesUiControl}
          required disabled={!editable} value={line[field]}
          onChange={(event) => setLine(line.lineKey, field, Number(event.target.value))}/></label>)}
      {(['conversionNumerator', 'conversionDenominator'] as const).map((field) => <label key={field} className="text-sm">
        {t(`fields.${field}`, {defaultValue: field})}
        <input dir="ltr" className={salesUiControl} required inputMode="numeric"
          pattern="[1-9][0-9]*" disabled={!editable} value={line[field]}
          onChange={(event) => setLine(line.lineKey, field, event.target.value)}/></label>)}
      <button className={salesUiButton} type="button" disabled={!editable || lines.length === 1}
        onClick={() => {setLines((current) => current.filter((item) => item.lineKey !== line.lineKey));
          setRequestKey(crypto.randomUUID())}}>
        {t('actions.removeLine', {defaultValue: 'Remove line'})}</button>
    </fieldset>)}</div>
    <p className="text-xs text-content-secondary">{t('messages.serverPricing', {
      defaultValue: 'Prices are resolved on the server. Tax and credit approval remain pending until the required workflow is implemented.'})}</p>
    <SalesOrderWorkflowFeedback loading={mutation.saving} error={formError ?? mutation.error}/>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={salesUiButton} disabled={!editable}>
        {t('actions.save', {defaultValue: 'Save draft'})}</button>
      <button type="button" className={salesUiButton} onClick={onCancel}>
        {t('actions.close', {defaultValue: 'Close'})}</button>
    </div>
  </form>
}
