// src/renderer/src/features/warehouses/navigation.ts
import { Warehouse } from 'lucide-react'

import { defineNavigationFeature, navigationLanguage } from '../../app/navigation/types'

export const WAREHOUSE_UI_PERMISSIONS = {
  RPC_ACCESS: 'warehouses.rpc.access',
  VIEW: 'warehouses.view',
  MANAGE: 'warehouses.manage',
  STATUS_MANAGE: 'warehouses.status.manage',
  CREATE_ACTIVE: 'warehouses.status.manage',
  DELETE: 'warehouses.status.manage',
  LOCATIONS_VIEW: 'warehouses.locations.view',
  LOCATIONS_MANAGE: 'warehouses.locations.manage',
  BINS_VIEW: 'warehouses.bins.view',
  BINS_MANAGE: 'warehouses.bins.manage',
  SENSITIVE_VIEW: 'warehouses.sensitive.view',
  SENSITIVE_MANAGE: 'warehouses.sensitive.manage'
} as const

export const WAREHOUSE_CREATE_PERMISSIONS = [WAREHOUSE_UI_PERMISSIONS.MANAGE, WAREHOUSE_UI_PERMISSIONS.CREATE_ACTIVE] as const
export const WAREHOUSE_DELETE_PERMISSIONS = [WAREHOUSE_UI_PERMISSIONS.MANAGE, WAREHOUSE_UI_PERMISSIONS.DELETE] as const

export function warehousePanelText(language: string) {
  return {
    fa: {
      subtitle: 'مدیریت گدام‌ها در یک پنل',

      branch: 'شعبه',

      activate: 'فعال‌سازی',

      pause: 'غیرفعال‌سازی',

      close: 'بستن گدام',

      remove: 'حذف',

      current: 'گدام‌های جاری',

      archived: 'آرشیوشده',

      statusHelp: 'عملیات مجاز را انتخاب و تأیید کنید.',

      pauseHelp: 'عملیات جدید گدام متوقف می‌شود. موجودی و سوابق حفظ می‌شوند.',

      closeHelp: 'بستن گدام دائمی است و وابستگی‌های عملیاتی بررسی می‌شوند.',

      removeHelp: 'گدام فقط در صورت نداشتن وابستگی آرشیو می‌شود. سوابق حذف نمی‌شوند.',

      blocked:
        'این عملیات ممکن نیست؛ رکورد تغییر کرده یا گدام دارای وابستگی است. ابتدا تازه‌سازی کنید.',

      confirm: 'این عملیات را تأیید می‌کنم.',

      diagnostics: 'بررسی فنی',

      legacy: 'این گدام قدیمی به محل یا قفسه وابسته است. تنظیمات موجود خودکار تغییر نمی‌کنند.',

      protected: 'محافظت‌شده',

      noAction: 'عملیات دیگری مجاز نیست.'
    },

    ps: {
      subtitle: 'د ګودامونو مدیریت په یوه پنل کې',

      branch: 'څانګه',

      activate: 'فعالول',

      pause: 'غیرفعالول',

      close: 'ګودام تړل',

      remove: 'حذفول',

      current: 'اوسني ګودامونه',

      archived: 'ارشیف شوي',

      statusHelp: 'مجاز عمل وټاکئ او تایید یې کړئ.',

      pauseHelp: 'نوي عملیات درېږي. زېرمه او سوابق خوندي پاتې کېږي.',

      closeHelp: 'تړل دایمي دي او عملیاتي تړاوونه کتل کېږي.',

      removeHelp: 'یوازې بې تړاوه ګودام ارشیف کېږي. سوابق نه حذف کېږي.',

      blocked: 'عمل ممکن نه دی؛ ریکارډ بدل شوی یا ګودام تړاوونه لري. لومړی تازه کړئ.',

      confirm: 'دا عمل تاییدوم.',

      diagnostics: 'تخنیکي کتنه',

      legacy: 'دا زوړ ګودام ځای یا المارۍ ته اړتیا لري. اوسني تنظیمات په خپله نه بدلېږي.',

      protected: 'خوندي شوی',

      noAction: 'بل عمل مجاز نه دی.'
    },

    en: {
      subtitle: 'Manage warehouses in one panel',

      branch: 'Branch',

      activate: 'Activate',

      pause: 'Deactivate',

      close: 'Close warehouse',

      remove: 'Delete',

      current: 'Current warehouses',

      archived: 'Archived',

      statusHelp: 'Select and confirm an allowed action.',

      pauseHelp: 'New warehouse operations stop. Stock and history are retained.',

      closeHelp: 'Closure is permanent and operational dependencies are checked.',

      removeHelp: 'Only unreferenced warehouses can be archived. History is not deleted.',

      blocked: 'Action blocked: the record changed or has dependencies. Refresh first.',

      confirm: 'I confirm this action.',

      diagnostics: 'Technical check',

      legacy:
        'This legacy warehouse requires locations or bins. Existing settings are not changed automatically.',

      protected: 'Protected',

      noAction: 'No other action is allowed.'
    }
  }[navigationLanguage(language)]
}

export default defineNavigationFeature({
  id: 'warehouses',

  order: 48,

  label: {
    fa: 'گدام‌ها',
    ps: 'ګودامونه',
    en: 'Warehouses'
  },

  icon: Warehouse,

  items: [
    {
      id: 'warehouses-setup',

      path: '/warehouses',

      label: {
        fa: 'مدیریت گدام‌ها',
        ps: 'د ګودامونو مدیریت',
        en: 'Manage warehouses'
      },

      permission: {
        code: WAREHOUSE_UI_PERMISSIONS.VIEW,
        scope: 'BRANCH'
      }
    }
  ]
})
