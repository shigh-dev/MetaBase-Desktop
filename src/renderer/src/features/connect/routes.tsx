// src/renderer/src/features/connect/routes.tsx
import { defineRendererFeature } from '../../app/router'
export default defineRendererFeature({id:'connect',routes:[{path:'/connect',access:'session',load:()=>import('./ConnectPage')}]})
