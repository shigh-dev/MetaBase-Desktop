import { defineRendererFeature } from '../../app/router'
import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/user-profile/fa'
import ps from '../../i18n/user-profile/ps'
import en from '../../i18n/user-profile/en'
let registered = false
export function ensureProfileTranslations(): void {
  if (registered) return
  registerFeatureTranslations('user-profile',{fa,ps,en})
  registered = true
}
export default defineRendererFeature({ id:'user-profile',routes:[{path:'/profile',access:'session',load:()=>import('./UserProfilePage')}] })
