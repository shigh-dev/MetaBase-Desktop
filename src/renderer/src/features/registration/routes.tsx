// src/renderer/src/features/registration/routes.tsx

/// <reference types="vite/client" />

import type { ComponentType } from 'react'
import type { RendererFeature } from '../../app/router'

const pages = import.meta.glob<{
  default: ComponentType
}>('./RegistrationPage.tsx')

const loadRegistrationPage = pages['./RegistrationPage.tsx']

const feature = {
  id: 'registration',

  routes: loadRegistrationPage
    ? [
        {
          path: '/registration',
          access: 'public' as const,
          load: loadRegistrationPage
        }
      ]
    : []
} satisfies RendererFeature

export default feature