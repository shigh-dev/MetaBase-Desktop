// src/renderer/src/features/backup/routes.tsx
import { defineRendererFeature } from '../../app/router'
export default defineRendererFeature({id:'backup',routes:[{path:'/backup',access:'session',load:()=>import('./BackupPage')},{path:'/backup-restore',access:'session',load:()=>import('./RecoveryPage')},{path:'/backup-inspect',access:'public',load:()=>import('./RecoveryPage')}]})
