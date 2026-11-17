// src/renderer/src/features/workspace/components/WorkspaceNavigation.tsx

import { useEffect, useId, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  WorkspaceContextResult
} from '../../../../../shared/contracts/workspace'

import {
  getVisibleNavigation
} from '../../../app/navigation/registry'

import {
  navigationLanguage,
  navigationText
} from '../../../app/navigation/types'

interface WorkspaceNavigationProps {
  context: WorkspaceContextResult
  onNavigate?: () => void
}

function isRouteActive(
  pathname: string,
  routePath: string
): boolean {
  if (routePath === '/workspace') {
    return pathname === routePath
  }

  return (
    pathname === routePath ||
    pathname.startsWith(`${routePath}/`)
  )
}

export default function WorkspaceNavigation({
  context,
  onNavigate
}: WorkspaceNavigationProps): React.JSX.Element {
  const location = useLocation()
  const { i18n } = useTranslation()
  const instanceId = useId()

  const language = navigationLanguage(i18n.language)
  const visibleFeatures = getVisibleNavigation(context)

  const activeFeature = visibleFeatures.find(
    ({ items }) =>
      items.some(
        (item) =>
          isRouteActive(location.pathname, item.path)
      )
  )

  const [expandedId, setExpandedId] =
    useState<string | null>(
      activeFeature?.feature.id ?? null
    )

  useEffect(() => {
    if (activeFeature) {
      setExpandedId(activeFeature.feature.id)
    }
  }, [activeFeature?.feature.id])

  const baseLink =
    'flex min-h-11 min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

  const activeLink =
    'bg-brand-soft text-brand'

  const inactiveLink =
    'text-content-secondary hover:bg-surface-secondary hover:text-content'

  return (
    <nav
      aria-label={
        language === 'fa'
          ? 'منوی اصلی'
          : language === 'ps'
            ? 'اصلي مېنو'
            : 'Main navigation'
      }
      className="flex flex-col gap-1"
    >
      {visibleFeatures.map(({ feature, items }) => {
        const Icon = feature.icon

        if (items.length === 1) {
          const item = items[0]

          return (
            <NavLink
              key={feature.id}
              to={item.path}
              end={item.path === '/workspace'}
              onClick={onNavigate}
              title={navigationText(item.label, language)}
              className={({ isActive }) =>
                `${baseLink} ${
                  isActive ? activeLink : inactiveLink
                }`
              }
            >
              <Icon
                size={19}
                strokeWidth={1.8}
                className="shrink-0"
                aria-hidden="true"
              />

              <span className="min-w-0 flex-1 truncate">
                {navigationText(feature.label, language)}
              </span>
            </NavLink>
          )
        }

        const expanded = expandedId === feature.id

        const hasActiveItem = items.some(
          (item) =>
            isRouteActive(location.pathname, item.path)
        )

        const contentId =
          `${instanceId}-${feature.id}`

        return (
          <div key={feature.id} className="min-w-0">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={contentId}
              onClick={() => {
                setExpandedId(
                  expanded ? null : feature.id
                )
              }}
              className={`${baseLink} w-full text-start ${
                hasActiveItem
                  ? activeLink
                  : inactiveLink
              }`}
            >
              <Icon
                size={19}
                strokeWidth={1.8}
                className="shrink-0"
                aria-hidden="true"
              />

              <span className="min-w-0 flex-1 truncate">
                {navigationText(feature.label, language)}
              </span>

              <ChevronDown
                size={16}
                className={`shrink-0 transition-transform ${
                  expanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {expanded && (
              <div
                id={contentId}
                className="ms-5 mt-1 flex flex-col gap-1 border-s border-line ps-3"
              >
                {items.map((item) => (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === '/workspace'}
                    onClick={onNavigate}
                    title={navigationText(
                      item.label,
                      language
                    )}
                    className={({ isActive }) =>
                      `flex min-h-10 min-w-0 items-center rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
                        isActive
                          ? activeLink
                          : inactiveLink
                      }`
                    }
                  >
                    <span className="truncate">
                      {navigationText(
                        item.label,
                        language
                      )}
                    </span>
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}