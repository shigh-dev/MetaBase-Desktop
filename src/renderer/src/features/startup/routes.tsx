// src/renderer/src/features/startup/routes.tsx

import { defineRendererFeature } from '../../app/router'

export default defineRendererFeature({
  id: 'startup',
  routes: [
    {
      path: '/startup',
      access: 'public',
      load: () => import('./SplashPage')
    }
  ]
})