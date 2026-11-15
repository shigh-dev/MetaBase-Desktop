// src/renderer/src/i18n/auth/fa.ts

import type { TranslationDictionary } from '../index'

const fa: TranslationDictionary = {
  controls: {
    language: 'زبان',
    theme: 'ظاهر برنامه',
    system: 'سیستم',
    light: 'روشن',
    dark: 'تاریک'
  },

  hero: {
    title: 'تمام کسب‌وکار شما، در یک محیط',
    description:
      'دسترسی امن به شرکت، شعبه‌ها و فعالیت‌های روزانه.',
    security: 'دسترسی محلی محافظت‌شده'
  },

  login: {
    title: 'ورود به حساب',
    description: 'نام کاربری و رمز عبور خود را وارد کنید.'
  },

  fields: {
    username: 'نام کاربری',
    password: 'رمز عبور',
    currentPassword: 'رمز عبور فعلی',
    newPassword: 'رمز عبور جدید',
    confirmPassword: 'تکرار رمز عبور جدید'
  },

  password: {
    title: 'تغییر رمز عبور',
    description:
      'برای ادامه، رمز عبور حساب خود را تغییر دهید.'
  },

  lock: {
    title: 'برنامه قفل است'
  },

  actions: {
    login: 'ورود',
    logout: 'خروج از حساب',
    unlock: 'بازکردن قفل',
    retry: 'بررسی دوباره',
    changePassword: 'تغییر رمز عبور',
    togglePassword: 'نمایش یا پنهان‌کردن رمز عبور'
  },

  errors: {
    blocked: 'دسترسی محدود شده است.',
    security: 'وضعیت امنیتی برنامه قابل تأیید نیست.',
    INVALID_CREDENTIALS:
      'نام کاربری یا رمز عبور صحیح نیست.',
    RATE_LIMITED:
      'تلاش‌های زیادی انجام شده است. بعداً دوباره تلاش کنید.',
    ACCESS_DENIED:
      'دسترسی به این عملیات مجاز نیست.',
    PASSWORD_POLICY:
      'رمز عبور جدید معتبر نیست یا با تکرار آن مطابقت ندارد.',
    UNAVAILABLE:
      'عملیات انجام نشد. دوباره تلاش کنید.',
    SETTINGS:
      'تغییر تنظیمات انجام نشد.'
  },

  footer: {
    local: 'دسترسی امن به برنامه'
  },

  workspace: {
    navigation: 'منوی اصلی',
    overview: 'نمای کلی',
    workspace: 'محیط کاری',
    welcome: 'خوش آمدید',
    description: 'محیط کاری امن کسب‌وکار شما.',
    verified: 'دسترسی تأییدشده',

    license: 'لایسنس',
    active: 'فعال',
    licenseExpires: 'اعتبار تا',

    session: 'نشست کاربری',
    authenticated: 'واردشده',
    sessionExpires: 'پایان نشست',

    device: 'دستگاه',
    linked: 'دستگاه تأییدشده',
    deviceDescription:
      'دسترسی به این نصب ثبت‌شده متصل است.',

    accountSecurity: 'امنیت حساب',
    accountDescription:
      'هنگام ترک دستگاه، محیط کاری را قفل کنید.',

    lock: 'قفل برنامه',
    logout: 'خروج از حساب',

    blocked: 'دسترسی محدود شده است.',
    blockedDescription:
      'اعتبار لایسنس یا نشست کاربری تأیید نشد.',
    retry: 'بررسی دوباره',

    language: 'زبان',
    appearance: 'ظاهر',
    system: 'سیستم',
    light: 'روشن',
    dark: 'تاریک',

    settingsError: 'تغییر تنظیمات انجام نشد.',
    actionError: 'عملیات انجام نشد.'
  }
}

export default fa