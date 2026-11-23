// src\renderer\src\features\accounting\routes.tsx
import { defineRendererFeature } from '../../app/router'

export default defineRendererFeature({
  id: 'accounting',
  routes: [
    { path: '/accounting', access: 'session', load: () => import('./AccountingWorkspace') }
  ]
})
