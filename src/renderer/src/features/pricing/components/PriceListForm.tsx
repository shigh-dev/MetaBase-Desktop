// src/renderer/src/features/pricing/components/PriceListForm.tsx

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { Boxes, Lock, RefreshCw, Save, ShoppingBag, Truck, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { isUpdatePriceListRequest } from '../../../../../shared/contracts/pricing'

import type {
  PriceListRecord,
  UpdatePriceListRequest
} from '../../../../../shared/contracts/pricing'

import {
  SIMPLE_PRICE_LIST_TYPES,
  isRegisterPriceListRequest
} from '../../../../../shared/contracts/price-list-registration'

import type { SimplePriceListType } from '../../../../../shared/contracts/price-list-registration'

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
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const secondaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const TENANT_WIDE = 'TENANT_WIDE'

const typeIcons = {
  RETAIL: ShoppingBag,
  WHOLESALE: Boxes,
  PURCHASE_REFERENCE: Truck
} as const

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

  const [type, setType] = useState<SimplePriceListType>('RETAIL')

  const [entity, setEntity] = useState(() => defaultEntity(workspace))

  const [currencySelection, setCurrencySelection] = useState<string | null>(null)

  const [isDefault, setIsDefault] = useState(priceList?.isDefault ?? false)

  const [localError, setLocalError] = useState<string | null>(null)

  const submitLock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      company: 'شرکت',
      allCompanies: 'تمام شرکت‌ها',
      automatic: 'هنگام ذخیره تعیین می‌شود',
      optional: 'اختیاری',
      namePlaceholder: 'مثلاً قیمت فروش پرچون',
      descriptionPlaceholder: 'توضیحات لیست قیمت...',
      missingSettings: 'تنظیمات ارز هنوز در دسترس نیست.',
      defaultHelp:
        'این لیست در محدوده شرکت، ارز و نوع انتخاب‌شده به‌عنوان لیست پیش‌فرض استفاده می‌شود.',
      identityHelp: 'کد، شرکت، نوع و ارز لیست موجود در ویرایش عادی تغییر نمی‌کنند.'
    },

    ps: {
      company: 'شرکت',
      allCompanies: 'ټول شرکتونه',
      automatic: 'د خوندي کولو پر مهال ټاکل کېږي',
      optional: 'اختیاري',
      namePlaceholder: 'لکه د پرچون پلور بیې',
      descriptionPlaceholder: 'د بیو لېست تشریح...',
      missingSettings: 'د اسعارو تنظیمات لا تر اوسه نشته.',
      defaultHelp: 'دا لېست د ټاکل شوي شرکت، اسعارو او ډول لپاره د اصلي لېست په توګه کارول کېږي.',
      identityHelp: 'د موجود لېست کوډ، شرکت، ډول او اسعار په عادي سمون کې نه بدلېږي.'
    },

    en: {
      company: 'Company',
      allCompanies: 'All companies',
      automatic: 'Assigned on save',
      optional: 'Optional',
      namePlaceholder: 'e.g. Retail selling prices',
      descriptionPlaceholder: 'Price list description...',
      missingSettings: 'Currency settings are not available yet.',
      defaultHelp:
        'Use this list as the default for the selected company, currency and price type.',
      identityHelp:
        'The existing code, company, type and currency are fixed in the standard editor.'
    }
  }[language]

  const currencies = Array.from(
    new Set((snapshot?.activeCurrencies ?? []).filter((code) => /^[A-Z]{3}$/.test(code)))
  ).sort()

  const configuredCurrency =
    entity === TENANT_WIDE
      ? snapshot?.configuration.defaultCurrencyCode
      : snapshot?.legalEntity?.id === entity
        ? snapshot.legalEntityConfiguration?.defaultCurrencyCode
        : undefined

  const automaticCurrency =
    configuredCurrency && currencies.includes(configuredCurrency)
      ? configuredCurrency
      : currencies.length === 1
        ? currencies[0]
        : ''

  const currencyCode = currencySelection ?? automaticCurrency

  const entityValid =
    entity === TENANT_WIDE || workspace.legalEntities.some((row) => row.id === entity)

  const locked =
    !canManage ||
    priceList?.isSystemProtected === true ||
    priceList?.status === 'ARCHIVED' ||
    priceList?.status === 'EXPIRED'

  const disabled = locked || mutation.saving

  const canSubmit =
    !disabled &&
    Boolean(name.trim()) &&
    (priceList !== null || (entityValid && snapshot !== null && currencies.includes(currencyCode)))

  function clearFeedback(): void {
    setLocalError(null)
    mutation.clearError()
  }

  function companyName(id: string | null): string {
    if (id === null) {
      return labels.allCompanies
    }

    return workspace.legalEntities.find((row) => row.id === id)?.name ?? '—'
  }

  function currencyLabel(code: string): string {
    try {
      const display = new Intl.DisplayNames(
        [language === 'fa' ? 'fa-AF' : language === 'ps' ? 'ps-AF' : 'en'],
        { type: 'currency' }
      ).of(code)

      return display && display !== code ? `${code} — ${display}` : code
    } catch {
      return code
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!canSubmit || submitLock.current) return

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
          result.type !== request.type ||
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
        currencyCode: priceList.currencyCode,
        type: priceList.type,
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
        isDefault === priceList.isDefault
      ) {
        onCancel()
        return
      }

      operation = async () => {
        const result = await priceListsApi.update(request)

        if (
          !isExpectedPriceList(result, workspace.tenant.id) ||
          result.id !== priceList.id ||
          result.code !== priceList.code ||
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
    <form onSubmit={(event) => void save(event)} aria-busy={mutation.saving} className="space-y-5">
      <fieldset disabled={disabled} className="space-y-5 disabled:opacity-70">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0">
            <span className={labelClass}>{t('fields.code')}</span>

            <div className="relative">
              <input
                type="text"
                readOnly
                dir={priceList ? 'ltr' : undefined}
                value={priceList?.code ?? labels.automatic}
                className={`${inputClass} bg-surface-secondary pe-10`}
              />

              <Lock
                size={16}
                className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-content-muted"
                aria-hidden="true"
              />
            </div>
          </label>

          <label className="block min-w-0">
            <span className={labelClass}>
              {t('fields.currency')}
              <span className="ms-1 text-danger">*</span>
            </span>

            {priceList ? (
              <input
                readOnly
                value={currencyLabel(priceList.currencyCode)}
                className={inputClass}
              />
            ) : (
              <select
                required
                value={currencyCode}
                disabled={!snapshot}
                onChange={(event) => {
                  setCurrencySelection(event.target.value)
                  clearFeedback()
                }}
                className={inputClass}
              >
                <option value="">{t('actions.select')}</option>

                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {currencyLabel(code)}
                  </option>
                ))}
              </select>
            )}
          </label>
        </div>

        {!priceList && !snapshot && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs text-content-secondary"
          >
            <span>{labels.missingSettings}</span>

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
            placeholder={labels.namePlaceholder}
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

          {priceList ? (
            <div className="flex min-h-11 items-center rounded-xl border border-line bg-surface-secondary px-3 text-sm font-medium text-content">
              {t(`types.${priceList.type}`)}
            </div>
          ) : (
            <div role="group" aria-label={t('fields.type')} className="grid gap-2 sm:grid-cols-3">
              {SIMPLE_PRICE_LIST_TYPES.map((item) => {
                const Icon = typeIcons[item]

                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={type === item}
                    onClick={() => {
                      setType(item)
                      clearFeedback()
                    }}
                    className={`flex min-h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border px-3 py-4 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                      type === item
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-line text-content-secondary hover:bg-surface-secondary'
                    }`}
                  >
                    <Icon size={23} aria-hidden="true" />
                    {t(`types.${item}`)}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <label className="block">
          <span className={labelClass}>
            {labels.company}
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

              <option value={TENANT_WIDE}>{labels.allCompanies}</option>
            </select>
          )}
        </label>

        {priceList && (
          <p className="text-xs leading-6 text-content-secondary">{labels.identityHelp}</p>
        )}

        <div className="rounded-xl border border-line p-3">
          <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-content">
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
              {labels.defaultHelp}
            </p>
          )}
        </div>

        <label className="block">
          <span className={labelClass}>
            {t('fields.description')} ({labels.optional})
          </span>

          <textarea
            rows={3}
            maxLength={4000}
            value={description}
            placeholder={labels.descriptionPlaceholder}
            onChange={(event) => {
              setDescription(event.target.value)
              clearFeedback()
            }}
            className={`${inputClass} resize-y py-3`}
          />
        </label>
      </fieldset>

      {visibleError && (
        <p role="alert" className="rounded-xl border border-line px-4 py-3 text-sm text-danger">
          {t(visibleError)}
        </p>
      )}

      <div className="flex flex-wrap gap-3 border-t border-line pt-4">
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
