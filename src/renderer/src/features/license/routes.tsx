// src/renderer/src/features/license/routes.tsx

import { defineRendererFeature } from '../../app/router'

export default defineRendererFeature({
  id: 'license',
  routes: [
    {
      path: '/license',
      access: 'public',
      load: () => import('./LicensePage')
    }
  ]
})