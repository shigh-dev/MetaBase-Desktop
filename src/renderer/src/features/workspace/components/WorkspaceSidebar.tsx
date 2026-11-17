// src/renderer/src/features/workspace/components/WorkspaceSidebar.tsx

import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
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
  context: WorkspaceContextResult
  lockAction: ReactNode
  logoutAction: ReactNode
  mobileOpen: boolean
  onClose: () => void
}

interface SidebarContentProps {
  context: WorkspaceContextResult
  lockAction: ReactNode
  logoutAction: ReactNode
  onNavigate?: () => void
}

function SidebarContent({
  context,
  lockAction,
  logoutAction,
  onNavigate
}: SidebarContentProps): React.JSX.Element {
  const { i18n } = useTranslation()
  const language = navigationLanguage(i18n.language)

  const securityLabel =
    language === 'fa'
      ? 'امنیت حساب'
      : language === 'ps'
        ? 'د حساب امنیت'
        : 'Account security'

  return (
    <>
      <div className="flex min-h-19 items-center gap-3 border-b border-line px-5 py-4">
        <BrandLogo size="md" decorative />

        <div className="min-w-0">
          <p className="truncate text-base font-bold tracking-tight text-content">
            MetaBase
          </p>

          <p className="truncate text-xs text-content-muted">
            Desktop ERP
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
        <WorkspaceNavigation
          context={context}
          onNavigate={onNavigate}
        />
      </div>

      <div className="border-t border-line p-3">
        <p className="px-3 pb-2 text-[11px] font-semibold text-content-muted">
          {securityLabel}
        </p>

        <div className="flex items-center gap-1 px-1">
          {lockAction}
          {logoutAction}
        </div>
      </div>
    </>
  )
}

export default function WorkspaceSidebar({
  context,
  lockAction,
  logoutAction,
  mobileOpen,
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
      <aside className="hidden w-64 shrink-0 flex-col border-e border-line bg-surface lg:flex">
        <SidebarContent
          context={context}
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
            className="absolute inset-0 bg-black/50"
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
            className="absolute inset-y-0 start-0 flex w-[min(19rem,calc(100vw-2rem))] flex-col bg-surface shadow-2xl"
          >
            <div className="absolute end-3 top-4 z-10">
              <button
                type="button"
                aria-label={closeLabel}
                onClick={onClose}
                className="flex size-10 items-center justify-center rounded-xl text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
              >
                <X
                  size={20}
                  aria-hidden="true"
                />
              </button>
            </div>

            <SidebarContent
              context={context}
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