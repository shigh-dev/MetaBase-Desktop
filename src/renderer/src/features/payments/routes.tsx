// src\renderer\src\features\payments\routes.tsx
import { defineRendererFeature } from '../../app/router'

export default defineRendererFeature({
  id: 'payments',
  routes: [
    { path: '/payments', access: 'session', load: () => import('./PaymentsWorkspace') }
  ]
})
