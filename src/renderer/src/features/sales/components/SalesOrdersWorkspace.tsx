// src/renderer/src/features/sales/components/SalesOrdersWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary, SalesOrderRecord } from
  '../../../../../shared/contracts/sales/sales-orders'
import { salesUiButton, salesUiCard, useSalesOrderRecord } from
  '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderListPanel from './SalesOrderListPanel'
import SalesOrderDetailPanel from './SalesOrderDetailPanel'
import SalesOrderDraftForm from './SalesOrderDraftForm'
import type { SalesCustomerAccess } from './SalesCustomerPicker'
import SalesIntegrityPanel from './SalesIntegrityPanel'

export interface SalesOrdersWorkspaceProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly customerAccess: SalesCustomerAccess
  readonly canCheckStock: boolean
  readonly canCheckIntegrity: boolean
}

export default function SalesOrdersWorkspace({identityKey, scope, canView, canManage,
  customerAccess, canCheckStock, canCheckIntegrity}: SalesOrdersWorkspaceProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [selected, setSelected] = useState<SalesOrderSummary | null>(null)
  const [editor, setEditor] = useState<'create' | 'edit' | null>(null)
  const [revision, setRevision] = useState(0)
  const [integrityOpen, setIntegrityOpen] = useState(false)
  const editResult = useSalesOrderRecord(identityKey, editor === 'edit' && selected?.status === 'DRAFT' ?
    {...scope, orderId: selected.id} : null, revision)
  const initial = editResult.record && editResult.record.version === selected?.version ?
    editResult.record : null
  const saved = (record: SalesOrderRecord): void => {
    if (record.legalEntityId !== scope.legalEntityId || record.branchId !== scope.branchId) return
    setSelected(record)
    setIntegrityOpen(false)
    setEditor(null)
    setRevision((v) => v + 1)
  }
  return <div className="grid gap-3 xl:grid-cols-[minmax(310px,1fr)_minmax(0,1.6fr)]">
    <SalesOrderListPanel identityKey={identityKey} scope={scope} canView={canView}
      canManage={canManage} selectedId={selected?.id ?? null} revision={revision}
      onSelect={(item) => {setSelected(item); setEditor(null); setIntegrityOpen(false)}}
      onCreate={() => {setSelected(null); setEditor('create'); setIntegrityOpen(false)}}/>
    <div className="space-y-3">
      {editor === 'create' && <SalesOrderDraftForm key={`${identityKey}:new`} identityKey={identityKey}
        scope={scope} initial={null} canManage={canManage} customerAccess={customerAccess} onSaved={saved}
        onCancel={() => setEditor(null)}/>}
      {editor === 'edit' && (!initial ? <section className={`${salesUiCard} mb-panel p-3!`}>
        <p className="text-sm">{t('messages.staleRecord', {defaultValue: 'Order details changed. Refresh to continue.'})}</p>
        <button className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={() => setEditor(null)} type="button">{t('actions.close')}</button>
      </section> : <SalesOrderDraftForm key={`${identityKey}:${initial.id}:${initial.version}`}
        identityKey={identityKey} scope={scope} initial={initial} canManage={canManage} customerAccess={customerAccess}
        onSaved={saved} onCancel={() => setEditor(null)}/>)}
      {!editor && selected && <>
        <SalesOrderDetailPanel key={`${identityKey}:${selected.id}:${selected.version}`} identityKey={identityKey}
          scope={scope} summary={selected} canManage={canManage} canInspectStock={canCheckStock}
          revision={revision} onEdit={() => setEditor('edit')}
          onUpdated={() => {setSelected(null); setIntegrityOpen(false); setRevision((v) => v + 1)}}/>
        {canCheckIntegrity && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={integrityOpen} onClick={() => setIntegrityOpen(open => !open)}>{t('sections.integrity', {defaultValue: 'Sales integrity'})}</button>}
        {canCheckIntegrity && integrityOpen && <SalesIntegrityPanel key={`${identityKey}:${selected.id}:integrity`}
          identityKey={identityKey} scope={scope} orderId={selected.id} canInspect={canCheckIntegrity}/>}
      </>}
      {!editor && !selected && <section className={`${salesUiCard} mb-panel p-3!`}>
        <p className="text-sm text-content-secondary">{t('messages.chooseOrder', {
          defaultValue: 'Select an order or create a new draft.'})}</p></section>}
    </div>
  </div>
}
