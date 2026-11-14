// src/renderer/src/i18n/registration/fa.ts

import type { TranslationDictionary } from '../index'

const fa: TranslationDictionary = {
  header: {
    setup: 'راه‌اندازی اولیه'
  },

  controls: {
    language: 'زبان',
    theme: 'ظاهر برنامه',
    system: 'سیستم',
    light: 'روشن',
    dark: 'تاریک'
  },

  hero: {
    badge: 'راه‌اندازی امن',
    title: 'محیط کاری خود را بسازید',
    description: 'شرکت، مدیر اصلی و دستگاه اول را ثبت کنید.'
  },

  steps: {
    company: 'شرکت',
    administrator: 'مدیر اصلی',
    device: 'دستگاه'
  },

  fields: {
    companyName: 'نام شرکت',
    companyCode: 'کد شرکت',
    legalName: 'نام قانونی (اختیاری)',
    branchName: 'نام شعبه اول',
    branchCode: 'کد شعبه',
    username: 'نام کاربری',
    password: 'رمز عبور',
    confirmPassword: 'تکرار رمز عبور',
    deviceName: 'نام دستگاه'
  },

  hints: {
    password: 'حداقل ۱۲ نویسه؛ از رمزهای ساده استفاده نکنید.',
    license: 'بعد از ثبت شرکت، فعال‌سازی لایسنس برای ورود ضروری است.'
  },

  actions: {
    back: 'قبلی',
    next: 'ادامه',
    create: 'ایجاد شرکت',
    retry: 'بررسی دوباره',
    togglePassword: 'نمایش یا پنهان‌کردن رمز عبور'
  },

  errors: {
    blocked: 'راه‌اندازی در دسترس نیست.',
    INVALID_PAYLOAD: 'اطلاعات واردشده معتبر نیست.',
    CONFLICT: 'ثبت‌نام اولیه قبلاً انجام شده است.',
    RATE_LIMITED: 'تعداد درخواست‌ها بیش‌ازحد است.',
    ACCESS_DENIED: 'اجازه انجام این عملیات وجود ندارد.',
    UNAVAILABLE: 'عملیات انجام نشد. دوباره تلاش کنید.',
    SETTINGS: 'تغییر تنظیمات انجام نشد.'
  }
}

export default fa