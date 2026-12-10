// src/renderer/src/app/navigation/types.ts

import type { LucideIcon } from 'lucide-react'

export type NavigationLanguage = 'fa' | 'ps' | 'en'

export type NavigationScope =
  | 'TENANT'
  | 'LEGAL_ENTITY'
  | 'BRANCH'

export interface NavigationLabel {
  readonly fa: string
  readonly ps: string
  readonly en: string
}

export interface NavigationPermissionRequirement {
  readonly code: string
  readonly scope?: NavigationScope
}

/** A permission and optional alternative permissions (OR, not AND). */
export interface NavigationPermission extends NavigationPermissionRequirement {
  readonly anyOf?: readonly NavigationPermissionRequirement[]
}

export interface NavigationItem {
  readonly id: string
  readonly path: string
  readonly label: NavigationLabel
  readonly permission: NavigationPermission | null
}

export interface NavigationFeature {
  readonly id: string
  readonly order: number
  readonly label: NavigationLabel
  readonly icon: LucideIcon
  readonly items: readonly NavigationItem[]
}

export function defineNavigationFeature(
  feature: NavigationFeature
): NavigationFeature {
  return feature
}

export function navigationLanguage(
  language: string
): NavigationLanguage {
  if (language.startsWith('ps')) {
    return 'ps'
  }

  if (language.startsWith('en')) {
    return 'en'
  }

  return 'fa'
}

export function navigationText(
  label: NavigationLabel,
  language: NavigationLanguage
): string {
  return label[language]
}