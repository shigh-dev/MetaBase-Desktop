// src/renderer/src/i18n/bootstrap/ps.ts

import type { TranslationDictionary } from '../index'

const ps: TranslationDictionary = {
  brand: {
    edition: 'ډېسکټاپ'
  },

  accessibility: {
    skip: 'اصلي منځپانګې ته تلل'
  },

  controls: {
    language: 'ژبه',
    theme: 'د پروګرام بڼه',
    fa: 'دری',
    ps: 'پښتو',
    en: 'English',
    system: 'سیسټم',
    light: 'روښانه',
    dark: 'تیاره',
    retry: 'بیا کتنه',
    checking: 'کتنه روانه ده...',
    languageError: 'د ژبې بدلون بریالی نه شو.',
    themeError: 'د پروګرام د بڼې بدلون بریالی نه شو.'
  },

  hero: {
    eyebrow: 'خوندي کاري چاپېریال',
    title: 'د سوداګرۍ مدیریت، په لا ډېر ډاډ.',
    description:
      'د شرکت، څانګو او ورځنیو چارو د مسلکي مدیریت لپاره یو ګډ کاري چاپېریال.',
    offline: 'بې‌انټرنېټه کار',
    security: 'د لاسرسي کنټرول',
    languages: 'درې ژبې'
  },

  states: {
    LOADING: {
      label: 'کتنه روانه ده',
      title: 'د کاري چاپېریال چمتو کول',
      description: 'د پروګرام او سیمه‌ییزو معلوماتو حالت کتل کېږي.',
      hint: 'د کتنې تر بشپړېدو پورې انتظار وکړئ.'
    },

    SETUP_REQUIRED: {
      label: 'لومړنی تنظیم',
      title: 'خپل کاري چاپېریال جوړ کړئ',
      description: 'د پیل لپاره د شرکت او اصلي مدیر ثبت اړین دی.',
      hint: 'د شرکت جوړولو بهیر به په راتلونکي پړاو کې فعال شي.'
    },

    DEVICE_ENROLLMENT_REQUIRED: {
      label: 'د وسیلې تایید',
      title: 'دا وسیله تایید ته اړتیا لري',
      description: 'له لاسرسي مخکې باید وسیله په خوندي ډول ثبت او تایید شي.',
      hint: 'یوازې باوري وسایلو ته د دوام اجازه ورکول کېږي.'
    },

    LOGIN_REQUIRED: {
      label: 'د هویت تایید',
      title: 'حساب ته ننوتل اړین دي',
      description: 'کاري چاپېریال ته د لاسرسي لپاره د کاروونکي هویت باید تایید شي.',
      hint: 'خوندي ننوتل به د هویت تایید په پړاو کې فعال شي.'
    },

    APP_READY: {
      label: 'چمتو',
      title: 'کاري چاپېریال چمتو دی',
      description: 'لومړنۍ کتنې په بریالیتوب بشپړې شوې.',
      hint: 'اصلي چاپېریال به د ناستې د مدیریت تر بشپړېدو وروسته فعال شي.'
    },

    BLOCKED: {
      label: 'محدود لاسرسی',
      title: 'پروګرام کتنې ته اړتیا لري',
      description: 'د معلوماتو د خونديتوب لپاره اوس دوام ته اجازه نشته.',
      hint: 'د ستونزې تر حل پورې سوداګریزو معلوماتو ته لاسرسی بند دی.'
    },

    REQUEST_FAILED: {
      label: 'د اړیکې ستونزه',
      title: 'د حالت کتنه ترسره نه شوه',
      description: 'د پروګرام له داخلي برخې سره اړیکه ټینګه نه شوه.',
      hint: 'بیا کتنه ترسره کړئ.'
    }
  },

  reasons: {
    NEW_INSTALLATION: 'شرکت او اصلي مدیر لا نه دي ثبت شوي.',
    SETUP_INCOMPLETE: 'لومړنی تنظیم باید بشپړ شي.',
    DEVICE_UNREGISTERED: 'دا وسیله لا نه ده ثبت شوې.',
    DEVICE_PENDING_APPROVAL: 'د وسیلې امنیتي تایید لا نه دی بشپړ شوی.',
    NO_SESSION: 'د کاروونکي معتبره ناسته نشته.',
    SESSION_EXPIRED: 'د کاروونکي د ناستې اعتبار پای ته رسېدلی.',
    SESSION_REVOKED: 'د کاروونکي ناسته لغوه شوې ده.',
    SESSION_LOCKED: 'د هویت بیا تایید اړین دی.',
    DATABASE_UNAVAILABLE: 'سیمه‌ییز ډیټابېس د لاسرسي وړ نه دی.',
    DATABASE_MIGRATION_REQUIRED: 'د ډیټابېس جوړښت نوي کولو ته اړتیا لري.',
    DATABASE_INTEGRITY_FAILED: 'د ډیټابېس د روغتیا کتنه بریالۍ نه شوه.',
    DEVICE_REVOKED: 'د دې وسیلې لاسرسی لغوه یا ځنډول شوی دی.',
    DEVICE_COMPROMISED: 'د دې وسیلې امنیت نه شي تاییدېدای.',
    TENANT_INACTIVE: 'د دوام لپاره فعال او مجاز شرکت ونه موندل شو.',
    INVALID_LOCAL_STATE: 'د سیمه‌ییزو معلوماتو حالت معتبر نه دی.'
  },

  status: {
    lastCheck: 'وروستۍ کتنه',
    notAvailable: 'نامعلوم'
  },

  footer: {
    local: 'سیمه‌ییز چاپېریال',
    copyright: 'MetaBase Desktop'
  }
}

export default ps