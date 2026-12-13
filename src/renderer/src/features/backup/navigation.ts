// src/renderer/src/features/backup/navigation.ts
import { Database } from 'lucide-react'
import { defineNavigationFeature } from '../../app/navigation/types'
const label={fa:'پشتیبان‌گیری',ps:'بیک‌اپ',en:'Backup & Recovery'}
export default defineNavigationFeature({id:'backup',order:100,label,icon:Database,items:[{id:'backup-home',path:'/backup',label,permission:{code:'organization.manage',scope:'TENANT'}}]})
