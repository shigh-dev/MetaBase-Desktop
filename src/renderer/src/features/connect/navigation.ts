// src/renderer/src/features/connect/navigation.ts
import { Network } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'
const label={fa:'اتصال شعب',ps:'د څانګو نښلول',en:'MetaBase Connect'}
export default defineNavigationFeature({id:'connect',order:101,label,icon:Network,items:[{id:'connect-home',path:'/connect',label,permission:{code:'organization.manage',scope:'TENANT'}}]})
