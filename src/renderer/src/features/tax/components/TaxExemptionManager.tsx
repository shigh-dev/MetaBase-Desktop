// src/renderer/src/features/tax/components/TaxExemptionManager.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  TAX_EXEMPTION_STATUSES,
  TAX_EXEMPTION_TARGETS,
  TAX_EXEMPTION_TYPES,
  isUpdateTaxExemptionRequest
} from '../../../../../shared/contracts/tax'

import type {
  TaxExemptionValues,
  TaxExemptionDetailRecord,
  TaxExemptionStatus,
  TaxExemptionTarget,
  TaxExemptionListRequest
} from '../../../../../shared/contracts/tax'

import {
  REGISTER_TAX_EXEMPTION,
  isRegisterTaxExemptionRequest,
  exemptionPercentToBasisPoints,
  exemptionBasisPointsToPercent
} from '../../../../../shared/contracts/tax-policy-entry'

import { useTaxExemptions, taxOperations, isScopedTaxRecord } from '../hooks/useTax'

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

function defaults(): TaxExemptionValues {
  return {
    legalEntityId: null,
    taxRuleId: null,
    taxCategoryId: null,
    partyId: null,
    productId: null,
    code: '',
    name: '',
    description: null,
    targetType: 'PARTY',
    exemptionType: 'FULL',
    exemptPercentageBasisPoints: null,
    countryCode: 'AF',
    regionCode: null,
    jurisdictionCode: null,
    certificateNumber: null,
    certificateIssuer: null,
    certificateReference: null,
    legalReference: null,
    legalReferenceUrl: null,
    reasonCode: null,
    reasonDetail: null,
    requiresCertificate: false,
    priority: 0,
    effectiveFrom: new Date().toISOString(),
    effectiveUntil: null,
    certificateIssuedAt: null,
    certificateExpiresAt: null
  }
}

function copyRow(row: TaxExemptionDetailRecord | null): TaxExemptionValues {
  const initial = defaults()

  if (!row) return initial

  return Object.fromEntries(
    (Object.keys(initial) as (keyof TaxExemptionValues)[]).map((key) => [key, row[key]])
  ) as unknown as TaxExemptionValues
}

const transitions: Record<TaxExemptionStatus, readonly TaxExemptionStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'ARCHIVED'],
  PENDING_APPROVAL: ['ACTIVE', 'REVOKED'],
  ACTIVE: ['SUSPENDED', 'EXPIRED', 'REVOKED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED'],
  EXPIRED: ['ARCHIVED'],
  REVOKED: ['ARCHIVED'],
  ARCHIVED: []
}

function normalize(v: TaxExemptionValues): TaxExemptionValues {
  return {
    ...v,
    name: v.name.trim(),
    description: optionalTaxText(v.description ?? ''),
    countryCode: optionalTaxText((v.countryCode ?? '').toUpperCase()),
    regionCode: optionalTaxText(v.regionCode ?? ''),
    jurisdictionCode: optionalTaxText(v.jurisdictionCode ?? ''),
    certificateNumber: optionalTaxText(v.certificateNumber ?? ''),
    certificateIssuer: optionalTaxText(v.certificateIssuer ?? ''),
    certificateReference: optionalTaxText(v.certificateReference ?? ''),
    legalReference: optionalTaxText(v.legalReference ?? ''),
    legalReferenceUrl: optionalTaxText(v.legalReferenceUrl ?? ''),
    reasonCode: optionalTaxText(v.reasonCode ?? ''),
    reasonDetail: optionalTaxText(v.reasonDetail ?? '')
  }
}

function ExemptionEditor({
  row,
  identityKey,
  legalEntities,
  onClose,
  onSaved
}: Pick<TaxPolicyProps, 'identityKey' | 'legalEntities'> & {
  row: TaxExemptionDetailRecord | null
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = taxPolicyLabels(i18n.language)
  const tenantId = identityKey.split(':')[0]

  const [values, setValues] = useState<TaxExemptionValues>(() => copyRow(row))

  const [percent, setPercent] = useState(
    () => exemptionBasisPointsToPercent(row?.exemptPercentageBasisPoints ?? null) ?? ''
  )

  const [targetRevision, setTargetRevision] = useState(0)

  function set<K extends keyof TaxExemptionValues>(key: K, value: TaxExemptionValues[K]): void {
    setValues((old) => ({ ...old, [key]: value }))
  }

  const needsParty = ['PARTY', 'PARTY_PRODUCT', 'PARTY_CATEGORY'].includes(values.targetType)

  const needsProduct = ['PRODUCT', 'PARTY_PRODUCT'].includes(values.targetType)

  const needsCategory = ['CATEGORY', 'PARTY_CATEGORY'].includes(values.targetType)

  function changeTarget(targetType: TaxExemptionTarget): void {
    setValues((old) => ({
      ...old,
      targetType,
      partyId: null,
      productId: null,
      taxCategoryId: null
    }))

    setTargetRevision((old) => old + 1)
  }

  async function save(): Promise<void> {
    const basisPoints =
      values.exemptionType === 'PARTIAL' ? exemptionPercentToBasisPoints(percent) : null

    if (values.exemptionType === 'PARTIAL' && basisPoints === null)
      throw new Error('INVALID_PAYLOAD')

    const normalized = normalize({
      ...values,
      exemptPercentageBasisPoints: basisPoints
    })

    if (normalized.requiresCertificate && !normalized.certificateNumber)
      throw new Error('INVALID_PAYLOAD')

    let result: TaxExemptionDetailRecord

    if (row) {
      const request = {
        ...normalized,
        exemptionId: row.id,
        version: row.version
      }

      if (!isUpdateTaxExemptionRequest(request)) {
        throw new Error('INVALID_PAYLOAD')
      }

      result = await taxOperations.exemptions.update(request)
    } else {
      const { code: _code, ...request } = normalized

      if (!isRegisterTaxExemptionRequest(request)) {
        throw new Error('INVALID_PAYLOAD')
      }

      result = await window.api.rpc.invoke<TaxExemptionDetailRecord>(
        REGISTER_TAX_EXEMPTION,
        request
      )
    }

    if (
      !isScopedTaxRecord(result, tenantId) ||
      result.status !== 'DRAFT' ||
      result.targetType !== normalized.targetType ||
      result.exemptionType !== normalized.exemptionType ||
      result.exemptPercentageBasisPoints !== basisPoints ||
      result.partyId !== normalized.partyId ||
      result.productId !== normalized.productId ||
      result.taxCategoryId !== normalized.taxCategoryId ||
      result.taxRuleId !== normalized.taxRuleId ||
      result.legalEntityId !== normalized.legalEntityId ||
      (row
        ? result.id !== row.id || result.version !== row.version + 1 || result.code !== row.code
        : !/^TXE-[0-9]{6,36}$/.test(result.code))
    ) {
      throw new Error('INVALID_TAX_RESPONSE')
    }
  }

  return (
    <TaxPolicyDialog
      title={`${t(row ? 'actions.edit' : 'actions.create')} — ${t('sections.exemptions')}`}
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
        placeholder={labels.namePlaceholder}
        required
        onChange={(value) => set('name', value)}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <TaxSelect
          name={t('h.targetType')}
          value={values.targetType}
          options={TAX_EXEMPTION_TARGETS}
          text={(value) => t(`exemptionTargets.${value}`)}
          onChange={changeTarget}
        />

        <TaxSelect
          name={t('h.exemptionType')}
          value={values.exemptionType}
          options={TAX_EXEMPTION_TYPES}
          text={(value) => t(`exemptionTypes.${value}`)}
          onChange={(value) => {
            setValues((old) => ({
              ...old,
              exemptionType: value,
              exemptPercentageBasisPoints: null
            }))

            setPercent('')
          }}
        />
      </div>

      {values.exemptionType === 'PARTIAL' && (
        <TaxField name={`${labels.percentage} *`}>
          <div className="flex items-center gap-3 rounded-app-md border border-line bg-surface px-3 focus-within:outline-2 focus-within:outline-brand">
            <input
              type="text"
              dir="ltr"
              inputMode="decimal"
              required
              maxLength={48}
              value={percent}
              placeholder="0.00"
              className="min-h-10 w-full min-w-0 bg-transparent text-xl font-semibold tabular-nums outline-none"
              onChange={(event) => setPercent(event.target.value)}
            />

            <span className="font-medium text-content-secondary">%</span>
          </div>

          {percent.trim() !== '' && exemptionPercentToBasisPoints(percent) === null && (
            <p className="mt-2 text-xs text-danger">{t('errors.invalidRate')}</p>
          )}
        </TaxField>
      )}

      <div key={targetRevision} className="space-y-3">
        {needsParty && (
          <TaxReferencePicker
            identityKey={identityKey}
            kind="party"
            name={labels.party}
            required
            value={values.partyId}
            onChange={(party) => set('partyId', party?.id ?? null)}
          />
        )}

        {needsProduct && (
          <TaxReferencePicker
            identityKey={identityKey}
            kind="product"
            name={labels.product}
            required
            value={values.productId}
            selectedName={row?.productId === values.productId ? row?.productName : null}
            onChange={(product) => set('productId', product?.id ?? null)}
          />
        )}

        {needsCategory && (
          <TaxReferencePicker
            identityKey={identityKey}
            kind="category"
            name={t('fields.taxCategory')}
            required
            value={values.taxCategoryId}
            selectedName={row?.taxCategoryId === values.taxCategoryId ? row?.taxCategoryName : null}
            onChange={(category) => set('taxCategoryId', category?.id ?? null)}
          />
        )}
      </div>

      <TaxCompany
        entities={legalEntities}
        value={values.legalEntityId}
        onChange={(value) => set('legalEntityId', value)}
      />

      <details
        className="rounded-app-md border border-line p-3"
        open={values.taxRuleId !== null ? true : undefined}
      >
        <summary className="cursor-pointer text-sm font-medium">
          {t('fields.taxRule')} — {labels.optional}
        </summary>

        <div className="mt-3 space-y-3">
          <TaxReferencePicker
            identityKey={identityKey}
            kind="rule"
            name={t('fields.taxRule')}
            value={values.taxRuleId}
            selectedName={row?.taxRuleId === values.taxRuleId ? row?.taxRuleName : null}
            onChange={(rule) => set('taxRuleId', rule?.id ?? null)}
          />

          <p className="text-xs leading-6 text-content-secondary">{labels.ruleScope}</p>
        </div>
      </details>

      <div className="grid gap-3 sm:grid-cols-2">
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

      <TaxCheck
        name={t('h.requiresCertificate')}
        value={values.requiresCertificate}
        onChange={(value) => set('requiresCertificate', value)}
      />

      <TaxText
        name={t('fields.certificateNumber')}
        value={values.certificateNumber}
        required={values.requiresCertificate}
        onChange={(value) => set('certificateNumber', value)}
      />

      <TaxText
        name={`${t('fields.legalReference')} (${labels.optional})`}
        value={values.legalReference}
        maxLength={1000}
        onChange={(value) => set('legalReference', value)}
      />

      <TaxText
        name={`${t('h.reasonDetail')} (${labels.optional})`}
        value={values.reasonDetail}
        maxLength={4000}
        multiline
        onChange={(value) => set('reasonDetail', value)}
      />

      <details className="rounded-app-md border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">{t('h.advanced')}</summary>

        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <TaxDate
              name={t('h.certificateIssuedAt')}
              value={values.certificateIssuedAt}
              onChange={(value) => set('certificateIssuedAt', value)}
            />

            <TaxDate
              name={t('h.certificateExpiresAt')}
              value={values.certificateExpiresAt}
              onChange={(value) => set('certificateExpiresAt', value)}
            />

            <TaxText
              name={t('h.certificateIssuer')}
              value={values.certificateIssuer}
              maxLength={200}
              onChange={(value) => set('certificateIssuer', value)}
            />

            <TaxText
              name={t('h.certificateReference')}
              value={values.certificateReference}
              maxLength={300}
              onChange={(value) => set('certificateReference', value)}
            />

            <TaxText
              name={t('fields.countryCode')}
              value={values.countryCode}
              maxLength={2}
              onChange={(value) => set('countryCode', value.toUpperCase())}
            />

            <TaxText
              name={t('fields.regionCode')}
              value={values.regionCode}
              maxLength={40}
              onChange={(value) => set('regionCode', value)}
            />

            <TaxText
              name={t('fields.jurisdictionCode')}
              value={values.jurisdictionCode}
              maxLength={40}
              onChange={(value) => set('jurisdictionCode', value)}
            />

            <TaxText
              name={t('h.legalReferenceUrl')}
              value={values.legalReferenceUrl}
              maxLength={1000}
              onChange={(value) => set('legalReferenceUrl', value)}
            />

            <TaxText
              name={t('h.reasonCode')}
              value={values.reasonCode}
              maxLength={120}
              onChange={(value) => set('reasonCode', value)}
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
          </div>

          <TaxText
            name={t('fields.description')}
            value={values.description}
            maxLength={4000}
            multiline
            onChange={(value) => set('description', value)}
          />
        </div>
      </details>

      {(values.legalEntityId === null || values.taxRuleId === null) && (
        <p className="text-xs leading-6 text-content-secondary">{labels.broadScope}</p>
      )}
    </TaxPolicyDialog>
  )
}

function ExemptionsContent(props: TaxPolicyProps): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxExemptions(props.identityKey)

  return (
    <TaxPolicyManager<TaxExemptionDetailRecord, TaxExemptionListRequest, TaxExemptionStatus>
      identityKey={props.identityKey}
      title={t('sections.exemptions')}
      canManage={props.canManage}
      list={list}
      statuses={TAX_EXEMPTION_STATUSES}
      canEdit={(row) => row.status === 'DRAFT' && !row.isSystemProtected}
      transitions={(row) => (row.isSystemProtected ? [] : transitions[row.status])}
      changeStatus={(row, status) =>
        taxOperations.exemptions.changeStatus({
          exemptionId: row.id,
          version: row.version,
          status,
          approvalReference: null
        })
      }
      describe={(row) => (
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-content">{t(`exemptionTargets.${row.targetType}`)}</p>
          <div className="flex flex-wrap gap-1 items-center"><span className="rounded-app-sm bg-surface-secondary px-1.5 py-0.5">{t(`exemptionTypes.${row.exemptionType}`)}</span>
            {row.exemptionType==='PARTIAL'&&<bdi className="mb-pro-number font-semibold text-content">{exemptionBasisPointsToPercent(row.exemptPercentageBasisPoints)??'—'}%</bdi>}
          </div>
          {[row.taxCategoryName,row.productName,row.taxRuleName].map((name,index)=>name?<p key={index} className="mb-pro-text" title={name} tabIndex={name.length>24?0:undefined}>{name}</p>:null)}
          {row.certificateNumber&&<p>{t('fields.certificateNumber')}: <bdi className="mb-pro-number">{row.certificateNumber}</bdi></p>}
        </div>
      )}
      filter={
        <TaxReferencePicker
          identityKey={props.identityKey}
          kind="rule"
          name={t('fields.taxRule')}
          value={list.query.taxRuleId ?? null}
          includeInactive
          onChange={(rule) =>
            list.setQuery((old) => {
              const { taxRuleId: _previous, ...rest } = old

              return {
                ...rest,
                page: 1,
                ...(rule ? { taxRuleId: rule.id } : {})
              }
            })
          }
        />
      }
      renderEditor={(row, close, saved) => (
        <ExemptionEditor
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

export default function TaxExemptionManager(props: TaxPolicyProps): React.JSX.Element {
  return <ExemptionsContent key={`${props.identityKey}:${props.canManage}`} {...props} />
}
