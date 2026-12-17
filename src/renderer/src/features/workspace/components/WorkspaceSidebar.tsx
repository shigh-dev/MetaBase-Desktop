// src/renderer/src/features/workspace/components/WorkspaceSidebar.tsx
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X, Building2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  WorkspaceContextResult
} from '../../../../../shared/contracts/workspace'

import {
  navigationLanguage
} from '../../../app/navigation/types'

import BrandLogo from '@renderer/components/BrandLogo'
import WorkspaceNavigation from './WorkspaceNavigation'


interface WorkspaceSidebarProps {
  context?: WorkspaceContextResult
  branch?: { navigation: (onNavigate?: () => void) => ReactNode; closeLabel: string }
  lockAction: ReactNode
  logoutAction: ReactNode
  mobileOpen: boolean
  desktopOpen: boolean
  onClose: () => void
}

interface SidebarContentProps {
  context?: WorkspaceContextResult
  branch?: { navigation: (onNavigate?: () => void) => ReactNode; closeLabel: string }
  lockAction: ReactNode
  logoutAction: ReactNode
  onNavigate?: () => void
}

function SidebarContent({
  context,
  branch,
  lockAction,
  logoutAction,
  onNavigate
}: SidebarContentProps): React.JSX.Element {
  const { i18n } = useTranslation()
  const language = navigationLanguage(i18n.language)

  const securityLabel = branch?.closeLabel ?? (
    language === 'fa'
      ? 'امنیت حساب'
      : language === 'ps'
        ? 'د حساب امنیت'
        : 'Account security')

  return (
    <>
      <div className="flex min-h-14 shrink-0 items-center gap-2.5 border-b border-line ps-3 pe-14 py-2 lg:pe-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-app-md border border-line bg-surface-secondary">
          <BrandLogo size="sm" decorative />
        </div>

        <div className="min-w-0">
          <p className="truncate text-base font-bold leading-5 tracking-tight text-content">
            MetaBase
          </p>
        </div>
      </div>

      {context && <div className="mx-3 mt-3 flex min-w-0 items-center gap-2 rounded-app-md border border-line bg-surface-secondary px-2.5 py-2 text-xs font-medium text-content-secondary"><Building2 size={16} className="shrink-0 text-brand" aria-hidden="true"/><span className="min-w-0 break-words" dir="auto">{context.branches.find(item=>item.id===context.activeBranchId)?.name ?? context.tenant.name}</span></div>}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2.5 py-2 [scrollbar-width:thin] [scrollbar-color:var(--mb-border-strong)_transparent]">
        {branch ? branch.navigation(onNavigate) : context && <WorkspaceNavigation context={context} onNavigate={onNavigate} />}
      </div>

      <div className="shrink-0 border-t border-line px-2.5 py-2">
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-app-md border border-line bg-surface-secondary ps-3 pe-1 py-1">
          <p className="min-w-0 break-words text-xs font-medium leading-5 text-content-secondary">
            {securityLabel}
          </p>

          <div className="flex shrink-0 items-center gap-0.5 [&>button]:size-9 [&>button]:rounded-lg [&>button]:hover:bg-surface-hover">
            {lockAction}
            {logoutAction}
          </div>
        </div>
      </div>
    </>
  )
}

export default function WorkspaceSidebar({
  context,
  branch,
  lockAction,
  logoutAction,
  mobileOpen,
  desktopOpen,
  onClose
}: WorkspaceSidebarProps): React.JSX.Element {
  const mobilePanelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!mobileOpen) {
      return
    }

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    const panel = mobilePanelRef.current

    panel
      ?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href]'
      )
      ?.focus()

    const handleKeyDown = (
      event: KeyboardEvent
    ): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }

      if (
        event.key !== 'Tab' ||
        !panel
      ) {
        return
      }

      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled])'
        )
      )

      if (focusable.length === 0) {
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault()
        last.focus()
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener(
      'keydown',
      handleKeyDown
    )

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown
      )

      previousFocus?.focus()
    }
  }, [mobileOpen, onClose])

  const { i18n } = useTranslation()
  const language = navigationLanguage(i18n.language)

  const closeLabel =
    language === 'fa'
      ? 'بستن منو'
      : language === 'ps'
        ? 'مېنو بندول'
        : 'Close navigation'

  return (
    <>
      <aside className={`mb-sidebar sticky top-0 hidden h-dvh w-56 shrink-0 self-start flex-col border-e border-line bg-surface text-content ${desktopOpen ? "lg:flex" : "lg:hidden"}`}>
        <SidebarContent
          context={context}
          branch={branch}
          lockAction={lockAction}
          logoutAction={logoutAction}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="absolute inset-0 bg-black/60"
          />

          <div
            ref={mobilePanelRef}
            role="dialog"
            aria-modal="true"
            aria-label={
              language === 'fa'
                ? 'ناوبری برنامه'
                : language === 'ps'
                  ? 'د پروګرام لارښود'
                  : 'Application navigation'
            }
            className={`mb-sidebar absolute inset-y-0 start-0 flex w-[min(19rem,calc(100vw-2rem))] flex-col border-e border-line bg-surface text-content shadow-2xl`}
          >
            <div className="absolute end-3 top-3 z-10">
              <button
                type="button"
                aria-label={closeLabel}
                onClick={onClose}
                className="flex size-10 items-center justify-center rounded-lg border border-line bg-surface-secondary text-content-secondary transition-colors hover:bg-surface-hover hover:text-content focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"
              >
                <X
                  size={18}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </button>
            </div>

            <SidebarContent
              context={context}
              branch={branch}
              lockAction={lockAction}
              logoutAction={logoutAction}
              onNavigate={onClose}
            />
          </div>
        </div>
      )}
    </>
  )
}
