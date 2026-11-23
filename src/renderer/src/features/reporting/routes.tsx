// src\renderer\src\features\reporting\routes.tsx
import { defineRendererFeature } from '../../app/router'

export default defineRendererFeature({
  id: 'reporting',
  routes: [{ path: '/reports', access: 'session', load: () => import('./ReportingWorkspace') }]
})
