// src/renderer/src/features/tax/components/TaxRuleManager.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  TAX_RULE_STATUSES,
  TAX_MECHANISMS,
  TAX_TREATMENTS,
  TAX_TRANSACTION_TYPES,
  TAX_INCLUSION_MODES,
  isUpdateTaxRuleRequest
} from '../../../../../shared/contracts/tax'

import type {
  TaxRuleValues,
  TaxRuleDetailRecord,
  TaxRuleStatus,
  TaxRuleListRequest,
  TaxMechanism
} from '../../../../../shared/contracts/tax'

import {
  REGISTER_TAX_RULE,
  isRegisterTaxRuleRequest
} from '../../../../../shared/contracts/tax-policy-entry'

import { useTaxRules, taxOperations, isScopedTaxRecord } from '../hooks/useTax'

import {
  taxInput,
  taxPolicyLabels,
  optionalTaxText,
  TaxField,
  TaxText,
  TaxSelect,
  TaxCheck,
  TaxDate,
  TaxCompany,
  TaxReferencePicker,
  TaxPolicyDialog,
  TaxPolicyManager
} from './TaxPolicyFields'

import type { TaxPolicyProps } from './TaxPolicyFields'

function defaults(): TaxRuleValues {
  return {
    legalEntityId: null,
    taxCategoryId: '',
    productId: null,
    code: '',
    name: '',
    description: null,
    transactionType: 'BOTH',
    mechanism: 'OTHER',
    treatment: 'TAXABLE',
    inclusionMode: 'INHERIT_PRICE',
    countryCode: 'AF',
    regionCode: null,
    cityCode: null,
    jurisdictionCode: null,
    taxAuthorityCode: null,
    taxAuthorityName: null,
    legalReference: null,
    legalReferenceUrl: null,
    regulationVersion: null,
    isCompound: false,
    compoundSequence: 0,
    isDefaultForCategory: false,
    requiresTaxIdentification: false,
    requiresExemptionCertificate: false,
    appliesToDomestic: true,
    appliesToImport: false,
    appliesToExport: false,
    priority: 0,
    effectiveFrom: new Date().toISOString(),
    effectiveUntil: null,
    internalNotes: null
  }
}

function copyRow(row: TaxRuleDetailRecord | null): TaxRuleValues {
  const initial = defaults()

  if (!row) return initial

  return Object.fromEntries(
    (Object.keys(initial) as (keyof TaxRuleValues)[]).map((key) => [key, row[key]])
  ) as unknown as TaxRuleValues
}

const transitions: Record<TaxRuleStatus, readonly TaxRuleStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'EXPIRED', 'SUPERSEDED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED', 'ARCHIVED'],
  EXPIRED: ['ARCHIVED'],
  SUPERSEDED: ['ARCHIVED'],
  ARCHIVED: []
}

function normalize(v: TaxRuleValues): TaxRuleValues {
  return {
    ...v,
    name: v.name.trim(),
    description: optionalTaxText(v.description ?? ''),
    countryCode: v.countryCode.trim().toUpperCase(),
    regionCode: optionalTaxText(v.regionCode ?? ''),
    cityCode: optionalTaxText(v.cityCode ?? ''),
    jurisdictionCode: optionalTaxText(v.jurisdictionCode ?? ''),
    taxAuthorityCode: optionalTaxText(v.taxAuthorityCode ?? ''),
    taxAuthorityName: optionalTaxText(v.taxAuthorityName ?? ''),
    legalReference: optionalTaxText(v.legalReference ?? ''),
    legalReferenceUrl: optionalTaxText(v.legalReferenceUrl ?? ''),
    regulationVersion: optionalTaxText(v.regulationVersion ?? ''),
    internalNotes: optionalTaxText(v.internalNotes ?? '')
  }
}

function RuleEditor({
  row,
  identityKey,
  legalEntities,
  onClose,
  onSaved
}: Pick<TaxPolicyProps, 'identityKey' | 'legalEntities'> & {
  row: TaxRuleDetailRecord | null
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = taxPolicyLabels(i18n.language)
  const tenantId = identityKey.split(':')[0]

  const [values, setValues] = useState<TaxRuleValues>(() => copyRow(row))

  const [mechanism, setMechanism] = useState<TaxMechanism | ''>(row?.mechanism ?? '')

  function set<K extends keyof TaxRuleValues>(key: K, value: TaxRuleValues[K]): void {
    setValues((old) => ({ ...old, [key]: value }))
  }

  async function save(): Promise<void> {
    if (!mechanism) throw new Error('INVALID_PAYLOAD')

    const normalized = normalize({
      ...values,
      mechanism
    })

    let result: TaxRuleDetailRecord

    if (row) {
      const request = {
        ...normalized,
        ruleId: row.id,
        version: row.version
      }

      if (!isUpdateTaxRuleRequest(request)) {
        throw new Error('INVALID_PAYLOAD')
      }

      result = await taxOperations.rules.update(request)
    } else {
      const { code: _code, ...request } = normalized

      if (!isRegisterTaxRuleRequest(request)) {
        throw new Error('INVALID_PAYLOAD')
      }

      result = await window.api.rpc.invoke<TaxRuleDetailRecord>(REGISTER_TAX_RULE, request)
    }

    if (
      !isScopedTaxRecord(result, tenantId) ||
      result.status !== 'DRAFT' ||
      result.taxCategoryId !== normalized.taxCategoryId ||
      result.legalEntityId !== normalized.legalEntityId ||
      result.productId !== normalized.productId ||
      result.mechanism !== normalized.mechanism ||
      (row
        ? result.id !== row.id || result.version !== row.version + 1 || result.code !== row.code
        : !/^TXR-[0-9]{6,36}$/.test(result.code))
    ) {
      throw new Error('INVALID_TAX_RESPONSE')
    }
  }

  return (
    <TaxPolicyDialog
      title={`${t(row ? 'actions.edit' : 'actions.create')} — ${t('sections.rules')}`}
      save={save}
      onClose={onClose}
      onSaved={onSaved}
    >
      <TaxField name={t('fields.code')}>
        <input
          readOnly
          value={row?.code ?? labels.automatic}
          className={`${taxInput} bg-surface-secondary`}
        />
      </TaxField>

      <TaxText
        name={t('fields.name')}
        value={values.name}
        onChange={(value) => set('name', value)}
        placeholder={labels.namePlaceholder}
        required
      />

      <TaxReferencePicker
        identityKey={identityKey}
        kind="category"
        name={t('fields.taxCategory')}
        required
        value={values.taxCategoryId || null}
        selectedName={row?.taxCategoryId === values.taxCategoryId ? row.taxCategoryName : null}
        onChange={(category) => {
          const id = category?.id ?? ''

          setValues((old) => ({
            ...old,
            taxCategoryId: id,
            productId: old.taxCategoryId === id ? old.productId : null
          }))
        }}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <TaxCompany
          entities={legalEntities}
          value={values.legalEntityId}
          onChange={(value) => set('legalEntityId', value)}
        />

        <TaxField name={`${t('fields.mechanism')} *`}>
          <select
            required
            value={mechanism}
            className={taxInput}
            onChange={(event) => {
              const item = TAX_MECHANISMS.find((value) => value === event.target.value)

              setMechanism(item ?? '')
            }}
          >
            <option value="">—</option>

            {TAX_MECHANISMS.map((item) => (
              <option key={item} value={item}>
                {t(`mechanisms.${item}`)}
              </option>
            ))}
          </select>
        </TaxField>

        <TaxSelect
          name={t('fields.transactionType')}
          value={values.transactionType}
          options={TAX_TRANSACTION_TYPES}
          text={(value) => t(`transactionTypes.${value}`)}
          onChange={(value) => set('transactionType', value)}
        />

        <TaxSelect
          name={t('fields.treatment')}
          value={values.treatment}
          options={TAX_TREATMENTS}
          text={(value) => t(`treatments.${value}`)}
          onChange={(value) => set('treatment', value)}
        />

        <TaxDate
          name={t('fields.effectiveFrom')}
          value={values.effectiveFrom}
          required
          onChange={(value) => set('effectiveFrom', value ?? '')}
        />

        <TaxDate
          name={t('fields.effectiveUntil')}
          value={values.effectiveUntil}
          onChange={(value) => set('effectiveUntil', value)}
        />
      </div>

      <TaxText
        name={`${t('fields.legalReference')} (${labels.optional})`}
        value={values.legalReference}
        maxLength={1000}
        onChange={(value) => set('legalReference', value)}
      />

      <TaxText
        name={`${t('fields.description')} (${labels.optional})`}
        value={values.description}
        maxLength={4000}
        multiline
        onChange={(value) => set('description', value)}
      />

      <details className="rounded-app-md border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold text-content">
          {t('h.advanced')}
        </summary>

        <div className="mt-3 space-y-3">
          <TaxReferencePicker
            key={`rule-product:${values.taxCategoryId}`}
            identityKey={identityKey}
            kind="product"
            name={`${labels.product} (${labels.optional})`}
            value={values.productId}
            selectedName={row?.productId === values.productId ? row?.productName : null}
            onChange={(product) => set('productId', product?.id ?? null)}
          />

          <p className="text-xs leading-6 text-content-secondary">{labels.productScope}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <TaxText
              name={t('fields.countryCode')}
              value={values.countryCode}
              required
              maxLength={2}
              onChange={(value) => set('countryCode', value.toUpperCase())}
            />

            <TaxSelect
              name={t('fields.inclusionMode')}
              value={values.inclusionMode}
              options={TAX_INCLUSION_MODES}
              text={(value) => t(`inclusionModes.${value}`)}
              onChange={(value) => set('inclusionMode', value)}
            />

            <TaxText
              name={t('fields.regionCode')}
              value={values.regionCode}
              maxLength={40}
              onChange={(value) => set('regionCode', value)}
            />

            <TaxText
              name={t('h.cityCode')}
              value={values.cityCode}
              maxLength={40}
              onChange={(value) => set('cityCode', value)}
            />

            <TaxText
              name={t('fields.jurisdictionCode')}
              value={values.jurisdictionCode}
              maxLength={40}
              onChange={(value) => set('jurisdictionCode', value)}
            />

            <TaxText
              name={t('h.taxAuthorityCode')}
              value={values.taxAuthorityCode}
              maxLength={120}
              onChange={(value) => set('taxAuthorityCode', value)}
            />

            <TaxText
              name={t('h.taxAuthorityName')}
              value={values.taxAuthorityName}
              maxLength={200}
              onChange={(value) => set('taxAuthorityName', value)}
            />

            <TaxText
              name={t('h.regulationVersion')}
              value={values.regulationVersion}
              maxLength={120}
              onChange={(value) => set('regulationVersion', value)}
            />

            <TaxText
              name={t('h.legalReferenceUrl')}
              value={values.legalReferenceUrl}
              maxLength={1000}
              onChange={(value) => set('legalReferenceUrl', value)}
            />

            <TaxField name={t('fields.priority')}>
              <input
                type="number"
                min={-100000}
                max={100000}
                step={1}
                value={values.priority}
                className={taxInput}
                onChange={(event) => set('priority', event.target.valueAsNumber)}
              />
            </TaxField>

            <TaxField name={t('h.compoundSequence')}>
              <input
                type="number"
                min={0}
                max={10000}
                step={1}
                value={values.compoundSequence}
                className={taxInput}
                onChange={(event) => set('compoundSequence', event.target.valueAsNumber)}
              />
            </TaxField>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                'appliesToDomestic',
                'appliesToImport',
                'appliesToExport',
                'isCompound',
                'isDefaultForCategory',
                'requiresTaxIdentification',
                'requiresExemptionCertificate'
              ] as const
            ).map((key) => (
              <TaxCheck
                key={key}
                name={t(`h.${key}`)}
                value={values[key]}
                onChange={(value) => set(key, value)}
              />
            ))}
          </div>

          <TaxText
            name={t('h.internalNotes')}
            value={values.internalNotes}
            maxLength={4000}
            multiline
            onChange={(value) => set('internalNotes', value)}
          />
        </div>
      </details>

      {values.legalEntityId === null && (
        <p className="text-xs leading-6 text-content-secondary">{labels.broadScope}</p>
      )}
    </TaxPolicyDialog>
  )
}

function RulesContent(props: TaxPolicyProps): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxRules(props.identityKey)

  return (
    <TaxPolicyManager<TaxRuleDetailRecord, TaxRuleListRequest, TaxRuleStatus>
      identityKey={props.identityKey}
      title={t('sections.rules')}
      canManage={props.canManage}
      list={list}
      statuses={TAX_RULE_STATUSES}
      canEdit={(row) => row.status === 'DRAFT' && row.rateCount === 0}
      transitions={(row) => transitions[row.status]}
      changeStatus={(row, status) =>
        taxOperations.rules.changeStatus({
          ruleId: row.id,
          version: row.version,
          status,
          approvalReference: null
        })
      }
      describe={(row) => (
        <div className="min-w-0 space-y-1">
          <p className="mb-pro-text font-medium text-content" title={row.taxCategoryName} tabIndex={row.taxCategoryName.length>24?0:undefined}>{row.taxCategoryName}</p>
          <div className="flex flex-wrap items-center gap-1">
            {[t(`mechanisms.${row.mechanism}`),t(`transactionTypes.${row.transactionType}`),t(`treatments.${row.treatment}`)].map((label,index)=><span key={index} className="rounded-app-sm bg-surface-secondary px-1.5 py-0.5">{label}</span>)}
          </div>
          {row.productName && <p className="mb-pro-text" title={row.productName} tabIndex={row.productName.length>24?0:undefined}>{row.productName}</p>}
          <p>{t('sections.rates')}: <bdi className="mb-pro-number">{row.rateCount}</bdi></p>
        </div>
      )}
      filter={
        <TaxReferencePicker
          identityKey={props.identityKey}
          kind="category"
          name={t('fields.taxCategory')}
          value={list.query.taxCategoryId ?? null}
          includeInactive
          onChange={(category) =>
            list.setQuery((old) => {
              const { taxCategoryId: _previous, ...rest } = old

              return {
                ...rest,
                page: 1,
                ...(category ? { taxCategoryId: category.id } : {})
              }
            })
          }
        />
      }
      renderEditor={(row, close, saved) => (
        <RuleEditor
          key={row ? `${row.id}:${row.version}` : 'new'}
          row={row}
          identityKey={props.identityKey}
          legalEntities={props.legalEntities}
          onClose={close}
          onSaved={saved}
        />
      )}
    />
  )
}

export default function TaxRuleManager(props: TaxPolicyProps): React.JSX.Element {
  return <RulesContent key={`${props.identityKey}:${props.canManage}`} {...props} />
}
