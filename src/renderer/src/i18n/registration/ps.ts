// src/renderer/src/i18n/registration/ps.ts

import type { TranslationDictionary } from '../index'

const ps: TranslationDictionary = {
  header: {
    setup: 'لومړنی تنظیم'
  },

  controls: {
    language: 'ژبه',
    theme: 'د پروګرام بڼه',
    system: 'سیسټم',
    light: 'روښانه',
    dark: 'تیاره'
  },

  hero: {
    badge: 'خوندي تنظیم',
    title: 'خپل کاري چاپېریال جوړ کړئ',
    description: 'شرکت، اصلي مدیر او لومړنۍ وسیله ثبت کړئ.'
  },

  steps: {
    company: 'شرکت',
    administrator: 'اصلي مدیر',
    device: 'وسیله'
  },

  fields: {
    companyName: 'د شرکت نوم',
    companyCode: 'د شرکت کوډ',
    legalName: 'قانوني نوم (اختیاري)',
    branchName: 'د لومړۍ څانګې نوم',
    branchCode: 'د څانګې کوډ',
    username: 'کارن نوم',
    password: 'پټنوم',
    confirmPassword: 'پټنوم بیا ولیکئ',
    deviceName: 'د وسیلې نوم'
  },

  hints: {
    password: 'لږ تر لږه ۱۲ توري؛ ساده پټنوم مه کاروئ.',
    license: 'د شرکت له ثبت وروسته، د ننوتلو لپاره د جواز فعالول اړین دي.'
  },

  actions: {
    back: 'شاته',
    next: 'دوام',
    create: 'شرکت جوړ کړئ',
    retry: 'بیا کتنه',
    togglePassword: 'پټنوم ښکاره یا پټ کړئ'
  },

  errors: {
    blocked: 'لومړنی تنظیم شتون نه لري.',
    INVALID_PAYLOAD: 'داخل شوي معلومات سم نه دي.',
    CONFLICT: 'لومړنی ثبت مخکې بشپړ شوی دی.',
    RATE_LIMITED: 'د غوښتنو شمېر ډېر شوی دی.',
    ACCESS_DENIED: 'د دې عملیاتو اجازه نشته.',
    UNAVAILABLE: 'عملیات ترسره نه شول. بیا هڅه وکړئ.',
    SETTINGS: 'د تنظیماتو بدلون ترسره نه شو.'
  }
}

export default ps