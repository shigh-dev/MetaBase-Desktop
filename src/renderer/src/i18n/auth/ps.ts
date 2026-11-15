// src/renderer/src/i18n/auth/ps.ts

import type { TranslationDictionary } from '../index'

const ps: TranslationDictionary = {
  controls: {
    language: 'ژبه',
    theme: 'د پروګرام بڼه',
    system: 'سیسټم',
    light: 'روښانه',
    dark: 'تیاره'
  },

  hero: {
    title: 'ستاسو ټول کاروبار، په یوه کاري چاپېریال کې',
    description:
      'خپل شرکت، څانګو او ورځنیو چارو ته خوندي لاسرسی.',
    security: 'خوندي سیمه‌ییز لاسرسی'
  },

  login: {
    title: 'حساب ته ننوتل',
    description: 'خپل کارن نوم او پټنوم داخل کړئ.'
  },

  fields: {
    username: 'کارن نوم',
    password: 'پټنوم',
    currentPassword: 'اوسنی پټنوم',
    newPassword: 'نوی پټنوم',
    confirmPassword: 'نوی پټنوم بیا ولیکئ'
  },

  password: {
    title: 'د پټنوم بدلول',
    description:
      'د دوام لپاره د خپل حساب پټنوم بدل کړئ.'
  },

  lock: {
    title: 'پروګرام قفل دی'
  },

  actions: {
    login: 'ننوتل',
    logout: 'له حسابه وتل',
    unlock: 'قفل پرانیستل',
    retry: 'بیا کتنه',
    changePassword: 'پټنوم بدل کړئ',
    togglePassword: 'پټنوم ښکاره یا پټ کړئ'
  },

  errors: {
    blocked: 'لاسرسی محدود شوی دی.',
    security:
      'د پروګرام امنیتي حالت نه شي تاییدېدای.',
    INVALID_CREDENTIALS:
      'کارن نوم یا پټنوم سم نه دی.',
    RATE_LIMITED:
      'ډېرې هڅې شوې دي. وروسته بیا هڅه وکړئ.',
    ACCESS_DENIED:
      'دې عملیاتو ته د لاسرسي اجازه نشته.',
    PASSWORD_POLICY:
      'نوی پټنوم معتبر نه دی یا له تکرار سره سمون نه لري.',
    UNAVAILABLE:
      'عملیات ترسره نه شول. بیا هڅه وکړئ.',
    SETTINGS:
      'د تنظیماتو بدلون ترسره نه شو.'
  },

  footer: {
    local: 'پروګرام ته خوندي لاسرسی'
  },

  workspace: {
    navigation: 'اصلي مېنو',
    overview: 'ټولیز لید',
    workspace: 'کاري چاپېریال',
    welcome: 'ښه راغلاست',
    description: 'ستاسو د کاروبار خوندي کاري چاپېریال.',
    verified: 'لاسرسی تایید شوی دی',

    license: 'جواز',
    active: 'فعال',
    licenseExpires: 'اعتبار تر',

    session: 'د کارونکي ناسته',
    authenticated: 'ننوتلی',
    sessionExpires: 'د ناستې پای',

    device: 'وسیله',
    linked: 'تایید شوې وسیله',
    deviceDescription:
      'لاسرسی له دې ثبت شوي نصب سره تړلی دی.',

    accountSecurity: 'د حساب امنیت',
    accountDescription:
      'د وسیلې د پرېښودو پر مهال کاري چاپېریال قفل کړئ.',

    lock: 'پروګرام قفل کړئ',
    logout: 'له حسابه وتل',

    blocked: 'لاسرسی محدود شوی دی.',
    blockedDescription:
      'د جواز یا کارونکي د ناستې اعتبار تایید نه شو.',
    retry: 'بیا کتنه',

    language: 'ژبه',
    appearance: 'بڼه',
    system: 'سیسټم',
    light: 'روښانه',
    dark: 'تیاره',

    settingsError: 'د تنظیماتو بدلون ترسره نه شو.',
    actionError: 'عملیات ترسره نه شول.'
  }
}

export default ps