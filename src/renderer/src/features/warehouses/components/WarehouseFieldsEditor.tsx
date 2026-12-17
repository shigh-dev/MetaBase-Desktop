import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useWarehouseMutation } from '../hooks/useWarehouseResources'

export type WarehouseFieldType = 'text' | 'textarea' | 'checkbox' | 'integer' | 'bigint' | 'json' | 'select'
export interface WarehouseFieldSpec {
  readonly key: string
  readonly type: WarehouseFieldType
  readonly options?: readonly string[]
  readonly optionNamespace?: 'types' | 'locationTypes' | 'binTypes'
  readonly required?: boolean
  readonly sensitive?: boolean
  readonly maxLength?: number
  readonly min?: number
  readonly max?: number
  readonly group?: 'general' | 'operations' | 'capacity' | 'contact' | 'advanced'
}
export interface WarehouseFieldsEditorProps<T> {
  readonly identityKey: string
  readonly recordId: string | null
  readonly recordVersion?: number
  readonly initial: object
  readonly fields: readonly WarehouseFieldSpec[]
  readonly code?: string
  readonly onSave: (changes: Readonly<Record<string, unknown>>) => Promise<T>
  readonly onSaved: (record: T) => void
  readonly onCancel: () => void
  readonly canManage: boolean
  readonly canManageSensitive: boolean
  readonly title: string
}

const inputClass = 'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const optionalText = (value: unknown): string => value === null || value === undefined ? '' : String(value)
const showValue = (value: unknown, field: WarehouseFieldSpec): string => {
  if (field.type === 'json') return value === null || value === undefined ? '' : JSON.stringify(value, null, 2)
  return optionalText(value)
}
function parseField(value: string, field: WarehouseFieldSpec): unknown {
  if (field.type === 'integer') {
    if (value.trim() === '') return null
    const n = Number(value)
    if (!Number.isSafeInteger(n) || (field.min !== undefined && n < field.min) ||
        (field.max !== undefined && n > field.max)) throw new Error('errors.invalidNumber')
    return n
  }
  if (field.type === 'bigint') {
    if (value.trim() === '') return null
    if (!/^(0|[1-9][0-9]*)$/.test(value.trim()) || BigInt(value.trim()) > 9223372036854775807n) {
      throw new Error('errors.invalidCapacity')
    }
    return value.trim()
  }
  if (field.type === 'json') {
    if (value.trim() === '') return null
    const parsed: unknown = JSON.parse(value)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('errors.invalidJson')
    return parsed
  }
  if (field.type === 'text' || field.type === 'textarea') {
    const trimmed = value.trim()
    if (field.maxLength !== undefined && trimmed.length > field.maxLength) throw new Error('errors.invalidRequest')
    if (field.required && !trimmed) throw new Error('errors.invalidRequest')
    return field.required ? trimmed : (trimmed || null)
  }
  return value
}

export default function WarehouseFieldsEditor<T>({
  identityKey, recordId, recordVersion, initial, fields, code, onSave, onSaved, onCancel,
  canManage, canManageSensitive, title
}: WarehouseFieldsEditorProps<T>): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const mutation = useWarehouseMutation()
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [dirty, setDirty] = useState<readonly string[]>([])
  const [localError, setLocalError] = useState<string | null>(null)
  useEffect(() => {
    setValues(Object.fromEntries(fields.map((f) => [f.key,
      f.type === 'checkbox' ? (initial as Record<string, unknown>)[f.key] === true : showValue((initial as Record<string, unknown>)[f.key], f)
    ])))
    setDirty([])
    setLocalError(null)
    mutation.clearError()
  }, [identityKey, recordId, recordVersion])
  const locked = !canManage || mutation.saving
  const change = (key: string, value: string | boolean): void => {
    setValues((prev) => ({ ...prev, [key]: value }))
    setDirty((prev) => prev.includes(key) ? prev : [...prev, key])
    setLocalError(null)
  }
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (locked) return
    const changes: Record<string, unknown> = {}
    try {
      for (const f of fields) {
        if (!dirty.includes(f.key) && recordId !== null) continue
        if (f.sensitive && !canManageSensitive) continue
        const raw = values[f.key] ?? (f.type === 'checkbox' ? false : '')
        changes[f.key] = f.type === 'checkbox' ? raw === true : parseField(String(raw), f)
      }
      if (recordId !== null && Object.keys(changes).length === 0) {
        setLocalError('messages.noChanges')
        return
      }
      const result = await mutation.execute(() => onSave(changes))
      onSaved(result)
    } catch (error: unknown) {
      if (error instanceof SyntaxError) setLocalError('errors.invalidJson')
      else if (error instanceof Error && error.message.startsWith('errors.')) setLocalError(error.message)
    }
  }
  const groups = ['general', 'operations', 'capacity', 'contact', 'advanced'] as const
  return <form onSubmit={(event) => void submit(event)} className="space-y-3" aria-label={title}>
    <h2 className="text-lg font-bold text-content">{title}</h2>
    {code !== undefined && <p className="text-xs text-content-secondary">{t('fields.code')}: <code dir="ltr">{code}</code></p>}
    {groups.map((group) => {
      const current = fields.filter((field) => (field.group ?? 'general') === group)
      if (current.length === 0) return null
      return <fieldset key={group} className="rounded-app-md border border-line p-4">
        <legend className="px-2 text-sm font-semibold text-content">{t(`groups.${group}`)}</legend>
        <div className="grid gap-3 md:grid-cols-2">{current.map((field) => {
          const disabled = locked || (field.sensitive === true && !canManageSensitive)
          const value = values[field.key] ?? (field.type === 'checkbox' ? false : '')
          const label = t(`fields.${field.key}`)
          if (field.type === 'checkbox') return <label key={field.key} className="flex min-h-10 items-center gap-3 rounded-app-md border border-line p-3 text-sm">
            <input type="checkbox" checked={value === true} disabled={disabled}
              onChange={(e) => change(field.key, e.target.checked)} className="size-4 accent-brand"/>{label}
          </label>
          return <label key={field.key} className={field.type === 'textarea' || field.type === 'json' ? 'block md:col-span-2' : 'block'}>
            <span className="mb-1.5 block text-xs font-semibold text-content-secondary">{label}{field.required && ' *'}</span>
            {field.type === 'textarea' || field.type === 'json'
              ? <textarea rows={field.type === 'json' ? 5 : 3} value={String(value)} disabled={disabled}
                  onChange={(e) => change(field.key, e.target.value)} className={inputClass} dir={field.type === 'json' ? 'ltr' : undefined}/>
              : field.type === 'select'
                ? <select value={String(value)} disabled={disabled} onChange={(e) => change(field.key, e.target.value)} className={inputClass}>
                    {field.options?.map((option) => <option key={option} value={option}>{t(`${field.optionNamespace ?? 'types'}.${option}`)}</option>)}
                  </select>
                : <input type={field.type === 'integer' ? 'number' : 'text'} inputMode={field.type === 'bigint' ? 'numeric' : undefined}
                    min={field.min} max={field.max} step={field.type === 'integer' ? 1 : undefined}
                    required={field.required} maxLength={field.maxLength} value={String(value)} disabled={disabled}
                    onChange={(e) => change(field.key, e.target.value)} dir={field.type === 'bigint' ? 'ltr' : undefined} className={inputClass}/>}
          </label>
        })}</div>
      </fieldset>
    })}
    {(localError || mutation.error) && <p role="alert" className="rounded-app-md border border-line p-3 text-sm text-danger">{t(localError ?? mutation.error ?? 'errors.UNKNOWN')}</p>}
    <div className="flex justify-end gap-3">
      <button type="button" onClick={onCancel} disabled={mutation.saving} className="min-h-10 rounded-app-md border border-line px-4 text-sm">{t('actions.cancel')}</button>
      <button type="submit" disabled={locked} className="min-h-10 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50">{t(mutation.saving ? 'actions.saving' : 'actions.save')}</button>
    </div>
  </form>
}
