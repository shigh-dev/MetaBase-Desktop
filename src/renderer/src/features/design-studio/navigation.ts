import { Palette } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'
import { STUDIO_PERMISSIONS } from '../../../../shared/contracts/design-studio/design-studio'
export default defineNavigationFeature({
 id:'design-studio',order:85,label:{fa:'استودیوی طراحی',ps:'د ډیزاین سټوډیو',en:'Design Studio'},icon:Palette,
 items:[
  {id:'design-studio-editor',path:'/design-studio',label:{fa:'طراحی قالب‌ها',ps:'د قالبونو ډیزاین',en:'Template designer'},permission:{code:STUDIO_PERMISSIONS.MANAGE,scope:'BRANCH'}},
  {id:'design-studio-reports',path:'/design-studio/reports',label:{fa:'چاپ گزارش‌ها',ps:'د راپورونو چاپ',en:'Print reports'},permission:{code:STUDIO_PERMISSIONS.MANAGE,scope:'BRANCH'}}
 ]
})
