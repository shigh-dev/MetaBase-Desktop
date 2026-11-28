// src/renderer/src/features/warehouses/components/WarehouseForm.tsx
import { useEffect, useRef, useState } from 'react'

import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import {
  isCreateWarehouseRequest,
  isUpdateWarehouseRequest,
  isMatchingWarehouseRegistrationPreview,
  isWarehouseRegistrationCode
} from '../../../../../shared/contracts/warehouses'

import type {
  WarehouseRecord,
  WarehouseRegistrationPreview,
  WarehouseEditableFields
} from '../../../../../shared/contracts/warehouses'

import { isWarehouseUuid } from '../../../../../shared/contracts/warehouse-validation'

import { warehousesApi } from '../hooks/useWarehouseCore'

import { useWarehouseMutation, warehouseErrorKey } from '../hooks/useWarehouseResources'

export interface WarehouseFormProps {
  readonly identityKey: string
  readonly record: WarehouseRecord | null
  readonly legalEntityId: string
  readonly branchId: string
  readonly canManage: boolean
  readonly canManageSensitive: boolean

  readonly onSaved: (record: WarehouseRecord) => void

  readonly onCancel: () => void
}

const control =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const button = 'min-h-11 rounded-xl border border-line px-4 text-sm disabled:opacity-50'

function Content({
  record,
  identityKey,
  legalEntityId,
  branchId,
  canManage,
  canManageSensitive,
  onSaved,
  onCancel
}: WarehouseFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('warehouses')

  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'

  const labels = {
    fa: {
      name: 'مثلاً گدام مرکزی',
      address: 'آدرس گدام (اختیاری)',
      description: 'توضیحات کوتاه (اختیاری)',
      auto: 'شماره پیشنهادی؛ هنگام ذخیره قطعی می‌شود.',
      pending: 'دریافت شماره خودکار…',
      active: 'گدام پس از ذخیره فعال می‌شود.',
      draft: 'گدام به‌صورت پیش‌نویس ثبت می‌شود؛ فعال‌سازی نیازمند مجوز است.',
      default: 'گدام پیش‌فرض این شعبه',
      defaultHelp: 'انتخاب این گزینه، پیش‌فرض قبلی شعبه را تغییر می‌دهد.'
    },

    ps: {
      name: 'لکه مرکزي ګدام',
      address: 'د ګدام پته (اختیاري)',
      description: 'لنډ توضیحات (اختیاري)',
      auto: 'وړاندیز شوې شمېره؛ د ثبت پر مهال وروستۍ کېږي.',
      pending: 'خودکاره شمېره اخیستل کېږي…',
      active: 'ګدام له ثبت وروسته فعالېږي.',
      draft: 'ګدام مسوده ثبتېږي؛ فعالول اجازه غواړي.',
      default: 'د دې څانګې اصلي ګدام',
      defaultHelp: 'دا ټاکنه د څانګې پخوانی اصلي ګدام بدلوي.'
    },

    en: {
      name: 'e.g. Central warehouse',
      address: 'Warehouse address (optional)',
      description: 'Short description (optional)',
      auto: 'Preview only; the number is assigned on save.',
      pending: 'Getting automatic number…',
      active: 'The warehouse will be active on save.',
      draft: 'Saved as a draft; activation requires permission.',
      default: 'Default warehouse for this branch',
      defaultHelp: 'Selecting this replaces the previous branch default.'
    }
  }[lang]

  const tenantId = identityKey.split(':')[0]

  const scope = {
    legalEntityId,
    branchId
  }

  const [name, setName] = useState(record?.name ?? '')

  const [description, setDescription] = useState(record?.description ?? '')

  const [address, setAddress] = useState(record?.addressLine1 ?? '')

  const [isDefault, setDefault] = useState(record?.isDefault ?? false)

  const [preview, setPreview] = useState<WarehouseRegistrationPreview | null>(null)

  const [previewError, setPreviewError] = useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)

  const [localError, setLocalError] = useState<string | null>(null)

  const mounted = useRef(false)

  const mutation = useWarehouseMutation()

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (record || !canManage) {
      return
    }

    let active = true

    setPreview(null)
    setPreviewError(null)

    void warehousesApi
      .preview({
        legalEntityId,
        branchId
      })
      .then((result) => {
        if (!active) return

        if (
          !isMatchingWarehouseRegistrationPreview(
            result,
            {
              legalEntityId,
              branchId
            },
            tenantId
          )
        ) {
          throw new Error('INTERNAL_ERROR')
        }

        setPreview(result)

        if (!result.canActivate) {
          setDefault(false)
        }
      })
      .catch((error) => {
        if (active) {
          setPreviewError(warehouseErrorKey(error))
        }
      })

    return () => {
      active = false
    }
  }, [record, canManage, legalEntityId, branchId, tenantId, attempt])

  const locked =
    !canManage ||
    mutation.saving ||
    !!(
      record &&
      (record.isSystemProtected ||
        !['DRAFT', 'ACTIVE', 'PAUSED'].includes(record.status) ||
        record.tenantId !== tenantId ||
        record.legalEntityId !== legalEntityId ||
        record.branchId !== branchId)
    )

  const canDefault = record
    ? record.status === 'ACTIVE' &&
      ['MAIN', 'RETAIL_BACKROOM', 'DISTRIBUTION', 'WHOLESALE'].includes(record.type)
    : preview?.canActivate === true

  function matches(result: WarehouseRecord): boolean {
    return (
      !!result &&
      isWarehouseUuid(result.id) &&
      result.tenantId === tenantId &&
      result.legalEntityId === legalEntityId &&
      result.branchId === branchId
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (locked || (!record && !preview)) {
      return
    }

    setLocalError(null)

    const normalizedName = name.normalize('NFKC').replace(/\s+/g, ' ').trim()

    const desc = description.trim() || null

    const addr = address.trim() || null

    try {
      let saved: WarehouseRecord

      if (record) {
        const changes: WarehouseEditableFields = {
          ...(name !== record.name
            ? {
                name: normalizedName
              }
            : {}),

          ...(description !== (record.description ?? '')
            ? {
                description: desc
              }
            : {}),

          ...(canManageSensitive && address !== (record.addressLine1 ?? '')
            ? {
                addressLine1: addr
              }
            : {}),

          ...(canDefault && isDefault !== record.isDefault
            ? {
                isDefault
              }
            : {})
        }

        if (!Object.keys(changes).length) {
          setLocalError('messages.noChanges')
          return
        }

        const request = {
          warehouseId: record.id,
          version: record.version,
          changes
        }

        if (!isUpdateWarehouseRequest(request)) {
          setLocalError('errors.invalidRequest')
          return
        }

        saved = await mutation.execute(async () => {
          const result = await warehousesApi.update(request)

          if (
            !matches(result) ||
            result.id !== record.id ||
            result.code !== record.code ||
            result.version !== record.version + 1
          ) {
            throw new Error('INTERNAL_ERROR')
          }

          return result
        })
      } else {
        const request = {
          ...scope,

          name: normalizedName,

          ...(desc
            ? {
                description: desc
              }
            : {}),

          ...(canManageSensitive && addr
            ? {
                addressLine1: addr
              }
            : {}),

          ...(canDefault && isDefault
            ? {
                isDefault: true
              }
            : {})
        }

        if (!isCreateWarehouseRequest(request)) {
          setLocalError('errors.invalidRequest')
          return
        }

        saved = await mutation.execute(async () => {
          const result = await warehousesApi.create(request)

          if (
            !matches(result) ||
            !isWarehouseRegistrationCode(result.code) ||
            result.version !== 1 ||
            !['ACTIVE', 'DRAFT'].includes(result.status) ||
            result.isDefault !== (request.isDefault === true)
          ) {
            throw new Error('INTERNAL_ERROR')
          }

          return result
        })
      }

      if (mounted.current) {
        onSaved(saved)
      }
    } catch {}
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-4"
      aria-label={t(record ? 'forms.edit' : 'forms.create', {
        resource: t('resources.warehouse')
      })}
    >
      <fieldset disabled={locked} className="space-y-4">
        <label className="block space-y-1">
          <span className="text-sm font-semibold">{t('fields.code')}</span>

          <input
            className={control}
            dir="ltr"
            readOnly
            value={record?.code ?? preview?.code ?? ''}
            placeholder={labels.pending}
          />

          {!record && <span className="block text-xs text-content-secondary">{labels.auto}</span>}
        </label>

        {previewError && (
          <div className="flex items-center gap-2">
            <p role="alert" className="text-sm text-danger">
              {t(previewError)}
            </p>

            <button type="button" className={button} onClick={() => setAttempt((n) => n + 1)}>
              {t('actions.refresh')}
            </button>
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-sm font-semibold">{t('fields.name')} *</span>

          <input
            autoFocus
            required
            maxLength={160}
            className={control}
            value={name}
            placeholder={labels.name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        {canManageSensitive && (
          <label className="block space-y-1">
            <span className="text-sm font-semibold">{labels.address}</span>

            <input
              maxLength={200}
              className={control}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>
        )}

        <label className="block space-y-1">
          <span className="text-sm font-semibold">{labels.description}</span>

          <input
            maxLength={2000}
            className={control}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        {canDefault && (
          <div className="rounded-xl border border-line p-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(event) => setDefault(event.target.checked)}
                className="size-4 accent-brand"
              />

              {labels.default}
            </label>

            {isDefault && !record?.isDefault && (
              <p className="mt-2 text-xs text-content-secondary">{labels.defaultHelp}</p>
            )}
          </div>
        )}

        {!record && preview && (
          <p className="text-sm text-content-secondary">
            {preview.canActivate ? labels.active : labels.draft}
          </p>
        )}
      </fieldset>

      {(localError || mutation.error) && (
        <p role="alert" className="rounded-xl border border-line p-3 text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.INTERNAL_ERROR')}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" className={button} disabled={mutation.saving} onClick={onCancel}>
          {t('actions.cancel')}
        </button>

        <button
          type="submit"
          disabled={locked || !name.trim() || (!record && !preview)}
          className="min-h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {t(mutation.saving ? 'actions.saving' : 'actions.save')}
        </button>
      </div>
    </form>
  )
}

export default function WarehouseForm(props: WarehouseFormProps): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([
        props.identityKey,
        props.legalEntityId,
        props.branchId,
        props.record?.id,
        props.record?.version,
        props.canManage,
        props.canManageSensitive
      ])}
      {...props}
    />
  )
}
