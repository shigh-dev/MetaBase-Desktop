// src/renderer/src/i18n/license/ps.ts

import type { TranslationDictionary } from '../index'

const ps: TranslationDictionary = {
  header: {
    subtitle: 'د جواز فعالول'
  },

  controls: {
    language: 'ژبه',
    theme: 'د پروګرام بڼه',
    system: 'سیسټم',
    light: 'روښانه',
    dark: 'تیاره'
  },

  hero: {
    title: 'MetaBase فعال کړئ',
    description: 'د ننوتلو لپاره معتبر آفلاین جواز اړین دی.'
  },

  form: {
    title: 'د جواز کیلي',
    subtitle: 'خپل لاسلیک شوی جواز داخل کړئ.'
  },

  request: {
    title: 'د وسیلې د فعالولو غوښتنه',
    description: 'دا عامه پېژندنې د جواز صادرونکي ته ورکړئ.'
  },

  actions: {
    activate: 'جواز فعال کړئ',
    retry: 'بیا کتنه'
  },

  status: {
    REQUIRED: 'جواز لا نه دی فعال شوی.',
    ACTIVE: 'جواز معتبر او فعال دی.',
    EXPIRED: 'د جواز اعتبار پای ته رسېدلی دی.',
    INVALID: 'جواز معتبر نه دی.',
    REVOKED: 'دا جواز لغوه شوی دی.',
    DEVICE_MISMATCH: 'جواز له دې وسیلې سره سمون نه لري.',
    TENANT_MISMATCH: 'دا جواز د بل شرکت دی.',
    CLOCK_UNTRUSTED: 'د سیسټم وخت د باور وړ نه دی.',
    BLOCKED: 'د جواز امنیتي تایید بریالی نه شو.'
  },

  errors: {
    blocked: 'د جواز فعالول محدود شوي دي.',
    INVALID_PAYLOAD: 'د جواز جوړښت یا اعتبار سم نه دی.',
    ACCESS_DENIED: 'دا جواز یا وسیله د فعالولو اجازه نه لري.',
    UNAVAILABLE: 'فعالول ترسره نه شول. بیا هڅه وکړئ.',
    SETTINGS: 'د تنظیماتو بدلون ترسره نه شو.'
  }
}

export default ps