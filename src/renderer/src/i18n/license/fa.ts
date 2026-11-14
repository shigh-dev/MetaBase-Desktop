// src/renderer/src/i18n/license/fa.ts

import type { TranslationDictionary } from '../index'

const fa: TranslationDictionary = {
  header: {
    subtitle: 'فعال‌سازی لایسنس'
  },

  controls: {
    language: 'زبان',
    theme: 'ظاهر برنامه',
    system: 'سیستم',
    light: 'روشن',
    dark: 'تاریک'
  },

  hero: {
    title: 'فعال‌سازی MetaBase',
    description: 'برای ورود، لایسنس معتبر آفلاین ضروری است.'
  },

  form: {
    title: 'کلید لایسنس',
    subtitle: 'لایسنس امضاشده خود را وارد کنید.'
  },

  request: {
    title: 'درخواست فعال‌سازی دستگاه',
    description: 'این شناسه‌های عمومی را به صادرکننده لایسنس ارائه کنید.'
  },

  actions: {
    activate: 'فعال‌سازی لایسنس',
    retry: 'بررسی دوباره'
  },

  status: {
    REQUIRED: 'لایسنس هنوز فعال نشده است.',
    ACTIVE: 'لایسنس معتبر و فعال است.',
    EXPIRED: 'اعتبار لایسنس پایان یافته است.',
    INVALID: 'لایسنس معتبر نیست.',
    REVOKED: 'این لایسنس لغو شده است.',
    DEVICE_MISMATCH: 'لایسنس با این دستگاه مطابقت ندارد.',
    TENANT_MISMATCH: 'لایسنس متعلق به شرکت دیگری است.',
    CLOCK_UNTRUSTED: 'زمان سیستم قابل اعتماد نیست.',
    BLOCKED: 'تأیید امنیتی لایسنس انجام نشد.'
  },

  errors: {
    blocked: 'فعال‌سازی محدود شده است.',
    INVALID_PAYLOAD: 'ساختار یا اعتبار لایسنس صحیح نیست.',
    ACCESS_DENIED: 'لایسنس یا دستگاه اجازه فعال‌سازی ندارد.',
    UNAVAILABLE: 'فعال‌سازی انجام نشد. دوباره تلاش کنید.',
    SETTINGS: 'تغییر تنظیمات انجام نشد.'
  }
}

export default fa