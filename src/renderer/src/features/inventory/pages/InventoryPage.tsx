// src/renderer/src/features/inventory/pages/InventoryPage.tsx
import {
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  PackagePlus,
  PackageSearch,
  RefreshCw,
  Truck,
  Warehouse
} from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import { useTranslation } from 'react-i18next'
import type {
  WorkspaceContextResult,
  WorkspaceBranch
} from '../../../../../shared/contracts/workspace'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import { isWarehouseUuid } from '../../../../../shared/contracts/warehouse-validation'
import type { StockCountRecord } from '../../../../../shared/contracts/stock-adjustments-counts'
import type { InventoryTransferRecord } from '../../../../../shared/contracts/inventory-transfers'
import type { InventoryOverviewRow } from '../../../../../shared/contracts/inventory-overview'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import {
  warehousesApi,
  useWarehouses
} from '../../warehouses/hooks/useWarehouseCore'
import { useWarehouseDetail } from '../../warehouses/hooks/useWarehouseResources'
import { ensureWarehouseTranslations } from '../../warehouses/routes'
import InventoryOverviewPanel from '../components/InventoryOverviewPanel'
import {
  inventoryUiButton,
  inventoryUiControl
} from '../hooks/useInventoryResources'
import type { InventoryScope } from '../hooks/useInventoryResources'
import { ensureInventoryTranslations } from '../routes'
import { INVENTORY_UI_PERMISSIONS as P, transferText } from '../navigation'

const InventoryMovementsPanel = lazy(
  () => import('../components/InventoryMovementsPanel')
)
const InventoryTrackingPanel = lazy(
  () => import('../components/InventoryTrackingPanel')
)
const InventoryReservationsPanel = lazy(
  () => import('../components/InventoryReservationsPanel')
)
const InventoryTransfersPanel = lazy(
  () => import('../components/InventoryTransfersPanel')
)
const InventoryIntegrityPanel = lazy(
  () => import('../components/InventoryIntegrityPanel')
)
const InventoryCountCreateForm = lazy(
  () => import('../components/InventoryCountCreateForm')
)
const InventoryCountWorkflowForm = lazy(
  () => import('../components/InventoryCountWorkflowForm')
)
const InventoryTransferCreateForm = lazy(
  () => import('../components/InventoryTransferCreateForm')
)
const InventoryTransferWorkflowForm = lazy(
  () => import('../components/InventoryTransferWorkflowForm')
)
const InventoryCountsAdjustmentsPanel = lazy(
  () => import('../components/InventoryCountsAdjustmentsPanel')
)
const OwnerActions = lazy(() =>
  import('../components/InventoryCountsAdjustmentsPanel').then((m) => ({
    default: m.OwnerActions
  }))
)

type Editor =
  | {
      readonly kind: 'createCount'
      readonly initialType: 'OPENING' | 'CYCLE'
      readonly initialSearch?: string
    }
  | {
      readonly kind: 'editCount'
      readonly count: StockCountRecord
    }
  | {
      readonly kind: 'createTransfer'
    }
  | {
      readonly kind: 'editTransfer'
      readonly transfer: InventoryTransferRecord
    }
  | null

type Tab =
  | 'movements'
  | 'balances'
  | 'tracking'
  | 'holds'
  | 'countsAndAdjustments'
  | 'transfers'
  | 'integrity'

const TABS: readonly {
  key: Tab
  label: string
}[] = [
  { key: 'balances', label: 'sections.balances' },
  { key: 'movements', label: 'sections.movements' },
  {
    key: 'countsAndAdjustments',
    label: 'sections.countsAndAdjustments'
  },
  { key: 'transfers', label: 'sections.transfers' },
  { key: 'tracking', label: 'sections.tracking' },
  { key: 'holds', label: 'sections.holds' },
  { key: 'integrity', label: 'sections.integrity' }
]

const primaryTabs: readonly Tab[] = [
  'balances',
  'movements',
  'countsAndAdjustments',
  'transfers'
]

function permitted(
  context: WorkspaceContextResult,
  code: string,
  branch: WorkspaceBranch
): boolean {
  return context.permissions.some(
    (p) =>
      p.code === code &&
      (p.scope === 'TENANT' ||
        (p.scope === 'LEGAL_ENTITY' &&
          p.legalEntityId === branch.legalEntityId) ||
        (p.scope === 'BRANCH' &&
          p.legalEntityId === branch.legalEntityId &&
          p.branchId === branch.id))
  )
}

function permissionForBranch(
  context: WorkspaceContextResult,
  code: string,
  legalEntityId: string,
  branchId: string
): boolean {
  const branch = context.branches.find(
    (row) => row.id === branchId && row.legalEntityId === legalEntityId
  )

  return !!branch && permitted(context, code, branch)
}

interface WorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
  readonly initialBranchId: string | null
  readonly initialWarehouseId: string | null
  readonly initialTab: Tab
}

function InventoryWorkspace({
  context,
  identityKey,
  initialBranchId,
  initialWarehouseId,
  initialTab
}: WorkspaceProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const branchLabel = i18n.language.startsWith('ps')
    ? 'څانګه'
    : i18n.language.startsWith('en')
      ? 'Branch'
      : 'شعبه'

  const branches = useMemo(
    () =>
      context.branches.filter((branch) => permitted(context, P.VIEW, branch)),
    [context]
  )

  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(
    initialBranchId ?? context.activeBranchId
  )

  const [useInitial, setUseInitial] = useState(true)
  const [editorOpen, setEditorOpen] = useState(false)

  const invalidBranch =
    useInitial &&
    initialBranchId !== null &&
    !branches.some((row) => row.id === initialBranchId)

  const branch =
    branches.find((row) => row.id === requestedBranchId) ??
    branches.find((row) => row.id === context.activeBranchId) ??
    branches[0] ??
    null

  const branchKey = branch
    ? `${branch.legalEntityId}:${branch.id}`
    : 'no-branch'

  return (
    <main className="mx-auto w-full max-w-[1800px] space-y-3 pb-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <h1 className="tracking-tight flex items-center gap-3 text-xl font-semibold">
          <PackageSearch size={24} aria-hidden="true" />
          {t('title')}
        </h1>

        {branches.length > 0 &&
          (branches.length === 1 && !invalidBranch ? (
            <span className="text-sm text-content-secondary">
              {branchLabel}: {branch?.name}
            </span>
          ) : (
            <label className="block min-w-52 text-sm">
              {branchLabel}

              <select
                className={inventoryUiControl}
                disabled={editorOpen}
                value={invalidBranch ? '' : (branch?.id ?? '')}
                onChange={(e) => {
                  setUseInitial(false)
                  setRequestedBranchId(e.target.value)
                }}
              >
                {invalidBranch && (
                  <option value="" disabled>
                    —
                  </option>
                )}

                {branches.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {row.code}
                  </option>
                ))}
              </select>
            </label>
          ))}
      </header>

      {!branch || invalidBranch ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : (
        <InventoryBranchWorkspace
          key={`${identityKey}:${branchKey}`}
          identityKey={`${identityKey}:${branchKey}`}
          context={context}
          branch={branch}
          initialWarehouseId={
            useInitial && branch.id === initialBranchId
              ? initialWarehouseId
              : null
          }
          initialTab={useInitial ? initialTab : 'balances'}
          onEditorChange={setEditorOpen}
        />
      )}
    </main>
  )
}

interface BranchProps {
  readonly onEditorChange: (open: boolean) => void
  readonly context: WorkspaceContextResult
  readonly identityKey: string
  readonly branch: WorkspaceBranch
  readonly initialWarehouseId: string | null
  readonly initialTab: Tab
}

const copy = {
  fa: {
    warehouse: 'گدام',
    opening: 'ثبت یا افزودن موجودی',
    count: 'شمارش',
    advanced: 'عملیات بیشتر',
    success: 'موجودی ثبت شد.',
    transfer: 'انتقال اجناس',
    history: 'گردش کالا',
    noWarehouse: 'گدام را انتخاب کنید',
    stock: 'موجودی'
  },
  ps: {
    warehouse: 'ګدام',
    opening: 'زېرمه ثبتول یا زیاتول',
    count: 'شمېرنه',
    advanced: 'نور عملیات',
    success: 'زېرمه ثبت شوه.',
    transfer: 'د توکو لېږد',
    history: 'د توکو حرکتونه',
    noWarehouse: 'ګدام وټاکئ',
    stock: 'زېرمه'
  },
  en: {
    warehouse: 'Warehouse',
    opening: 'Record or add stock',
    count: 'Count',
    advanced: 'More operations',
    success: 'Inventory posted.',
    transfer: 'Transfer stock',
    history: 'Stock movements',
    noWarehouse: 'Select warehouse',
    stock: 'Stock'
  }
} as const

function InventoryBranchWorkspace({
  context,
  identityKey,
  branch,
  initialWarehouseId,
  initialTab,
  onEditorChange
}: BranchProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')

  const labels =
    copy[
      i18n.language.startsWith('ps')
        ? 'ps'
        : i18n.language.startsWith('en')
          ? 'en'
          : 'fa'
    ]

  const [warehousePage, setWarehousePage] = useState(1)

  const [notice, setNotice] = useState<false | 'STOCK' | 'TRANSFER'>(false)

  const [automaticSelection, setAutomaticSelection] = useState(
    initialWarehouseId === null
  )

  const [tab, setTab] = useState<Tab>(initialTab)

  const [transferDirection, setTransferDirection] = useState<
    'OUTBOUND' | 'INBOUND'
  >('OUTBOUND')

  const [editor, setEditor] = useState<Editor>(null)
  const [revision, setRevision] = useState(0)

  const [linkedId, setLinkedId] = useState<string | null>(initialWarehouseId)

  const editorRef = useRef<HTMLElement | null>(null)
  const latestEditor = useRef(editor)

  latestEditor.current = editor

  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const editorOpen = editor !== null

  useEffect(() => {
    onEditorChange(editorOpen)

    return () => onEditorChange(false)
  }, [editorOpen, onEditorChange])

  const can = (code: string) => permitted(context, code, branch)

  const allowedWarehouses = can(P.WAREHOUSES_VIEW)
  const canCounts = can(P.COUNTS_VIEW)
  const canAdjustments = can(P.ADJUSTMENTS_VIEW)
  const canTransfers = can(P.TRANSFERS_VIEW)
  const canManageCounts = can(P.COUNTS_MANAGE)
  const canManageTransfers = can(P.TRANSFERS_MANAGE)

  const ownerHint =
    context.roles.some(
      (role) => role.code === 'OWNER' && role.scope === 'TENANT'
    ) &&
    context.permissions.some(
      (p) => p.code === 'settings.manage' && p.scope === 'TENANT'
    )

  const localBranchAllowed = (row: WorkspaceBranch) =>
    ownerHint &&
    row.legalEntityId === branch.legalEntityId &&
    permitted(context, P.TRANSFERS_LOCAL, row) &&
    permitted(context, P.TRANSFERS_VIEW, row)

  const localBranches = context.branches.filter(
    (row) =>
      localBranchAllowed(row) && permitted(context, P.WAREHOUSES_VIEW, row)
  )

  const legacyBranches = context.branches.filter(
    (row) =>
      row.legalEntityId === branch.legalEntityId &&
      permitted(context, P.TRANSFERS_MANAGE, row) &&
      permitted(context, P.WAREHOUSES_VIEW, row)
  )

  const canLocal = localBranchAllowed(branch) && can(P.BALANCES_VIEW)

  const canApprove = can(P.APPROVAL_APPLY)

  const visibleTabs = TABS.filter((row) => {
    switch (row.key) {
      case 'balances':
        return can(P.BALANCES_VIEW)

      case 'movements':
        return can(P.MOVEMENTS_VIEW)

      case 'countsAndAdjustments':
        return canCounts && canAdjustments

      case 'transfers':
        return canTransfers

      case 'tracking':
        return can(P.TRACKING_VIEW)

      case 'holds':
        return can(P.RESERVATIONS_VIEW)

      case 'integrity':
        return can(P.INTEGRITY_VIEW) && can(P.BALANCES_VIEW) && canTransfers
    }
  })

  const selectedTab = visibleTabs.some((row) => row.key === tab)
    ? tab
    : (visibleTabs[0]?.key ?? null)

  const warehouseOptions = useWarehouses(
    identityKey,
    allowedWarehouses
      ? {
          legalEntityId: branch.legalEntityId,
          branchId: branch.id,
          page: warehousePage,
          pageSize: 50,
          status: 'ACTIVE'
        }
      : null
  )

  const warehousePages = Math.max(1, Math.ceil(warehouseOptions.total / 50))

  useEffect(() => {
    if (
      !warehouseOptions.loading &&
      !warehouseOptions.error &&
      warehousePage > warehousePages
    ) {
      setWarehousePage(warehousePages)
    }
  }, [
    warehouseOptions.loading,
    warehouseOptions.error,
    warehousePage,
    warehousePages
  ])

  useEffect(() => {
    if (
      !automaticSelection ||
      linkedId ||
      warehouseOptions.loading ||
      warehouseOptions.error ||
      !allowedWarehouses
    )
      return

    const active = warehouseOptions.items.filter(
      (row) => row.status === 'ACTIVE' && row.archivedAt === null
    )

    const first = active.find((row) => row.isDefault) ?? active[0]

    if (first) {
      setLinkedId(first.id)
      setAutomaticSelection(false)
    }
  }, [
    automaticSelection,
    linkedId,
    warehouseOptions.loading,
    warehouseOptions.error,
    warehouseOptions.items,
    allowedWarehouses
  ])

  const linked = useWarehouseDetail<WarehouseRecord>(
    identityKey,
    allowedWarehouses ? linkedId : null,
    (id) => warehousesApi.get({ warehouseId: id }),
    (row) =>
      row.tenantId === context.tenant.id &&
      row.legalEntityId === branch.legalEntityId &&
      row.branchId === branch.id &&
      row.status !== 'ARCHIVED' &&
      row.archivedAt === null
  )

  const warehouse =
    allowedWarehouses && !linked.error && linked.record?.id === linkedId
      ? linked.record
      : null

  const activeWarehouse = warehouse?.status === 'ACTIVE' && !linked.loading

  const canLocalTransfer =
    canLocal &&
    activeWarehouse &&
    warehouse?.allowShipping === true &&
    warehouse.allowTransfers &&
    !warehouse.isVirtualWarehouse &&
    !warehouse.isQuarantineWarehouse &&
    !warehouse.requireLocationTracking &&
    !warehouse.requireBinTracking

  const canCreateTransfer =
    canTransfers &&
    activeWarehouse &&
    warehouse?.allowTransfers === true &&
    warehouse.allowShipping &&
    (canLocalTransfer || canManageTransfers)

  const canCreateCount =
    activeWarehouse && canManageCounts && canCounts && canAdjustments

  const productPermission = (code: string) =>
    context.permissions.some((p) => p.code === code && p.scope === 'TENANT')

  const canCreateOpening =
    canCreateCount &&
    productPermission('catalog.products.view') &&
    !warehouse?.requireLocationTracking &&
    !warehouse?.requireBinTracking &&
    !warehouse?.isVirtualWarehouse &&
    !warehouse?.isQuarantineWarehouse &&
    warehouse?.allowReceiving === true

  const canDeleteStock =
    activeWarehouse && canManageCounts && canCounts && canAdjustments &&
    productPermission('catalog.products.view') &&
    productPermission('catalog.products.manage') &&
    can('inventory.adjustments.manage') && can('inventory.movements.post') &&
    context.roles.some(role => role.code === 'OWNER' && role.scope === 'TENANT')

  const canPostOpening =
    canCreateOpening &&
    productPermission('catalog.products.manage') &&
    can('inventory.adjustments.manage') &&
    can('inventory.movements.post') &&
    context.roles.some(
      (role) => role.code === 'OWNER' && role.scope === 'TENANT'
    )

  const scope: InventoryScope | null = warehouse
    ? {
        legalEntityId: branch.legalEntityId,
        branchId: branch.id,
        warehouseId: warehouse.id
      }
    : null

  const scopedKey = `${identityKey}:${warehouse?.id ?? 'no-warehouse'}`

  function closeEditor(): void {
    latestEditor.current = null
    setEditor(null)
  }

  function openCount(
    initialType: 'OPENING' | 'CYCLE',
    row?: InventoryOverviewRow
  ): void {
    if (
      editor ||
      !scope ||
      !canCreateCount ||
      (initialType === 'OPENING' && !canCreateOpening)
    )
      return

    if (
      row &&
      (row.tenantId !== context.tenant.id ||
        row.legalEntityId !== scope.legalEntityId ||
        row.branchId !== scope.branchId ||
        row.warehouseId !== scope.warehouseId ||
        row.productStatus !== 'ACTIVE' ||
        (initialType === 'OPENING'
          ? row.hasVariants || (row.summary.state !== 'UNREGISTERED' &&
            !(canPostOpening && row.summary.state === 'CURRENT'))
          : row.summary.state !== 'CURRENT'))
    )
      return

    setNotice(false)

    setEditor({
      kind: 'createCount',
      initialType,
      initialSearch: row?.code
    })
  }

  function openTransfer(): void {
    if (!editor && scope && canCreateTransfer) {
      setNotice(false)
      setTab('transfers')
      setTransferDirection('OUTBOUND')
      setEditor({ kind: 'createTransfer' })
    }
  }

  function matchesCount(count: StockCountRecord): boolean {
    return (
      !!scope &&
      count.tenantId === context.tenant.id &&
      count.legalEntityId === scope.legalEntityId &&
      count.branchId === scope.branchId &&
      count.warehouseId === scope.warehouseId
    )
  }

  function matchesTransfer(transfer: InventoryTransferRecord): boolean {
    return (
      !!scope &&
      transfer.legalEntityId === scope.legalEntityId &&
      ((transfer.fromBranchId === scope.branchId &&
        transfer.fromWarehouseId === scope.warehouseId) ||
        (transfer.toBranchId === scope.branchId &&
          transfer.toWarehouseId === scope.warehouseId))
    )
  }

  function afterCountSaved(count: StockCountRecord): void {
    if (!matchesCount(count) || !mounted.current) {
      return
    }

    if (latestEditor.current !== editor) {
      setRevision((n) => n + 1)
      return
    }

    if (count.status === 'POSTED') {
      setNotice('STOCK')

      setTab(can(P.BALANCES_VIEW) ? 'balances' : 'countsAndAdjustments')

      setRevision((n) => n + 1)
      closeEditor()
      return
    }

    setRevision((n) => n + 1)
    setTab('countsAndAdjustments')
    setEditor({ kind: 'editCount', count })
  }

  function afterTransferSaved(transfer: InventoryTransferRecord): void {
    if (!matchesTransfer(transfer) || !mounted.current) {
      return
    }

    setRevision((n) => n + 1)

    if (latestEditor.current !== editor) return

    if (
      transfer.requiresApproval === false &&
      transfer.approvalReference === `LOCAL_OWNER:${transfer.id}` &&
      (editor?.kind === 'createTransfer' ||
        (editor?.kind === 'editTransfer' &&
          editor.transfer.status !== 'RECEIVED' &&
          transfer.status === 'RECEIVED'))
    ) {
      setNotice('TRANSFER')
      setTab('transfers')
      closeEditor()
      return
    }

    setEditor({ kind: 'editTransfer', transfer })
  }

  const focusKey =
    editor?.kind === 'editCount'
      ? `count:${editor.count.id}`
      : editor?.kind === 'editTransfer'
        ? `transfer:${editor.transfer.id}`
        : (editor?.kind ?? null)

  useEffect(() => {
    if (focusKey) {
      editorRef.current?.focus({
        preventScroll: true
      })
    }
  }, [focusKey])

  return (
    <div className="space-y-3">
      {allowedWarehouses && (
        <section className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-56 flex-1 text-xs font-medium">
              <span className="mb-1 flex items-center gap-2">
                <Warehouse size={16} aria-hidden="true" />
                {labels.warehouse}
              </span>
              <select
                className={inventoryUiControl}
                value={linkedId ?? ''}
                disabled={!!editor || warehouseOptions.loading}
                onChange={(e) => {
                  const id = e.target.value

                  if (
                    !id ||
                    !warehouseOptions.items.some(
                      (row) =>
                        row.id === id &&
                        row.status === 'ACTIVE' &&
                        row.archivedAt === null
                    )
                  )
                    return

                  setAutomaticSelection(false)
                  setLinkedId(id)
                  setNotice(false)
                }}
              >
                <option value="" disabled>
                  {labels.noWarehouse}
                </option>

                {linkedId &&
                  !warehouseOptions.items.some(
                    (row) =>
                      row.id === linkedId &&
                      row.status === 'ACTIVE' &&
                      row.archivedAt === null
                  ) && (
                    <option value={linkedId}>
                      {warehouse?.name ?? labels.noWarehouse}
                    </option>
                  )}

                {warehouseOptions.items
                  .filter(
                    (row) => row.status === 'ACTIVE' && row.archivedAt === null
                  )
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name} · {row.code}
                    </option>
                  ))}
              </select>
            </label>

            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              disabled={!!editor || warehouseOptions.loading}
              onClick={() => {
                warehouseOptions.refresh()
                linked.refresh()
                setRevision((n) => n + 1)
              }}
              aria-label={t('actions.refresh')}
              title={t('actions.refresh')}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          </div>

          {warehousePages > 1 && (
            <div className="flex items-center gap-2 text-sm">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={
                  !!editor || warehouseOptions.loading || warehousePage <= 1
                }
                onClick={() => setWarehousePage((n) => n - 1)}
                aria-label={t('actions.previous')}
                title={t('actions.previous')}
              >
                <ChevronLeft
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>

              <bdi>
                {warehousePage}/{warehousePages}
              </bdi>

              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={
                  !!editor ||
                  warehouseOptions.loading ||
                  warehousePage >= warehousePages
                }
                onClick={() => setWarehousePage((n) => n + 1)}
                aria-label={t('actions.next')}
                title={t('actions.next')}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>
            </div>
          )}

          {(warehouseOptions.loading || linked.loading) && (
            <p role="status" className="text-sm">
              {t('messages.loading')}
            </p>
          )}

          {(warehouseOptions.error || linked.error) && (
            <p role="alert" className="text-sm text-danger">
              {t(
                warehouseOptions.error ??
                  linked.error ??
                  'errors.INVALID_REQUEST'
              )}
            </p>
          )}
        </section>
      )}

      {notice && (
        <p role="status" className="rounded-app-md border border-line p-3 text-sm">
          <CheckCircle2
            size={18}
            aria-hidden="true"
            className="inline-block me-2"
          />
          {notice === 'TRANSFER'
            ? transferText(i18n.language).success
            : labels.success}
        </p>
      )}

      {!allowedWarehouses && <p role="alert">{t('errors.ACCESS_DENIED')}</p>}

      {scope && !editor && (
        <section className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3">
          <div className="flex flex-wrap gap-2">
            {canCreateOpening && (
              <button
                type="button"
                className={`${inventoryUiButton} bg-brand text-white inline-flex items-center justify-center gap-2`}
                onClick={() => openCount('OPENING')}
              >
                <PackagePlus size={16} aria-hidden="true" />
                {labels.opening}
              </button>
            )}

            {canCreateCount && (
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                onClick={() => openCount('CYCLE')}
              >
                <ClipboardCheck size={16} aria-hidden="true" />
                {labels.count}
              </button>
            )}

            {canCreateTransfer && (
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                onClick={openTransfer}
              >
                <Truck size={16} aria-hidden="true" />
                {labels.transfer}
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={t('navigation')}
            className="flex flex-wrap items-center gap-1 rounded-app-md border border-line bg-surface-secondary p-1"
          >
            {visibleTabs
              .filter((row) => primaryTabs.includes(row.key))
              .map((row) => (
                <button
                  key={row.key}
                  type="button"
                  aria-pressed={selectedTab === row.key}
                  className={`${inventoryUiButton} inline-flex items-center gap-2 ${
                    selectedTab === row.key ? 'bg-brand-soft text-brand' : ''
                  }`}
                  onClick={() => {
                    setTab(row.key)
                    setNotice(false)
                  }}
                >
                  {row.key === 'balances' ? (
                    <Boxes size={17} aria-hidden="true" />
                  ) : row.key === 'movements' ? (
                    <ArrowLeftRight size={17} aria-hidden="true" />
                  ) : row.key === 'countsAndAdjustments' ? (
                    <ClipboardCheck size={17} aria-hidden="true" />
                  ) : (
                    <Truck size={17} aria-hidden="true" />
                  )}
                  {row.key === 'balances'
                    ? labels.stock
                    : row.key === 'movements'
                      ? labels.history
                      : t(row.label)}
                </button>
              ))}

            {visibleTabs.some((row) => !primaryTabs.includes(row.key)) && (
              <select
                className={`${inventoryUiControl} max-w-56`}
                aria-label={labels.advanced}
                value={
                  selectedTab && !primaryTabs.includes(selectedTab)
                    ? selectedTab
                    : ''
                }
                onChange={(e) => {
                  const row = visibleTabs.find(
                    (item) => item.key === e.target.value
                  )

                  if (row) {
                    setTab(row.key)
                    setNotice(false)
                  }
                }}
              >
                <option value="" disabled>
                  {labels.advanced}
                </option>

                {visibleTabs
                  .filter((row) => !primaryTabs.includes(row.key))
                  .map((row) => (
                    <option key={row.key} value={row.key}>
                      {t(row.label)}
                    </option>
                  ))}
              </select>
            )}
          </div>

          {!visibleTabs.length && (
            <p role="alert">{t('errors.ACCESS_DENIED')}</p>
          )}
        </section>
      )}

      <Suspense
        fallback={
          <p
            role="status"
            className="rounded-app-md border border-line p-4 text-sm"
          >
            {t('messages.loading')}
          </p>
        }
      >
        {scope && !editor && selectedTab === 'balances' && (
          <InventoryOverviewPanel
            key={scopedKey}
            identityKey={scopedKey}
            scope={scope}
            canView={can(P.BALANCES_VIEW)}
            revision={revision}
            canAddStock={canPostOpening}
            canDeleteStock={canDeleteStock}
            onOpenStock={
              canCreateOpening ? (row) => openCount('OPENING', row) : undefined
            }
            onCountProduct={
              canCreateCount && can(P.BALANCES_VIEW)
                ? (row) => openCount('CYCLE', row)
                : undefined
            }
          />
        )}

        {scope && !editor && selectedTab === 'movements' && (
          <InventoryMovementsPanel
            identityKey={scopedKey}
            scope={scope}
            canView={can(P.MOVEMENTS_VIEW)}
            revision={revision}
          />
        )}

        {scope && !editor && selectedTab === 'tracking' && (
          <InventoryTrackingPanel
            identityKey={scopedKey}
            scope={scope}
            canView={can(P.TRACKING_VIEW)}
            revision={revision}
          />
        )}

        {scope && !editor && selectedTab === 'holds' && (
          <InventoryReservationsPanel
            identityKey={scopedKey}
            scope={scope}
            canView={can(P.RESERVATIONS_VIEW)}
            revision={revision}
          />
        )}

        {scope && !editor && selectedTab === 'countsAndAdjustments' && (
          <InventoryCountsAdjustmentsPanel
            identityKey={scopedKey}
            scope={scope}
            canView={canCounts && canAdjustments}
            canManageCounts={canManageCounts && activeWarehouse}
            revision={revision}
            onCountSelect={(count) => {
              if (matchesCount(count)) {
                setEditor({ kind: 'editCount', count })
              }
            }}
          />
        )}

        {scope && !editor && selectedTab === 'transfers' && (
          <InventoryTransfersPanel
            identityKey={scopedKey}
            scope={scope}
            canView={canTransfers}
            canManageTransfers={canCreateTransfer}
            initialDirection={transferDirection}
            onDirectionChange={setTransferDirection}
            revision={revision}
            onCreateTransfer={openTransfer}
            onTransferSelect={(transfer) => {
              if (matchesTransfer(transfer)) {
                setEditor({
                  kind: 'editTransfer',
                  transfer
                })
              }
            }}
          />
        )}

        {scope && !editor && selectedTab === 'integrity' && (
          <InventoryIntegrityPanel
            identityKey={scopedKey}
            scope={scope}
            canView={
              can(P.INTEGRITY_VIEW) && can(P.BALANCES_VIEW) && canTransfers
            }
            revision={revision}
          />
        )}

        {editor && scope && (
          <section
            ref={editorRef}
            tabIndex={-1}
            className="mb-panel rounded-app-md border border-line bg-surface p-3 focus:outline-none"
            aria-label={t('navigation')}
          >
            {editor.kind === 'createCount' && (
              <InventoryCountCreateForm
                identityKey={scopedKey}
                scope={scope}
                canManage={canCreateCount}
                initialType={editor.initialType}
                initialSearch={editor.initialSearch}
                canCreateOpening={canCreateOpening}
                canPostOpening={canPostOpening}
                canBrowseOpening={can(P.BALANCES_VIEW)}
                initialBlind={false}
                initialSelectionMode={can(P.BALANCES_VIEW)}
                allowLocationSelection={
                  !!(
                    warehouse?.requireLocationTracking ||
                    warehouse?.requireBinTracking
                  )
                }
                onSaved={afterCountSaved}
                onCancel={closeEditor}
              />
            )}

            {editor.kind === 'editCount' && (
              <>
                <InventoryCountWorkflowForm
                  key={editor.count.id}
                  identityKey={scopedKey}
                  count={editor.count}
                  canManage={canManageCounts && activeWarehouse}
                  canApprove={canApprove && activeWarehouse}
                  onSaved={afterCountSaved}
                  onCancel={closeEditor}
                />

                {ownerHint &&
                  canManageCounts &&
                  activeWarehouse &&
                  canApprove &&
                  can('inventory.adjustments.manage') &&
                  can('inventory.movements.post') &&
                  editor.count.type !== 'OPENING' &&
                  !editor.count.isBlindCount &&
                  editor.count.status === 'IN_PROGRESS' &&
                  editor.count.expectedLineCount > 0 &&
                  editor.count.countedLineCount ===
                    editor.count.expectedLineCount && (
                    <OwnerActions
                      key={`owner:${editor.count.id}:${editor.count.version}`}
                      count={editor.count}
                      disabled={false}
                      onPosted={afterCountSaved}
                    />
                  )}
              </>
            )}

            {editor.kind === 'createTransfer' && (
              <InventoryTransferCreateForm
                identityKey={scopedKey}
                source={scope}
                canManage={canManageTransfers && activeWarehouse}
                canLocal={canLocalTransfer}
                sourceName={warehouse?.name ?? ''}
                localBranches={localBranches}
                legacyBranches={legacyBranches}
                onSaved={afterTransferSaved}
                onCancel={closeEditor}
              />
            )}

            {editor.kind === 'editTransfer' && (
              <InventoryTransferWorkflowForm
                key={`${editor.transfer.id}:${editor.transfer.version}`}
                identityKey={scopedKey}
                transfer={editor.transfer}
                canLocalReceive={
                  activeWarehouse &&
                  editor.transfer.toWarehouseId === scope.warehouseId &&
                  editor.transfer.toBranchId === scope.branchId &&
                  localBranchAllowed(branch) &&
                  context.branches.some(
                    (row) =>
                      row.id === editor.transfer.fromBranchId &&
                      localBranchAllowed(row)
                  )
                }
                canManageSource={
                  activeWarehouse &&
                  permissionForBranch(
                    context,
                    P.TRANSFERS_MANAGE,
                    editor.transfer.legalEntityId,
                    editor.transfer.fromBranchId
                  )
                }
                canManageDestination={
                  activeWarehouse &&
                  permissionForBranch(
                    context,
                    P.TRANSFERS_MANAGE,
                    editor.transfer.legalEntityId,
                    editor.transfer.toBranchId
                  )
                }
                canApprove={
                  activeWarehouse &&
                  permissionForBranch(
                    context,
                    P.APPROVAL_APPLY,
                    editor.transfer.legalEntityId,
                    editor.transfer.fromBranchId
                  )
                }
                onSaved={afterTransferSaved}
                onCancel={closeEditor}
              />
            )}
          </section>
        )}
      </Suspense>
    </div>
  )
}

export default function InventoryPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const [params] = useSearchParams()

  const rawBranch = params.get('branchId')
  const rawWarehouse = params.get('warehouseId')

  const initialBranchId = isWarehouseUuid(rawBranch) ? rawBranch : null

  const initialWarehouseId =
    initialBranchId && isWarehouseUuid(rawWarehouse) ? rawWarehouse : null

  const initialTab =
    TABS.find((row) => row.key === params.get('tab'))?.key ?? 'balances'

  useEffect(() => {
    ensureWarehouseTranslations()
    ensureInventoryTranslations()
    setReady(true)
  }, [])

  if (!ready) return null

  return (
    <WorkspaceLayout>
      {({ auth, workspace }) => (
        <InventoryWorkspace
          key={JSON.stringify([
            auth.identity.tenantId,
            auth.identity.userId,
            auth.identity.deviceId,
            workspace.activeBranchId,
            initialBranchId,
            initialWarehouseId,
            initialTab,
            workspace.permissions.map((p) => JSON.stringify(p)).sort()
          ])}
          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
          context={workspace}
          initialBranchId={initialBranchId}
          initialWarehouseId={initialWarehouseId}
          initialTab={initialTab}
        />
      )}
    </WorkspaceLayout>
  )
}
