// src/renderer/src/features/pricing/components/PriceListForm.tsx

import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { RefreshCw, Save, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { isUpdatePriceListRequest, isCustomPriceListType, normalizeCustomPriceListType } from '../../../../../shared/contracts/pricing'

import type {
  PriceListRecord,
  PriceListType,
  UpdatePriceListRequest
} from '../../../../../shared/contracts/pricing'

import {
  SIMPLE_PRICE_LIST_TYPES,
  isRegisterPriceListRequest
} from '../../../../../shared/contracts/price-list-registration'


import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import { useSettings } from '../../settings/SettingsProvider'

import { priceListsApi, usePriceListMutation, isExpectedPriceList } from '../hooks/usePriceLists'

export interface PriceListFormProps {
  readonly priceList: PriceListRecord | null
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
  readonly canManage: boolean
  readonly onSaved: (saved: PriceListRecord) => void
  readonly onCancel: () => void
}

const inputClass =
  'min-h-10 w-full min-w-0 rounded-app-sm border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

const primaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const secondaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-4 text-sm font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const TENANT_WIDE = 'TENANT_WIDE'


function defaultEntity(workspace: WorkspaceContextResult): string {
  const activeBranch = workspace.branches.find((branch) => branch.id === workspace.activeBranchId)

  const preferred = activeBranch?.legalEntityId ?? workspace.device.legalEntityId

  if (preferred && workspace.legalEntities.some((entity) => entity.id === preferred)) {
    return preferred
  }

  return workspace.legalEntities.length === 1 ? workspace.legalEntities[0].id : ''
}

export default function PriceListForm({
  priceList,
  workspace,
  canManage,
  onSaved,
  onCancel
}: PriceListFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const settings = useSettings()
  const mutation = usePriceListMutation()

  const snapshot =
    settings.snapshot?.tenant.id === workspace.tenant.id &&
    settings.snapshot.userId === workspace.user.id
      ? settings.snapshot
      : null

  const [name, setName] = useState(priceList?.name ?? '')

  const [description, setDescription] = useState(priceList?.description ?? '')

  const [type, setType] = useState<PriceListType>(priceList?.type ?? 'RETAIL')
  const [customTypeName, setCustomTypeName] = useState(priceList?.customTypeName ?? '')
  const [customTypes, setCustomTypes] = useState<string[]>([])
  const [customTypesFailed, setCustomTypesFailed] = useState(false)

  const [entity, setEntity] = useState(() => defaultEntity(workspace))

  const [currencySelection, setCurrencySelection] = useState<string | null>(priceList?.currencyCode ?? null)

  const [isDefault, setIsDefault] = useState(priceList?.isDefault ?? false)

  const [localError, setLocalError] = useState<string | null>(null)

  const submitLock = useRef(false)
  const mounted = useRef(false)
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel

  useEffect(() => {
    mounted.current = true
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(topic => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        mounted.current = false
        cancelRef.current()
      }
    })
    return () => {
      mounted.current = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (type !== 'OTHER') return
    let active = true
    setCustomTypesFailed(false)
    void priceListsApi.customTypes().then(rows => {
      if (active) setCustomTypes(rows)
    }).catch(() => { if (active) setCustomTypesFailed(true) })
    return () => { active = false }
  }, [type])

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'


  const currencies = useMemo(() => Array.from(
    new Set((snapshot?.activeCurrencies ?? []).filter((code) => /^[A-Z]{3}$/.test(code)))
  ).sort(), [snapshot?.activeCurrencies])

  // No implicit base currency when multiple currencies are available.
  const automaticCurrency = currencies.length === 1 ? currencies[0] : ''

  const currencyCode = currencySelection ?? automaticCurrency

  const entityValid =
    entity === TENANT_WIDE || workspace.legalEntities.some((row) => row.id === entity)

  const locked =
    !canManage ||
    priceList?.isSystemProtected === true ||
    priceList?.status === 'ARCHIVED' ||
    priceList?.status === 'EXPIRED'

  const disabled = locked || mutation.saving

  const currencyChanged = priceList !== null && currencyCode !== priceList.currencyCode
  const customName = type === 'OTHER' && customTypeName.trim()
    ? normalizeCustomPriceListType(customTypeName) : null
  const customValid = type !== 'OTHER' ||
  (priceList?.type === 'OTHER' &&
    !priceList.customTypeName &&
    !customTypeName.trim()) ||
  isCustomPriceListType(customTypeName)
  const canSubmit =
    !disabled &&
    Boolean(name.trim()) &&
    customValid &&
    (priceList !== null || entityValid) &&
    ((priceList !== null && !currencyChanged) || (snapshot !== null && currencies.includes(currencyCode)))

  function clearFeedback(): void {
    setLocalError(null)
    mutation.clearError()
  }

  function companyName(id: string | null): string {
    if (id === null) {
      return t('listEditor.allCompanies')
    }

    return workspace.legalEntities.find((row) => row.id === id)?.name ?? '—'
  }

  const currencyNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([language === 'fa' ? 'fa-AF' : language === 'ps' ? 'ps-AF' : 'en'], { type: 'currency' })
    } catch {
      return null
    }
  }, [language])

  function currencyLabel(code: string): string {
    try {
      const display = currencyNames?.of(code)
      return display && display !== code ? `${code} — ${display}` : code
    } catch {
      return code
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!mounted.current || !canSubmit || submitLock.current) return

    clearFeedback()

    const normalizedName = name.trim()
    const normalizedDescription = description.trim() || null

    if (
      /[\u0000-\u001f\u007f-\u009f]/.test(normalizedName) ||
      (normalizedDescription !== null &&
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(normalizedDescription))
    ) {
      setLocalError('errors.invalidRequest')
      return
    }

    let operation: () => Promise<PriceListRecord>

    if (priceList === null) {
      const request = {
        name: normalizedName,
        description: normalizedDescription,

        legalEntityId: entity === TENANT_WIDE ? null : entity,

        currencyCode,
        type,
        customTypeName: customName,
        isDefault
      }

      if (!isRegisterPriceListRequest(request)) {
        setLocalError('errors.invalidRequest')
        return
      }

      operation = async () => {
        const result = await priceListsApi.register(request)

        if (
          !isExpectedPriceList(result, workspace.tenant.id) ||
          result.status !== 'ACTIVE' ||
          result.legalEntityId !== request.legalEntityId ||
          result.currencyCode !== request.currencyCode ||
          result.type !== request.type || (result.customTypeName ?? null) !== customName ||
          !/^PL-[0-9]{6,37}$/.test(result.code)
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      }
    } else {
      const request: UpdatePriceListRequest = {
        priceListId: priceList.id,
        version: priceList.version,

        code: priceList.code,
        name: normalizedName,
        description: normalizedDescription,
        legalEntityId: priceList.legalEntityId,
        currencyCode,
        type,
        customTypeName: customName,
        ...(currencyChanged ? { resetCurrencyItemCount: priceList.itemCount } : {}),
        customerGroupKey: priceList.customerGroupKey,
        contractReference: priceList.contractReference,
        isDefault,
        taxIncluded: priceList.taxIncluded,
        priority: priceList.priority,
        unitPriceScale: priceList.unitPriceScale,
        roundingMode: priceList.roundingMode,
        effectiveFrom: priceList.effectiveFrom,
        effectiveUntil: priceList.effectiveUntil
      }

      if (!isUpdatePriceListRequest(request)) {
        setLocalError('errors.invalidRequest')
        return
      }

      if (
        normalizedName === priceList.name &&
        normalizedDescription === priceList.description &&
        isDefault === priceList.isDefault && type === priceList.type &&
        customName === (priceList.customTypeName ?? null) && !currencyChanged
      ) {
        onCancel()
        return
      }

      if (currencyChanged && priceList.itemCount > 0 &&
          !window.confirm(t('listEditor.currencyResetConfirm', { name: priceList.name, count: priceList.itemCount }))) return
      if (type !== priceList.type &&
          (type === 'PURCHASE_REFERENCE') !== (priceList.type === 'PURCHASE_REFERENCE') &&
          !window.confirm(t('listEditor.typeChangeConfirm'))) return

      operation = async () => {
        const result = await priceListsApi.update(request)

        if (
          !isExpectedPriceList(result, workspace.tenant.id) ||
          result.id !== priceList.id ||
          result.code !== priceList.code || result.currencyCode !== currencyCode ||
          result.type !== type || (result.customTypeName ?? null) !== customName ||
          (currencyChanged && result.itemCount !== 0) ||
          result.version !== priceList.version + 1
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      }
    }

    submitLock.current = true

    try {
      const result = await mutation.execute(operation)

      if (mounted.current) {
        onSaved(result)
      }
    } catch {
      return
    } finally {
      submitLock.current = false
    }
  }

  const visibleError = localError ?? mutation.error

  return (
    <form onSubmit={(event) => void save(event)} aria-busy={mutation.saving} className="space-y-3">
      <fieldset disabled={disabled} className="space-y-3 disabled:opacity-70">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-content-secondary">
          <span>{t('fields.code')}</span>
          <bdi className="font-medium text-content">{priceList?.code ?? t('listEditor.automatic')}</bdi>
        </div>
        <div className="grid gap-3">
          <label className="block min-w-0">
            <span className={labelClass}>
              {t('fields.currency')}
              <span className="ms-1 text-danger">*</span>
            </span>

            <select
              required
              value={currencyCode}
              disabled={!snapshot}
              onChange={(event) => { setCurrencySelection(event.target.value); clearFeedback() }}
              className={inputClass}
            >
              <option value="">{t('actions.select')}</option>
              {priceList && !currencies.includes(priceList.currencyCode) && (
                <option value={priceList.currencyCode}>{currencyLabel(priceList.currencyCode)}</option>
              )}
              {currencies.map(code => <option key={code} value={code}>{currencyLabel(code)}</option>)}
            </select>
            {currencyChanged && priceList && priceList.itemCount > 0 && (
              <p role="alert" className="mt-2 text-xs text-danger">{t('listEditor.currencyResetHint', { count: priceList.itemCount })}</p>
            )}
          </label>
        </div>

        {!snapshot && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-app-sm border border-line px-3 py-2 text-xs text-content-secondary"
          >
            <span>{t('listEditor.missingSettings')}</span>

            <button
              type="button"
              disabled={settings.state === 'loading'}
              onClick={() => void settings.reload()}
              className={secondaryButton}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {t('actions.retry')}
            </button>
          </div>
        )}

        {!priceList && snapshot && currencies.length === 0 && (
          <p role="alert" className="text-xs text-danger">
            {t('messages.noCurrency')}
          </p>
        )}

        <label className="block">
          <span className={labelClass}>
            {t('fields.name')}
            <span className="ms-1 text-danger">*</span>
          </span>

          <input
            type="text"
            required
            maxLength={160}
            value={name}
            placeholder={t('listEditor.namePlaceholder')}
            onChange={(event) => {
              setName(event.target.value)
              clearFeedback()
            }}
            className={inputClass}
          />
        </label>

        <div>
          <span className={labelClass}>
            {t('fields.type')}
            <span className="ms-1 text-danger">*</span>
          </span>

          <select
            value={type}
            aria-label={t('fields.type')}
            onChange={(event) => {
              const next = SIMPLE_PRICE_LIST_TYPES.find(item => item === event.target.value)
              if (next) { setType(next); clearFeedback() }
              else if (priceList?.type === 'CONTRACT' && event.target.value === 'CONTRACT') {
                setType('CONTRACT'); clearFeedback()
              }
            }}
            className={inputClass}
          >
            {priceList?.type === 'CONTRACT' && <option value="CONTRACT">{t('types.CONTRACT')}</option>}
            {SIMPLE_PRICE_LIST_TYPES.map(item => <option key={item} value={item}>{t(item === 'OTHER' ? 'listEditor.customType' : `types.${item}`)}</option>)}
          </select>
          {type === 'OTHER' && (
            <label className="mt-3 block">
              <span className={labelClass}>{t('listEditor.customTypeName')}</span>
              <input
                type="text"
                list="price-list-custom-types"
                value={customTypeName}
                maxLength={80}
                placeholder={t('listEditor.customTypePlaceholder')}
                onChange={event => { setCustomTypeName(event.target.value); clearFeedback() }}
                className={inputClass}
              />
              <datalist id="price-list-custom-types">
                {Array.from(new Set(customTypes)).map(label => <option key={label} value={label} />)}
              </datalist>
              {customTypesFailed && <p className="mt-1 text-xs text-content-secondary">{t('listEditor.customTypesUnavailable')}</p>}
            </label>
          )}
        </div>

        <label className="block">
          <span className={labelClass}>
            {t('listEditor.company')}
            <span className="ms-1 text-danger">*</span>
          </span>

          {priceList ? (
            <input readOnly value={companyName(priceList.legalEntityId)} className={inputClass} />
          ) : (
            <select
              required
              value={entity}
              onChange={(event) => {
                setEntity(event.target.value)
                setCurrencySelection(null)
                clearFeedback()
              }}
              className={inputClass}
            >
              <option value="">{t('actions.select')}</option>

              {workspace.legalEntities.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}

              <option value={TENANT_WIDE}>{t('listEditor.allCompanies')}</option>
            </select>
          )}
        </label>

        {priceList && (
          <p className="text-xs leading-6 text-content-secondary">{t('listEditor.identityHelp')}</p>
        )}

        <div className="rounded-app-sm border border-line p-3">
          <label className="flex cursor-pointer items-center gap-3 text-xs font-medium text-content">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(event) => {
                setIsDefault(event.target.checked)
                clearFeedback()
              }}
              className="size-4 accent-current"
            />

            {t('fields.isDefault')}
          </label>

          {isDefault && (
            <p className="mt-2 ps-7 text-xs leading-6 text-content-secondary">
              {t('listEditor.defaultHelp')}
            </p>
          )}
        </div>

        <label className="block">
          <span className={labelClass}>
            {t('fields.description')} ({t('listEditor.optional')})
          </span>

          <textarea
            rows={2}
            maxLength={4000}
            value={description}
            placeholder={t('listEditor.descriptionPlaceholder')}
            onChange={(event) => {
              setDescription(event.target.value)
              clearFeedback()
            }}
            className={`${inputClass} resize-y py-3`}
          />
        </label>
      </fieldset>

      {visibleError && (
        <p role="alert" className="rounded-app-sm border border-line px-4 py-3 text-sm text-danger">
          {t(visibleError)}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
        <button type="submit" disabled={!canSubmit} className={primaryButton}>
          <Save size={17} aria-hidden="true" />

          {t(mutation.saving ? 'actions.saving' : 'actions.save')}
        </button>

        <button
          type="button"
          disabled={mutation.saving}
          onClick={onCancel}
          className={secondaryButton}
        >
          <X size={16} aria-hidden="true" />

          {t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}
