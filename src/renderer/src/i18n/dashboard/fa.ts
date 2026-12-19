// src/renderer/src/i18n/dashboard/fa.ts
import type { TranslationDictionary } from '../index'

const fa = {
  "header": {
    "title": "داشبورد",
    "lastUpdated": "آخرین به‌روزرسانی: {{time}}"
  },
  "live": {
    "active": "بروزرسانی خودکار",
    "updating": "در حال بروزرسانی",
    "unavailable": "بروزرسانی خودکار در دسترس نیست"
  },
  "filters": {
    "title": "فیلترها",
    "period": "بازه زمانی",
    "today": "امروز",
    "yesterday": "دیروز",
    "last7Days": "۷ روز اخیر",
    "thisMonth": "ماه جاری",
    "thisYear": "سال جاری",
    "custom": "دلخواه",
    "from": "از تاریخ",
    "to": "تا تاریخ",
    "branch": "شعبه",
    "allBranches": "تمام شعب مجاز",
    "activeBranch": "شعبه فعال",
    "apply": "اعمال",
    "reset": "بازگشت به امروز",
    "invalidRange": "بازه معتبر حداکثر ۳۶۶ روز را انتخاب کنید.",
    "noBranches": "شعبه مجاز در دسترس نیست",
    "cancel": "انصراف",
    "editRange": "ویرایش بازه زمانی"
  },
  "branches": {
    "title": "تحلیل شعب",
    "show": "بازکردن تحلیل شعب",
    "hide": "بستن تحلیل شعب",
    "description": "مقایسه فقط‌خواندنی شعب مجاز در شخصیت حقوقی فعال؛ همه مبالغ بر اساس منطقه زمانی گزارش‌دهی شعبه فعال محاسبه می‌شوند. محدوده عملیات تغییر نمی‌کند.",
    "total": "مجموع شعب مجاز",
    "totalNote": "اگر اطلاعات یا مجوز یک شاخص در یکی از شعب کامل نباشد، مجموع آن شاخص نمایش داده نمی‌شود."
  },
  "comparison": {
    "previousPeriod": "دوره مقایسه: {{range}}",
    "partialPeriod": "اطلاعات فعلی تا {{current}}؛ اطلاعات دوره قبلی تا {{previous}}.",
    "change": "تغییر",
    "noBaseline": "مبنای مقایسه ندارد",
    "unavailable": "مقایسه در دسترس نیست",
    "newCustomers": "مشتریان جدید نسبت به دوره قبل",
    "vsPrevious": "نسبت به دوره قبل"
  },
  "kpi": {
    "title": "نمای کلی",
    "netSales": "فروش خالص",
    "netSalesDescription": "مبلغ فروش‌های ثبت‌شده پس از کسر برگشتی‌ها، بدون مالیات.",
    "grossProfit": "سود ناخالص",
    "grossProfitDescription": "فروش خالص منهای بهای تمام‌شده کالاهای فروخته‌شده.",
    "purchases": "خرید",
    "purchasesDescription": "مبلغ خریدهای ثبت‌شده پس از کسر برگشتی‌ها، بدون مالیات.",
    "cashBalance": "مانده دفتری نقد",
    "cashBalanceDescription": "مانده ثبت‌شده حساب‌های دفتری نقدی در شعبه فعال؛ نه موجودی نقدی شمارش و تطبیق‌شده.",
    "totalCustomers": "مشتریان",
    "totalCustomersDescription": "مشتریان یکتای قابل مشاهده در سطح سازمان، نه فقط شعبه فعال.",
    "activeCustomers": "فعال",
    "newCustomers": "جدید",
    "inventoryValue": "بهای موجودی",
    "inventoryValueDescription": "بهای تأییدشده موجودی شعبه فعال بر اساس میانگین موزون؛ نه مانده تطبیق‌شده دفتر کل.",
    "receivables": "مطالبات",
    "receivablesDescription": "مانده تأییدشده فاکتورهای فروش ثبت‌شده در شعبه فعال؛ نه دفتر کل کامل اشخاص.",
    "payables": "بدهی‌ها",
    "payablesDescription": "مانده تأییدشده فاکتورهای خرید ثبت‌شده در شعبه فعال؛ نه دفتر کل کامل اشخاص.",
    "salesTransactions": "تعداد فروش",
    "salesTransactionsDescription": "تعداد فروش‌های نهایی‌شده در بازه انتخابی.",
    "currentValue": "ارزش فعلی",
    "periodTotal": "مجموع بازه انتخابی",
    "details": "جزئیات شاخص‌ها"
  },
  "analytics": {
    "title": "تحلیل‌ها",
    "performance": "عملکرد",
    "topProducts": "محصولات پرفروش",
    "paymentMethods": "دریافت‌ها بر اساس روش",
    "customerGrowth": "مشتریان جدید",
    "sales": "فروش",
    "purchases": "خرید",
    "profit": "سود ناخالص",
    "date": "تاریخ",
    "noData": "داده‌ای در این بازه نیست",
    "viewTable": "نمایش جدول داده‌ها",
    "topProductsDescription": "۵ محصول برتر بر اساس مبلغ مثبت فروش خالص، به تفکیک ارز.",
    "paymentMethodsDescription": "۸ روش برتر بر اساس مبلغ دریافت‌های ثبت‌شده، به تفکیک ارز؛ مانده نقدی تطبیق‌شده نیست.",
    "customerGrowthDescription": "مشتریانی که نقش فعلی مشتری آنان در هر بازه ایجاد شده است، در سطح سازمان مجاز.",
    "hideTable": "بستن جدول داده‌ها",
    "currency": "ارز نمودار"
  },
  "alertSettings": {
    "title": "تنظیم هشدار موجودی",
    "description": "این تنظیمات برای شعبه فعال است. آستانه موجودی کم بر اساس واحد اصلی هر نوع کالا در مجموع موجودی‌های ثبت‌شده محاسبه می‌شود. هر روز انقضا ۲۴ ساعت است. برای تنظیم‌نشدن هشدار، فیلد مربوط را خالی بگذارید.",
    "lowStockUnits": "موجودی کم (واحد اصلی)",
    "expiryWarningDays": "هشدار انقضا (روز)",
    "save": "ذخیره",
    "saving": "در حال ذخیره…",
    "saved": "تنظیمات ذخیره شد.",
    "error": "ذخیره تنظیمات ممکن نشد. مقادیر و مجوز دسترسی را بررسی کنید.",
    "conflict": "تنظیمات در جای دیگری تغییر کرده است. پیش از ویرایش، داشبورد را به‌روز کنید."
  },
  "alerts": {
    "title": "هشدارها",
    "outOfStock": "بدون موجودی قابل فروش",
    "lowStock": "کالاهای دارای موجودی کم",
    "expired": "موجودی تاریخ‌گذشته",
    "expiringSoon": "کالاهای نزدیک به انقضا",
    "overdueReceivables": "فاکتور فروش سررسیدگذشته",
    "overduePayables": "فاکتور خرید سررسیدگذشته",
    "incompleteDocuments": "فاکتورهای پیش‌نویس",
    "pendingApproval": "فاکتورهای در انتظار تأیید",
    "licenseExpiry": "انقضای لایسنس",
    "count": "{{count}} نوع هشدار",
    "currentDescription": "وضعیت فعلی شعبه، مستقل از بازه زمانی انتخابی.",
    "configurationRequired": "نیازمند تنظیمات",
    "noVerifiedAlerts": "بررسی‌های تأییدشده بدون مشکل",
    "restricted": "برخی بررسی‌ها محدودند"
  },
  "quickActions": {
    "title": "عملیات سریع",
    "newSale": "فروش",
    "newPurchase": "خرید",
    "newProduct": "محصول جدید",
    "newCustomer": "مشتریان",
    "receivePayment": "دریافت‌ها",
    "makePayment": "پرداخت‌ها",
    "inventory": "موجودی",
    "payments": "دریافت و پرداخت"
  },
  "activity": {
    "title": "فعالیت‌ها",
    "sale": "فروش",
    "salesReturn": "برگشت فروش",
    "purchase": "خرید",
    "purchaseReturn": "برگشت خرید",
    "receipt": "دریافت وجه",
    "payment": "پرداخت وجه",
    "customerCreated": "ثبت نقش مشتری",
    "inventoryMovement": "گردش موجودی",
    "noActivity": "فعالیت اخیر وجود ندارد",
    "scopeDescription": "آخرین ۱۰ رکورد مجاز در بازه انتخابی؛ مشتریان در سطح سازمان و سایر فعالیت‌ها در سطح شعبه.",
    "restricted": "برخی فعالیت‌ها محدودند"
  },
  "states": {
    "loading": "در حال بارگذاری داشبورد",
    "errorTitle": "دریافت داده ناموفق بود",
    "errorDescription": "برای دریافت آخرین اطلاعات دوباره تلاش کنید.",
    "retry": "تلاش دوباره",
    "deniedTitle": "دسترسی محدود",
    "deniedDescription": "مجوز مشاهده این اطلاعات را ندارید.",
    "unavailable": "در دسترس نیست",
    "unverified": "تأیید نشده",
    "stale": "نمایش اطلاعات قبلاً دریافت‌شده",
    "partial": "داده‌های ناقص",
    "multipleCurrencies": "مبالغ به تفکیک ارز نمایش داده می‌شوند."
  },
  "a11y": {
    "kpiGrid": "کارت‌های شاخص کسب‌وکار",
    "chart": "نمودار {{title}}",
    "openDetails": "مشاهده جزئیات: {{name}}",
    "refresh": "تازه‌سازی اطلاعات داشبورد",
    "metricInfo": "اطلاعات درباره {{name}}"
  }
} satisfies TranslationDictionary

export default fa
