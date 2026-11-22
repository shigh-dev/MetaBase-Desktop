// src\renderer\src\i18n\purchase-returns\fa.ts
const translations = {
  "title": "برگشت خرید",
  "subtitle": "برگشت کالا به تأمین‌کننده با کنترل اسناد اصلی و موجودی",
  "selectBranch": "انتخاب شعبه",
  "navigation": "بخش برگشت خرید",
  "sections": {
    "returns": "برگشت‌های خرید",
    "detail": "جزئیات برگشت",
    "lifecycle": "مراحل برگشت",
    "readiness": "آمادگی موجودی و اعتبار تأمین‌کننده",
    "integrity": "کنترل یکپارچگی برگشت"
  },
  "actions": {
    "refresh": "تازه‌سازی",
    "create": "برگشت جدید",
    "view": "مشاهده",
    "edit": "ویرایش پیش‌نویس",
    "close": "بستن",
    "save": "ذخیرهٔ پیش‌نویس",
    "cancel": "انصراف",
    "addLine": "افزودن سطر",
    "removeLine": "حذف",
    "previous": "قبلی",
    "next": "بعدی",
    "post": "ثبت خروج از موجودی",
    "SUBMIT": "ارسال برای تأیید",
    "APPLY_APPROVAL": "اعمال تأیید معتبر",
    "CANCEL_DRAFT": "لغو پیش‌نویس"
  },
  "fields": {
    "status": "وضعیت",
    "returnCode": "کد برگشت",
    "invoiceId": "شناسهٔ فاکتور خرید ثبت‌شدهٔ اصلی",
    "invoiceLineId": "شناسهٔ سطر فاکتور اصلی",
    "reason": "دلیل برگشت",
    "description": "توضیحات",
    "lines": "سطرها",
    "line": "سطر",
    "returnQuantity": "مقدار برگشت (عدد صحیح مقیاس‌دار)",
    "lineReason": "دلیل سطر",
    "cancellationReason": "کد دلیل لغو",
    "stockReady": "آمادگی موجودی",
    "integrityResult": "نتیجهٔ یکپارچگی",
    "payableReady": "حساب پرداختنی آماده است",
    "payableUnavailable": "حساب پرداختنی آماده نیست"
  },
  "pagination": {"label": "صفحه‌های برگشت خرید"},
  "filters": {
    "all": "تمام وضعیت‌ها"
  },
  "forms": {
    "create": "ایجاد برگشت خرید",
    "edit": "ویرایش پیش‌نویس برگشت"
  },
  "messages": {
    "saving": "در حال ذخیره…",
    "loading": "در حال بارگذاری…",
    "empty": "برگشتی پیدا نشد",
    "notFound": "برگشت پیدا نشد",
    "scaledQuantity": "مقادیر را به‌شکل عدد صحیح مقیاس‌دارِ فاکتور اصلی وارد کنید؛ گردکردن یا تبدیل ارز خودکار نداریم.",
    "approvalRequired": "تأیید و ثبت خروج موجودی به مجوز معتبر و تأیید آنلاین راستی‌آزمایی‌شده نیاز دارد.",
    "confirmStockIssue": "تأیید می‌کنم که کالای برگشتی از موجودی خارج شود.",
    "creditDisabled": "ثبت اعتبار مالی تا تکمیل جریان حسابداری فعال نیست.",
    "auditLinkScope": "بررسی Audit پیوند رویدادها را می‌سنجد، نه صحت رمزنگاری کامل زنجیره را.",
    "sourceInvoiceGate": "برگشت به فاکتور خرید اصلی با وضعیت POSTED نیاز دارد؛ مسیر ثبت نهایی فاکتور فعلاً موجود نیست.",
    "permissionRequired": "برای دسترسی به این شعبه مجوز لازم ندارید.",
    "yes": "بلی",
    "no": "نخیر",
    "recheckStock": "آمادگی موجودی مقدماتی است و هنگام ثبت خروج دوباره بررسی می‌شود."
  },
  "statuses": {
    "DRAFT": "پیش‌نویس",
    "PENDING_APPROVAL": "در انتظار تأیید",
    "APPROVED": "تأییدشده",
    "POSTED": "ثبت‌شده",
    "VOIDED": "باطل‌شده",
    "CANCELLED": "لغوشده"
  },
  "reasons": {
    "DAMAGED": "آسیب‌دیده",
    "DEFECTIVE": "معیوب",
    "EXPIRED": "منقضی‌شده",
    "WRONG_PRODUCT": "کالای اشتباه",
    "EXCESS_QUANTITY": "مقدار اضافی",
    "QUALITY_FAILURE": "رد کیفیت",
    "PRICE_CORRECTION": "اصلاح قیمت",
    "AGREEMENT": "توافق با تأمین‌کننده",
    "OTHER": "سایر"
  },
  "issues": {
    "DOCUMENT_STATE_INVALID": "وضعیت سند نامعتبر است",
    "SOURCE_INVOICE_INVALID": "فاکتور مبنا نامعتبر است",
    "SOURCE_LINES_MISMATCH": "سطرهای فاکتور مبنا مطابقت ندارند",
    "RETURN_QUANTITY_EXCEEDED": "مقدار برگشت بیش از مقدار اصلی است",
    "RETURN_TOTALS_MISMATCH": "جمع مبالغ برگشت مطابقت ندارد",
    "STOCK_EVIDENCE_MISMATCH": "شواهد جابه‌جایی موجودی مطابقت ندارد",
    "AUDIT_EVIDENCE_MISSING": "شواهد Audit موجود نیست",
    "AUDIT_EVIDENCE_DUPLICATE": "رویداد Audit تکراری است",
    "AUDIT_CHAIN_LINK_MISMATCH": "پیوند رویداد قبلی Audit نامعتبر است"
  },
  "blockers": {
    "RETURN_NOT_POSTED": "برگشت در موجودی ثبت نشده",
    "SOURCE_INVOICE_NOT_POSTED": "فاکتور مبنا ثبت نهایی نشده",
    "RETURN_STOCK_LEDGER_MISMATCH": "دفتر موجودی برگشت مطابقت ندارد",
    "PAYABLE_ACCOUNT_UNAVAILABLE": "حساب پرداختنی تأمین‌کننده در دسترس نیست",
    "SOURCE_INVOICE_JOURNAL_UNVERIFIED": "سند حسابداری فاکتور اصلی تأیید نشده",
    "ACCOUNTING_MODULE_PENDING": "ماژول حسابداری هنوز آماده نیست"
  },
  "errors": {
    "ACCESS_DENIED": "دسترسی غیرمجاز",
    "INVALID_REQUEST": "درخواست نامعتبر",
    "INVALID_PAYLOAD": "ورودی نامعتبر",
    "AUTH_REQUIRED": "دوباره وارد شوید",
    "CONFLICT": "سند تغییر کرده؛ تازه‌سازی و تکرار کنید",
    "BUSY": "درخواست دیگری در حال اجرا است",
    "RATE_LIMITED": "درخواست‌ها بیش از حد مجاز است",
    "LICENSE_UNAVAILABLE": "مجوز قابلیت در دسترس نیست",
    "METHOD_NOT_FOUND": "عملیات ثبت نشده است",
    "UNAVAILABLE": "سرویس در دسترس نیست",
    "INTERNAL_ERROR": "خطای پیش‌بینی‌نشده",
    "SETUP_REQUIRED": "ابتدا راه‌اندازی را تکمیل کنید",
    "invalidResponse": "پاسخ سرور نامعتبر است",
    "invalidForm": "مقدارهای فرم را اصلاح کنید"
  }
} as const

export default translations
