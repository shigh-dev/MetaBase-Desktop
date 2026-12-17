// src/renderer/src/features/update/components/UpdateNotification.tsx
import { ArrowDownCircle } from 'lucide-react'
import { Link } from 'react-router'
import { useUpdate } from '../hooks/useUpdate'
export default function UpdateNotification() {
  const { state, t } = useUpdate()
  if (!state || !['available', 'ready', 'downloading'].includes(state.phase))
    return null
  const label = t[state.phase] + ' ' + (state.latest || '')
  return (
    <Link
      to="/settings#updates"
      title={label}
      aria-label={label}
      className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-soft px-3 text-xs font-medium text-brand"
    >
      <ArrowDownCircle size={17} />
      <span className="hidden md:inline">
        {state.phase === 'downloading'
          ? (state.percent || 0) + '%'
          : t[state.phase]}
      </span>
    </Link>
  )
}
