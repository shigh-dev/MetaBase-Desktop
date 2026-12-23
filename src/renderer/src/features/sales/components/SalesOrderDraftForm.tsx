// src/renderer/src/features/sales/components/SalesOrderDraftForm.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_ORDER_METHODS, isCreateSalesOrderRequest,
  isReplaceDraftSalesOrderRequest } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderRecord, SalesOrderLineDraft, CreateSalesOrderRequest,
  ReplaceDraftSalesOrderRequest } from
  '../../../../../shared/contracts/sales/sales-orders'
import { salesOrderApi, salesUiButton, salesUiControl, salesUiCard,
  useSalesOrderMutation } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'
import SalesCustomerPicker from './SalesCustomerPicker'
import type { SalesCustomerAccess } from './SalesCustomerPicker'
import SalesResourcePicker, { SalesLineEditor } from './SalesResourcePicker'

type EditableLine = SalesOrderLineDraft
function blankLine(priceListId?:string,currencyCode='AFN'): EditableLine {
  return { lineKey: crypto.randomUUID(), productId: '', productVariantId: '', unitId: '',
    currencyCode, priceListId:priceListId??null, orderedQuantityScaled: '', quantityScale: 0,
    baseQuantityScale: 0, conversionNumerator: '1', conversionDenominator: '1' }
}
function existingLines(record: SalesOrderRecord | null): EditableLine[] {
  return record ? record.lines.map((line) => ({
    lineKey: line.lineKey, productId: line.productId,
    productVariantId: line.productVariantId, unitId: line.unitId,
    currencyCode: line.currencyCode, orderedQuantityScaled: line.orderedQuantityScaled,
    quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
    conversionNumerator: line.conversionNumerator,
    conversionDenominator: line.conversionDenominator,
    priceListId: line.priceListId
  })) : [blankLine()]
}

export interface SalesOrderDraftFormProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly initial: SalesOrderRecord | null
  readonly canManage: boolean
  readonly customerAccess: SalesCustomerAccess
  readonly onSaved: (record: SalesOrderRecord) => void
  readonly onCancel: () => void
}

export default function SalesOrderDraftForm({identityKey, scope, initial,
  canManage, customerAccess, onSaved, onCancel}: SalesOrderDraftFormProps): React.JSX.Element {
  const {t,i18n} = useTranslation('sales')
  const locale = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const autoCode = {fa:'شماره سفارش به‌صورت خودکار ثبت می‌شود',ps:'د فرمایش شمېره په اتومات ډول ټاکل کېږي',en:'Order number is assigned automatically'}[locale]
  const warehouseLabel = {fa:'گدام فروش',ps:'د پلور ګدام',en:'Sales warehouse'}[locale]
  const [customerPartyId, setCustomerPartyId] = useState('')
  const [validatedCustomerId, setValidatedCustomerId] = useState('')
  const [fulfillmentWarehouseId, setFulfillmentWarehouseId] = useState('')
  const [priceList,setPriceList]=useState<{id:string;currencyCode:string}|null>(null)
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
    setCustomerPartyId(initial?.customerPartyId ?? '')
    setValidatedCustomerId('')
    setFulfillmentWarehouseId(initial?.fulfillmentWarehouseId ?? '')
    setDescription(initial?.description ?? '')
    setAllowPartialDelivery(initial?.allowPartialDelivery ?? true)
    const first=initial?.lines[0]
    const list=first?.priceListId && initial?.lines.every(l=>l.priceListId===first.priceListId&&l.currencyCode===first.currencyCode) ? {id:first.priceListId,currencyCode:first.currencyCode}:null
    setPriceList(list)
    setLines(list ? existingLines(initial):[blankLine()])
    setRequestKey(crypto.randomUUID())
    setFormError(null)
    return () => { activeIdentity.current = '' }
  }, [identityKey, scope.legalEntityId, scope.branchId, initial?.id, initial?.version])
  const sameScope = !initial || (initial.legalEntityId === scope.legalEntityId &&
    initial.branchId === scope.branchId && initial.status === 'DRAFT')
  const editable = canManage && sameScope && !mutation.saving
  const customerReady = customerAccess.canView && customerPartyId !== '' && validatedCustomerId === customerPartyId
  const warehouseReady = fulfillmentWarehouseId.length > 0 && !!priceList
  const hasLines = lines.length > 0 && lines.every(line => line.productId && line.productVariantId &&
    line.unitId && line.orderedQuantityScaled && line.currencyCode && line.priceListId)
  const setLine = (updated: EditableLine) => {
    setLines((current) => current.map((line) => line.lineKey === updated.lineKey ? updated : line))
    setRequestKey(crypto.randomUUID())
    mutation.clearError()
    setFormError(null)
  }
  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!editable || !customerReady || !warehouseReady || !hasLines) {
      setFormError('errors.invalidForm')
      return
    }
    const fields = {customerPartyId: customerPartyId.trim(),
      fulfillmentWarehouseId: fulfillmentWarehouseId.trim(), description: description.trim(),
      allowPartialDelivery, lines}
    const request = initial ? {...scope, orderId: initial.id, version: initial.version, ...fields} :
      {...scope, idempotencyKey: requestKey, ...fields}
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
        saved.version !== (initial ? initial.version + 1 : 1) ||
        !Array.isArray(saved.lines) || saved.lines.length !== lines.length ||
        lines.some(line => !saved.lines.some(row => row.lineKey === line.lineKey &&
          row.priceListId === line.priceListId && row.currencyCode === line.currencyCode))) {
        setFormError('errors.invalidResponse')
        return
      }
      onSaved(saved)
    } catch { return }
  }
  return <form onSubmit={(event) => void submit(event)} className={`${salesUiCard} mb-panel p-3! space-y-3`}>
    <h3 className="font-semibold">{t(initial ? 'sections.editOrder' : 'sections.createOrder', {
      defaultValue: initial ? 'Edit order draft' : 'Create sales order draft'})}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="text-sm"><span className="font-medium">{t('fields.orderCode',{defaultValue:'Order code'})}</span>
        <p className="mt-1 text-content-secondary">{initial?<bdi>{initial.orderCode}</bdi>:autoCode}</p></div>
      <SalesCustomerPicker key={formIdentity} access={customerAccess} value={customerPartyId}
        disabled={!editable} onValidated={setValidatedCustomerId}
        onChange={(id) => {setCustomerPartyId(id); setValidatedCustomerId('');
          setRequestKey(crypto.randomUUID()); mutation.clearError(); setFormError(null)}}/>
      <SalesResourcePicker key={`${formIdentity}:price-list`} identityKey={formIdentity} tenantId={customerAccess.tenantId}
        scope={scope} kind="PRICE_LIST" label={t('fields.priceList')} value={priceList?.id??''} disabled={!editable}
        onSelect={row=>{if(!row.currencyCode||row.id===priceList?.id)return;setPriceList({id:row.id,currencyCode:row.currencyCode});setLines([blankLine(row.id,row.currencyCode)]);setRequestKey(crypto.randomUUID());mutation.clearError();setFormError(null)}}/>
      <SalesResourcePicker key={`${formIdentity}:warehouse`} identityKey={formIdentity} tenantId={customerAccess.tenantId}
        scope={scope} kind="WAREHOUSE" label={warehouseLabel} value={fulfillmentWarehouseId} disabled={!editable||!priceList}
        onSelect={row=>{if(row.id===fulfillmentWarehouseId)return;setFulfillmentWarehouseId(row.id);setLines([blankLine(priceList?.id,priceList?.currencyCode)]);setRequestKey(crypto.randomUUID());mutation.clearError();setFormError(null)}}/>
      <label className="text-sm">{t('fields.description', {defaultValue: 'Description'})}
        <textarea className={`${salesUiControl} rounded-app-md!`} rows={2} maxLength={1000} disabled={!editable}
          value={description} onChange={(event) => {setDescription(event.target.value);
            setRequestKey(crypto.randomUUID()); mutation.clearError()}}/></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!editable}
        checked={allowPartialDelivery} onChange={(event) => {setAllowPartialDelivery(event.target.checked);
          setRequestKey(crypto.randomUUID()); mutation.clearError()}}/>
        {t('fields.allowPartialDelivery', {defaultValue: 'Allow partial delivery'})}</label>
    </div>
    <div className="flex items-center justify-between gap-2">
      <h4 className="font-semibold">{t('fields.lines', {defaultValue: 'Order lines'})}</h4>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!editable || !warehouseReady || lines.length >= 100}
        onClick={() => {setLines((current) => [...current, blankLine(priceList?.id,priceList?.currencyCode)]);
          setRequestKey(crypto.randomUUID()); mutation.clearError()}}>{t('actions.addLine', {defaultValue: 'Add line'})}</button>
    </div>
    <div className="space-y-3">{lines.map((line,index)=><SalesLineEditor key={`${formIdentity}:${line.lineKey}`}
      identityKey={formIdentity} tenantId={customerAccess.tenantId} scope={scope} warehouseId={fulfillmentWarehouseId} line={line} index={index}
      disabled={!editable||!warehouseReady} canRemove={lines.length>1} onChange={setLine}
      onRemove={()=>{setLines(current=>current.filter(item=>item.lineKey!==line.lineKey));setRequestKey(crypto.randomUUID()); mutation.clearError()}}/>)}</div>
    <p className="text-xs text-content-secondary">{t('messages.serverPricing', {
      defaultValue: 'Prices are resolved on the server. Tax and credit approval remain pending until the required workflow is implemented.'})}</p>
    <SalesOrderWorkflowFeedback loading={mutation.saving} error={formError ?? mutation.error}/>
    {mutation.error && <p dir="ltr" className="break-all text-xs text-danger">{initial ? SALES_ORDER_METHODS.REPLACE_DRAFT : SALES_ORDER_METHODS.CREATE} · {mutation.error.replace(/^errors\./, '')}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!editable || !customerReady || !warehouseReady || !hasLines}>
        {t('actions.save', {defaultValue: 'Save draft'})}</button>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={onCancel}>
        {t('actions.close', {defaultValue: 'Close'})}</button>
    </div>
  </form>
}
