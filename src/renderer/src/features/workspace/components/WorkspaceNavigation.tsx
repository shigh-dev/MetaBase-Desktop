// src/renderer/src/features/workspace/components/WorkspaceNavigation.tsx
import { useEffect, useId, useState } from 'react'
import type { MouseEvent } from 'react'
import { NavLink, useLocation } from 'react-router'
import { ChevronDown, LockKeyhole } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { showBrandsUnavailableToast } from '../../catalog/routes'
import { TAX_UI_ENABLED, showTaxUnavailableToast } from '../../tax/routes'

import type {
  WorkspaceContextResult
} from '../../../../../shared/contracts/workspace'

import {
  getNavigationFeatures,
  getVisibleNavigation,
  hasNavigationPermission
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
  const access = context.moduleAccess
  const unavailableFeatures = access ? getNavigationFeatures().flatMap((feature) => {
    const items = feature.items.filter((item) => !hasNavigationPermission(context, item.permission))
    return items.length ? [{ feature, items }] : []
  }) : []
  const unavailableLabel = language === 'fa' ? 'بخش‌های خارج از دسترس' : language === 'ps' ? 'نه لاسرسي وړ برخې' : 'Unavailable modules'
  const featuresLabel = language === 'fa' ? 'قابلیت‌های لایسنس تأییدشده' : language === 'ps' ? 'د تایید شوي جواز وړتیاوې' : 'Verified license features'
  const noFeaturesLabel = language === 'fa' ? 'هیچ قابلیت اضافی ثبت نشده است' : language === 'ps' ? 'اضافي وړتیا نشته' : 'No additional features'
  const reasonFor = (code: string): string => {
    if (!access || !access.registeredPermissionCodes.includes(code)) {
      return language === 'fa' ? 'مجوز در Manifest ثبت نشده' : language === 'ps' ? 'اجازه په Manifest کې نشته' : 'Permission not registered'
    }
    if (!access.licensedPermissionCodes.includes(code)) {
      return language === 'fa' ? 'در لایسنس فعال نیست' : language === 'ps' ? 'په جواز کې فعال نه دی' : 'Not included in license'
    }
    if (context.permissions.some((permission) => permission.code === code)) {
      return language === 'fa' ? 'در محدودهٔ فعلی در دسترس نیست' : language === 'ps' ? 'په اوسنۍ ساحه کې نشته' : 'Not available in current scope'
    }
    return language === 'fa' ? 'مجوز مؤثر موجود نیست' : language === 'ps' ? 'اغېزمنه اجازه نشته' : 'Effective permission missing'
  }


  const activeFeature = visibleFeatures.find(
    ({ feature, items }) =>
      (TAX_UI_ENABLED || feature.id !== 'tax') &&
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
    'relative flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none'

  const activeLink =
    'border-line bg-brand-soft font-semibold text-content before:absolute before:inset-y-2 before:start-0 before:w-0.5 before:rounded-full before:bg-brand'

  const inactiveLink =
    'border-transparent text-content-secondary hover:bg-surface-secondary hover:text-content'

  const handleNavigation = (event: MouseEvent<HTMLAnchorElement>, path: string): void => {
    if (path === '/catalog/brands') {
      event.preventDefault()
      showBrandsUnavailableToast()
      return
    }

    onNavigate?.()
  }

  const navigationLabel = language === 'fa' ? 'منوی اصلی' : language === 'ps' ? 'اصلي مېنو' : 'Main navigation'

  return (
    <nav aria-label={navigationLabel} className="flex flex-col gap-1">
      <p aria-hidden="true" className="px-2.5 pb-2 text-[11px] font-semibold leading-4 text-content-muted">
        {navigationLabel}
      </p>
      {visibleFeatures.map(({ feature, items }) => {
        const Icon = feature.icon

        if (!TAX_UI_ENABLED && feature.id === 'tax') {
          return (
            <button
              key={feature.id}
              type="button"
              onClick={showTaxUnavailableToast}
              className={`${baseLink} w-full cursor-pointer text-start border-transparent text-content-muted hover:bg-surface-secondary`}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md" aria-hidden="true">
                <Icon size={19} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1 break-words">
                {navigationText(feature.label, language)}
              </span>
              <LockKeyhole size={14} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
              <span className="sr-only">
                {language === 'fa' ? 'غیرفعال' : language === 'ps' ? 'غیرفعال' : 'Unavailable'}
              </span>
            </button>
          )
        }

        if (items.length === 1) {
          const item = items[0]

          return (
            <NavLink
              key={feature.id}
              to={item.path}
              end={item.path === '/workspace'}
              onClick={(event) => handleNavigation(event, item.path)}
              title={navigationText(item.label, language)}
              className={({ isActive }) =>
                `${baseLink} ${
                  isActive ? activeLink : inactiveLink
                }`
              }
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md" aria-hidden="true">
                <Icon size={19} strokeWidth={1.8} />
              </span>

              <span className="min-w-0 flex-1 break-words">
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
              title={navigationText(feature.label, language)}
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
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md" aria-hidden="true">
                <Icon size={19} strokeWidth={1.8} />
              </span>

              <span className="min-w-0 flex-1 break-words">
                {navigationText(feature.label, language)}
              </span>

              <ChevronDown
                size={14}
                strokeWidth={1.8}
                className={`shrink-0 text-content-muted transition-transform motion-reduce:transition-none ${
                  expanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {expanded && (
              <div
                id={contentId}
                className="ms-6 mt-1 mb-1 flex flex-col gap-0.5 border-s border-line ps-2"
              >
                {items.map((item) => (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === '/workspace'}
                    onClick={(event) => handleNavigation(event, item.path)}
                    title={navigationText(
                      item.label,
                      language
                    )}
                    className={({ isActive }) =>
                      `relative flex min-h-9 min-w-0 items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none ${
                        isActive
                          ? activeLink
                          : inactiveLink
                      }`
                    }
                  >
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current opacity-50" />
                    <span className="min-w-0 break-words">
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
      {access && (
        <section className="mt-4 space-y-2 border-t border-line pt-4" aria-label={unavailableLabel}>
          {unavailableFeatures.length > 0 && (
            <>
              <h2 className="px-2.5 text-[11px] font-semibold leading-4 text-content-muted">
                {unavailableLabel} ({unavailableFeatures.length})
              </h2>
              {unavailableFeatures.map(({ feature, items }) => {
                const Icon = feature.icon
                return (
                  <div key={feature.id} className="rounded-lg border border-line bg-surface-secondary px-2.5 py-2 text-content-secondary">
                    <div className="flex items-center gap-2 text-xs font-medium leading-5">
                      <Icon size={17} strokeWidth={1.8} className="shrink-0 text-content-muted" aria-hidden="true" />
                      <span className="min-w-0 flex-1 break-words">{navigationText(feature.label, language)}</span>
                      <LockKeyhole size={13} strokeWidth={1.8} className="shrink-0 text-content-muted" aria-hidden="true" />
                    </div>
                    <div className="ms-6 mt-1 space-y-1 break-words text-[11px] leading-4 text-content-muted">
                      {items.map((item) => (
                        <p key={item.id}>
                          {feature.items.length > 1 ? `${navigationText(item.label, language)}: ` : ''}
                          {item.permission ? (item.permission.anyOf?.length ? (language === 'fa' ? 'یکی از مجوزهای مرتبط لازم است' : language === 'ps' ? 'له اړوندو اجازو یوه اړینه ده' : 'One relevant permission is required') : reasonFor(item.permission.code)) : ''}
                        </p>
                      ))}
                    </div>
                  </div>
                )
              })}
            </>
          )}
          <details className="rounded-lg border border-line px-2.5 py-2.5 text-xs text-content-secondary">
            <summary className="cursor-pointer rounded-sm font-medium leading-5 focus-visible:outline-2 focus-visible:outline-brand">{featuresLabel}</summary>
            <p className="mt-2 break-words" dir="ltr">
              {access.licensedFeatures.length ? access.licensedFeatures.join(', ') : noFeaturesLabel}
            </p>
          </details>
        </section>
      )}
    </nav>
  )
}
