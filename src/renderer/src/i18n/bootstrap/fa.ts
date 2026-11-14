// src/renderer/src/i18n/bootstrap/fa.ts

import type { TranslationDictionary } from '../index'

const fa: TranslationDictionary = {
  brand: {
    edition: 'دسکتاپ'
  },

  accessibility: {
    skip: 'رفتن به محتوای اصلی'
  },

  controls: {
    language: 'زبان',
    theme: 'ظاهر برنامه',
    fa: 'دری',
    ps: 'پښتو',
    en: 'English',
    system: 'سیستم',
    light: 'روشن',
    dark: 'تاریک',
    retry: 'بررسی دوباره',
    checking: 'در حال بررسی...',
    languageError: 'تغییر زبان ناموفق بود.',
    themeError: 'تغییر ظاهر برنامه ناموفق بود.'
  },

  hero: {
    eyebrow: 'محیط کاری امن',
    title: 'مدیریت کسب‌وکار، با اطمینان بیشتر.',
    description:
      'یک فضای کاری یکپارچه برای مدیریت حرفه‌ای شرکت، شعب و عملیات روزانه.',
    offline: 'آماده برای کار آفلاین',
    security: 'کنترل دسترسی',
    languages: 'سه‌زبانه'
  },

  states: {
    LOADING: {
      label: 'در حال بررسی',
      title: 'آماده‌سازی محیط کاری',
      description: 'وضعیت برنامه و اطلاعات محلی بررسی می‌شود.',
      hint: 'لطفاً تا تکمیل بررسی ادامه ندهید.'
    },

    SETUP_REQUIRED: {
      label: 'راه‌اندازی اولیه',
      title: 'محیط کاری خود را بسازید',
      description: 'برای شروع، ثبت شرکت و حساب مدیر اصلی ضروری است.',
      hint: 'راه‌اندازی شرکت در مرحله بعد فعال می‌شود.'
    },

    DEVICE_ENROLLMENT_REQUIRED: {
      label: 'تأیید دستگاه',
      title: 'این دستگاه نیاز به تأیید دارد',
      description: 'پیش از دسترسی، دستگاه باید به‌صورت امن ثبت و تأیید شود.',
      hint: 'تنها دستگاه‌های مورد اعتماد اجازه ادامه دارند.'
    },

    LOGIN_REQUIRED: {
      label: 'احراز هویت',
      title: 'ورود به حساب ضروری است',
      description: 'برای دسترسی به محیط کاری، هویت کاربر باید تأیید شود.',
      hint: 'ورود امن در مرحله احراز هویت فعال می‌شود.'
    },

    APP_READY: {
      label: 'آماده',
      title: 'محیط کاری آماده است',
      description: 'بررسی‌های اولیه با موفقیت انجام شدند.',
      hint: 'محیط اصلی پس از تکمیل مدیریت نشست فعال می‌شود.'
    },

    BLOCKED: {
      label: 'دسترسی محدود',
      title: 'برنامه نیاز به بررسی دارد',
      description: 'برای حفاظت از اطلاعات، ادامه کار فعلاً مجاز نیست.',
      hint: 'تا رفع مشکل، دسترسی به اطلاعات تجاری بسته می‌ماند.'
    },

    REQUEST_FAILED: {
      label: 'خطای ارتباط',
      title: 'بررسی وضعیت انجام نشد',
      description: 'ارتباط با بخش پردازش داخلی برنامه برقرار نشد.',
      hint: 'بررسی دوباره را انجام دهید.'
    }
  },

  reasons: {
    NEW_INSTALLATION: 'هنوز شرکت و مدیر اصلی ثبت نشده‌اند.',
    SETUP_INCOMPLETE: 'راه‌اندازی اولیه باید تکمیل شود.',
    DEVICE_UNREGISTERED: 'این دستگاه هنوز ثبت نشده است.',
    DEVICE_PENDING_APPROVAL: 'تأیید امنیتی دستگاه تکمیل نشده است.',
    NO_SESSION: 'نشست معتبر کاربری وجود ندارد.',
    SESSION_EXPIRED: 'اعتبار نشست کاربر پایان یافته است.',
    SESSION_REVOKED: 'نشست کاربر لغو شده است.',
    SESSION_LOCKED: 'تأیید دوباره هویت ضروری است.',
    DATABASE_UNAVAILABLE: 'پایگاه داده محلی در دسترس نیست.',
    DATABASE_MIGRATION_REQUIRED: 'ساختار پایگاه داده نیاز به به‌روزرسانی دارد.',
    DATABASE_INTEGRITY_FAILED: 'بررسی سلامت پایگاه داده ناموفق بود.',
    DEVICE_REVOKED: 'دسترسی این دستگاه لغو یا متوقف شده است.',
    DEVICE_COMPROMISED: 'امنیت این دستگاه قابل تأیید نیست.',
    TENANT_INACTIVE: 'شرکت فعال و مجاز برای ادامه یافت نشد.',
    INVALID_LOCAL_STATE: 'وضعیت اطلاعات محلی معتبر نیست.'
  },

  status: {
    lastCheck: 'آخرین بررسی',
    notAvailable: 'نامشخص'
  },

  footer: {
    local: 'محیط محلی',
    copyright: 'MetaBase Desktop'
  }
}

export default fa