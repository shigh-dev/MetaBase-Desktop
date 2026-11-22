// src\renderer\src\features\pos\routes.tsx
import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/pos/en'
import fa from '../../i18n/pos/fa'
import ps from '../../i18n/pos/ps'
let registered = false
export function ensurePosTranslations(): void {
  if (registered) return
  registerFeatureTranslations('pos', { en, fa, ps })
  registered = true
}
export default defineRendererFeature({ id: 'pos', routes: [
  { path: '/pos', access: 'session', load: () => import('./PosWorkspace') }
] })
