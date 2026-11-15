// src/renderer/src/features/workspace/routes.tsx

import { defineRendererFeature } from '../../app/router'

export default defineRendererFeature({
  id: 'workspace',

  routes: [
    {
      path: '/workspace',
      access: 'session',
      load: () => import('./WorkspacePage')
    }
  ]
})