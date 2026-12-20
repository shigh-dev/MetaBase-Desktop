// src/renderer/src/features/password-recovery/components/RecoveryCodeInput.tsx

import { useId, useRef } from 'react'
import { normalizeRecoveryCode } from '../../../../../shared/contracts/password-recovery'

interface Props {
  value: string
  onChange: (value: string) => void
  label: string
  disabled?: boolean
  invalid?: boolean
  autoFocus?: boolean
}

export default function RecoveryCodeInput({
  value, onChange, label, disabled, invalid, autoFocus
}: Props): React.JSX.Element {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-start text-sm font-medium text-content">{label}</label>
      <div dir="ltr" className="group relative" onClick={() => input.current?.focus()}>
        <div aria-hidden="true" className="grid grid-cols-6 gap-1.5 sm:gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className={[
              'flex aspect-[.92] max-h-14 min-w-0 items-center justify-center rounded-app-md border bg-field text-xl font-semibold tabular-nums text-content transition-colors',
              invalid ? 'border-danger/60' : 'border-line',
              index === Math.min(value.length, 5) && !disabled
                ? 'group-focus-within:border-brand' : '',
              disabled ? 'opacity-60' : ''
            ].join(' ')}>{value[index] ?? <span className="text-content-muted opacity-50">·</span>}</div>
          ))}
        </div>
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          dir="ltr"
          value={value}
          onChange={event => onChange(normalizeRecoveryCode(event.target.value))}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          autoFocus={autoFocus}
          className="absolute inset-0 h-full w-full cursor-text rounded-app-md border-0 bg-transparent text-transparent caret-transparent outline-none focus-visible:ring-2 focus-visible:ring-brand/60 selection:bg-transparent"
        />
      </div>
    </div>
  )
}
