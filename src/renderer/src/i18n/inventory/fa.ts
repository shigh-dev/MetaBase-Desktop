// src/renderer/src/i18n/inventory/fa.ts
const fa = {
  openingFinancialPolicy: "ذخیره، بهای واقعی افتتاحیه را ثبت می‌کند. ثبت مستقیم مالک واجد شرایط تنظیمات خالی حسابداری و سند مالی متوازن را ایجاد می‌کند.",
  openingPriorCost: "بهای قبلی موجودی (قابل تغییر).",
  openingReferenceCost: "بهای پیشنهادی لیست خرید (قابل تغییر).",
  openingRetrySame: "همان درخواست را دوباره بفرستید؛ پیش از ثبت جدید موجودی را بررسی کنید.",
  openingUnitCost: "بهای واقعی هر واحد",
  openingExchangeRate: "نرخ تبدیل",
  openingEquivalent: "معادل کل",
  openingCurrencyLoading: "دریافت ارزها…",
  openingCurrencyRetry: "تلاش مجدد",
  openingCostCurrency: "ارز بها",
  title: 'موجودی اجناس',
  subtitle: 'موجودی، گردش اجناس، شمارش و انتقال',
  navigation: 'موجودی',
  sections: {
    movements: 'حرکات موجودی',
    balances: 'مانده‌های موجودی',
    tracking: 'رهگیری لات و سریال',
    lots: 'لات‌ها',
    serials: 'شماره‌های سریال',
    holds: 'موجودی رزرو شده',
    reservations: 'رزروها',
    allocations: 'تخصیص‌ها',
    counts: 'شمارش موجودی',
    adjustments: 'تعدیل‌های موجودی',
    countsAndAdjustments: 'شمارش و تعدیل موجودی',
    countLines: 'ردیف‌های شمارش',
    transfers: 'انتقال کالا',
    transferLines: 'ردیف‌های انتقال',
    integrity: 'سلامت موجودی'
  },
  actions: {
    refresh: 'تازه‌سازی',
    view: 'مشاهده',
    viewLines: 'مشاهدهٔ ردیف‌ها',
    createCount: 'شمارش جدید',
    createTransfer: 'انتقال جدید',
    previous: 'قبلی',
    next: 'بعدی',
    cancel: 'انصراف',
    close: 'بستن',
    startCount: 'شروع شمارش',
    submitCount: 'ارسال شمارش',
    approveCount: 'تأیید شمارش',
    postCount: 'ثبت نهایی شمارش',
    measure: 'ثبت شمارش واقعی',
    review: 'بررسی اختلاف',
    acceptVariance: 'پذیرش اختلاف',
    rejectVariance: 'رد اختلاف',
    checkIntegrity: 'بررسی یکپارچگی'
  },
  forms: {
    createCount: 'ایجاد سند شمارش',
    createTransfer: 'ایجاد سند انتقال',
    countWorkflow: 'گردش‌کار شمارش',
    transferWorkflow: 'گردش‌کار انتقال',
    confirmAction:
      'اطلاعات و پیامدهای این عملیات را بررسی کرده‌ام و تأیید می‌کنم.'
  },
  fields: {
    status: 'وضعیت',
    code: 'کد',
    identifier: 'شناسه',
    product: 'کالا',
    productId: 'شناسهٔ کالا',
    variantId: 'شناسهٔ گونهٔ کالا',
    unitId: 'شناسهٔ واحد',
    type: 'نوع',
    source: 'منبع',
    quantity: 'مقدار',
    quantityScaled: 'مقدار صحیح در مقیاس واحد',
    quantityScale: 'مقیاس مقدار',
    date: 'تاریخ',
    onHand: 'موجودی فیزیکی',
    reserved: 'رزروشده',
    available: 'قابل استفاده',
    events: 'حرکات ثبت‌شده',
    actions: 'عملیات',
    lot: 'لات / کیفیت',
    fulfilled: 'انجام‌شده',
    lines: 'ردیف‌ها',
    expected: 'مقدار موردانتظار',
    counted: 'شمارش‌شده',
    variance: 'اختلاف',
    countedQuantityScaled: 'مقدار شمارش‌شده (صحیح مقیاس‌دار)',
    countLine: 'ردیف شمارش',
    version: 'نسخه',
    reasonCode: 'کد دلیل',
    reviewOutcome: 'نتیجهٔ بررسی',
    lineKey: 'کلید ردیف',
    transferLine: 'ردیف انتقال',
    shipmentId: 'شناسهٔ محمولهٔ ثبت‌شده',
    entryKey: 'کلید ردیف ارسال / دریافت',
    locationOptional: 'شناسهٔ موقعیت (اختیاری)',
    binOptional: 'شناسهٔ جایگاه (اختیاری)',
    lotOptional: 'شناسهٔ لات (اختیاری)',
    destinationBranch: 'شناسهٔ شعبهٔ مقصد',
    destinationWarehouse: 'شناسهٔ گدام مقصد',
    description: 'توضیحات',
    blindCount: 'شمارش بدون نمایش مقدار موردانتظار',
    direction: 'جهت',
    requested: 'درخواستی',
    shipped: 'ارسال‌شده',
    received: 'دریافت‌شده',
    balancesChecked: 'مانده‌های بررسی‌شده',
    ledgerEventsChecked: 'حرکات بررسی‌شده',
    transferEventsChecked: 'رویدادهای انتقال بررسی‌شده',
    serialsChecked: 'سریال‌های بررسی‌شده',
    issue: 'مشکل',
    resource: 'منبع',
    quantityStep: 'گام مقدار',
    shipmentReference: 'مرجع محموله',
    action: 'عملیات',
    quality: 'کیفیت',
    verification: 'تأیید سریال',
    expiryDate: 'تاریخ انقضا',
    lotId: 'شناسه لات',
    released: 'آزادشده',
    checkedAt: 'زمان بررسی'
  },
  filters: {
    movementType: 'نوع حرکت',
    status: 'وضعیت'
  },
  values: {
    all: 'همه',
    inbound: 'ورودی',
    outbound: 'خروجی'
  },
  placeholders: {
    productUuid: 'UUID کالا (اختیاری)',
    uuid: 'شناسهٔ UUID',
    optionalUuid: 'UUID اختیاری',
    selectLine: 'ردیف را انتخاب کنید',
    scaledQuantity: 'مقدار صحیح، مانند 1250000'
  },
  pagination: {
    total: 'مجموع: {{total}}'
  },
  messages: {
    selectWarehouse: 'یک گدام دارای دسترسی را انتخاب کنید.',
    empty: 'رکوردی پیدا نشد.',
    loading: 'در حال دریافت…',
    saving: 'در حال ذخیره…',
    checking: 'در حال بررسی…',
    noIssues: 'در محدودهٔ بررسی‌شده مشکلی یافت نشد.',
    recalled: 'شامل فراخوان کالا',
    incompleteWarning:
      'بررسی ناقص است؛ نتیجه را گواه سلامت همهٔ داده‌ها ندانید.',
    noActions: 'برای وضعیت فعلی عملیاتی در دسترس نیست.',
    countSnapshotHelp:
      'در شروع شمارش، Snapshot موجودی و حرکات ثبت می‌شود. شمارش افتتاحیه بدون ماندهٔ موجود فعلاً پشتیبانی نمی‌شود.',
    countApprovalHelp:
      'تأیید باید از سیستم Approval معتبر باشد. خودتأییدی و مصرف دوبارهٔ تأییدیه مجاز نیست.',
    scaledQuantityHelp:
      'مقدار صحیح در مقیاس {{scale}} را وارد کنید (مثلاً 1500000 در مقیاس ۶ یعنی ۱٫۵).',
    transferBothBranches:
      'ایجاد انتقال نیازمند مجوز هر دو شعبهٔ مبدأ و مقصد است.',
    shipmentReferenceHelp:
      'ارسال و دریافت به اسناد معتبر نیاز دارند. برای دریافت، شناسهٔ UUID محمولهٔ ثبت‌شده را وارد کنید؛ RPC فهرست محموله هنوز وجود ندارد.',
    integrityReady:
      'در صورت نیاز بررسی محدود سلامت موجودی را اجرا کنید. بررسی خودکار انجام نمی‌شود.',
    integrityStale:
      'موجودی یا دسترسی تغییر کرده است. برای نتیجه به‌روز دوباره بررسی کنید.'
  },
  errors: {
    PRODUCT_OPENING_CURRENCY_INVALID: "ارز، دقت یا نرخ تبدیل معتبر نیست.",
    PRODUCT_OPENING_COST_INVALID: "مبلغ یا ارزش تبدیل‌شده معتبر نیست.",
    PRODUCT_OPENING_PERIOD_REQUIRED: "دوره مالی باز و معتبر لازم است.",
    PRODUCT_OPENING_ACCOUNTS_REQUIRED: "حساب‌های افتتاحیه آماده نیستند.",

    INVALID_REQUEST: 'درخواست نامعتبر است.',
    INVALID_PAYLOAD: 'دادهٔ درخواست معتبر نیست.',
    ACCESS_DENIED: 'مجوز کافی ندارید.',
    AUTH_REQUIRED: 'برای ادامه وارد حساب شوید.',
    CONFLICT: 'رکورد تغییر کرده است؛ تازه‌سازی و تکرار کنید.',
    BUSY: 'عملیات دیگری در جریان است.',
    RATE_LIMITED: 'تعداد درخواست‌ها زیاد است.',
    LICENSE_UNAVAILABLE: 'مجوز نرم‌افزار قابلیت موجودی را فعال نکرده است.',
    METHOD_NOT_FOUND: 'این عملیات RPC هنوز ثبت نشده است.',
    UNAVAILABLE: 'سرویس در دسترس نیست.',
    INTERNAL_ERROR: 'عملیات انجام نشد.',
    SETUP_REQUIRED: 'تنظیم اولیهٔ محیط کاری لازم است.',
    invalidForm: 'شناسه‌ها و فیلدهای ضروری را بررسی کنید.',
    invalidResponse: 'پاسخ غیرمنتظره از سرویس موجودی دریافت شد.',
    confirmRequired: 'ابتدا عملیات را صریحاً تأیید کنید.'
  },
  integrityStatuses: {
    OK: 'بررسی کامل؛ مشکلی یافت نشد',
    ISSUES: 'مغایرت شناسایی شد',
    INCOMPLETE: 'بررسی ناقص'
  },
  transferActions: {
    ADD_LINE: 'افزودن ردیف انتقال',
    SUBMIT: 'ارسال برای تأیید',
    APPROVE: 'اعمال تأییدیهٔ معتبر',
    SHIP: 'ثبت ارسال کالا',
    RECEIVE: 'ثبت دریافت کالا'
  },
  movementTypes: {
    OPENING: 'افتتاحیه',
    PURCHASE_RECEIPT: 'دریافت خرید',
    PURCHASE_RETURN_ISSUE: 'خروج مرجوعی خرید',
    SALES_ISSUE: 'خروج فروش',
    SALES_RETURN_RECEIPT: 'دریافت مرجوعی فروش',
    TRANSFER_ISSUE: 'خروج انتقال',
    TRANSFER_RECEIPT: 'دریافت انتقال',
    ADJUSTMENT_IN: 'تعدیل ورودی',
    ADJUSTMENT_OUT: 'تعدیل خروجی',
    COUNT_GAIN: 'افزایش شمارش',
    COUNT_LOSS: 'کاهش شمارش',
    MANUAL_RECEIPT: 'دریافت دستی',
    MANUAL_ISSUE: 'خروج دستی',
    REVERSAL: 'رویداد برگشت'
  },
  sourceTypes: {
    OPENING: 'افتتاحیه',
    PURCHASE_INVOICE: 'فاکتور خرید',
    PURCHASE_RETURN: 'مرجوعی خرید',
    SALES_INVOICE: 'فاکتور فروش',
    SALES_RETURN: 'مرجوعی فروش',
    GOODS_RECEIPT: 'رسید کالا',
    DELIVERY_NOTE: 'حوالهٔ تحویل',
    STOCK_TRANSFER: 'انتقال موجودی',
    STOCK_ADJUSTMENT: 'تعدیل موجودی',
    STOCK_COUNT: 'شمارش موجودی',
    MANUAL: 'دستی',
    OTHER: 'سایر'
  },
  balanceStatuses: {
    CURRENT: 'به‌روز',
    STALE: 'قدیمی',
    REBUILDING: 'در حال بازسازی',
    FAILED: 'ناموفق'
  },
  lotStatuses: {
    PENDING: 'در انتظار',
    ACTIVE: 'فعال',
    QUARANTINED: 'قرنطینه‌شده',
    EXPIRED: 'منقضی',
    RECALLED: 'فراخوان‌شده',
    DEPLETED: 'تمام‌شده',
    ARCHIVED: 'آرشیف‌شده'
  },
  qualityStatuses: {
    UNKNOWN: 'نامعلوم',
    PENDING_INSPECTION: 'در انتظار بازرسی',
    RELEASED: 'آزادشده',
    QUARANTINED: 'قرنطینه‌شده',
    REJECTED: 'ردشده'
  },
  serialStatuses: {
    REGISTERED: 'ثبت‌شده',
    AVAILABLE: 'قابل استفاده',
    RESERVED: 'رزروشده',
    IN_TRANSIT: 'در مسیر انتقال',
    SOLD: 'فروخته‌شده',
    RETURNED: 'برگشتی',
    QUARANTINED: 'قرنطینه‌شده',
    DAMAGED: 'آسیب‌دیده',
    LOST: 'مفقود',
    SCRAPPED: 'اسقاط‌شده',
    ARCHIVED: 'آرشیف‌شده'
  },
  reservationStatuses: {
    PENDING: 'در انتظار',
    ACTIVE: 'فعال',
    PARTIALLY_FULFILLED: 'بخشی انجام‌شده',
    FULFILLED: 'انجام‌شده',
    RELEASED: 'آزادشده',
    EXPIRED: 'منقضی',
    CANCELLED: 'لغوشده'
  },
  allocationStatuses: {
    PENDING: 'در انتظار',
    RESERVED: 'رزروشده',
    COMMITTED: 'متعهدشده',
    PARTIALLY_FULFILLED: 'بخشی انجام‌شده',
    FULFILLED: 'انجام‌شده',
    RELEASED: 'آزادشده',
    CANCELLED: 'لغوشده',
    EXPIRED: 'منقضی'
  },
  countStatuses: {
    DRAFT: 'مسوده',
    IN_PROGRESS: 'در جریان',
    SUBMITTED: 'ارسال‌شده',
    APPROVED: 'تأییدشده',
    POSTED: 'ثبت نهایی‌شده',
    CANCELLED: 'لغوشده'
  },
  countLineStatuses: {
    PENDING: 'در انتظار',
    COUNTED: 'شمارش‌شده',
    REVIEW_REQUIRED: 'نیازمند بررسی',
    ACCEPTED: 'پذیرفته‌شده',
    REJECTED: 'ردشده',
    POSTED: 'ثبت نهایی‌شده'
  },
  countTypes: {
    FULL: 'شمارش کامل',
    CYCLE: 'شمارش دوره‌ای',
    SPOT: 'شمارش موردی',
    OPENING: 'افتتاحیه',
    RECONCILIATION: 'تطبیق موجودی'
  },
  adjustmentStatuses: {
    DRAFT: 'مسوده',
    PENDING_APPROVAL: 'در انتظار تأیید',
    APPROVED: 'تأییدشده',
    POSTED: 'ثبت نهایی‌شده',
    REJECTED: 'ردشده',
    CANCELLED: 'لغوشده'
  },
  adjustmentReasons: {
    DAMAGE: 'آسیب‌دیدگی',
    LOSS: 'مفقودی',
    FOUND: 'پیداشده',
    SHRINKAGE: 'کسری موجودی',
    EXPIRY: 'انقضا',
    CORRECTION: 'اصلاح',
    OPENING_BALANCE: 'ماندهٔ افتتاحیه',
    COUNT_VARIANCE: 'اختلاف شمارش',
    OTHER: 'سایر'
  },
  transferStatuses: {
    DRAFT: 'مسوده',
    PENDING_APPROVAL: 'در انتظار تأیید',
    APPROVED: 'تأییدشده',
    PARTIALLY_SHIPPED: 'بخشی ارسال‌شده',
    IN_TRANSIT: 'در مسیر انتقال',
    PARTIALLY_RECEIVED: 'بخشی دریافت‌شده',
    RECEIVED: 'دریافت‌شده',
    RECONCILED: 'تطبیق‌شده',
    REJECTED: 'ردشده',
    CANCELLED: 'لغوشده',
    CLOSED: 'بسته‌شده'
  },
  transferTypes: {
    WAREHOUSE: 'انتقال بین گدام‌ها',
    INTER_BRANCH: 'انتقال بین شعبه‌ها'
  },
  integrityIssues: {
    LEDGER_TRUNCATED: 'اسکن ناقص دفتر حرکات',
    BALANCES_TRUNCATED: 'اسکن ناقص مانده‌ها',
    TRANSFER_EVENTS_TRUNCATED: 'اسکن ناقص انتقال‌ها',
    SERIALS_TRUNCATED: 'اسکن ناقص سریال‌ها',
    SERIAL_MOVEMENT_MISMATCH: 'مغایرت حرکت سریال',
    BALANCE_MISSING: 'مانده یافت نشد',
    BALANCE_WITHOUT_LEDGER: 'مانده بدون دفتر حرکات',
    BALANCE_NON_CURRENT: 'مانده به‌روز نیست',
    BALANCE_QUANTITY_MISMATCH: 'مغایرت مقدار موجودی',
    BALANCE_MOVEMENT_COUNT_MISMATCH: 'مغایرت تعداد حرکات',
    BALANCE_AVAILABLE_MISMATCH: 'مغایرت موجودی قابل استفاده',
    BALANCE_NEGATIVE: 'موجودی منفی',
    BALANCE_RESERVATION_MISMATCH: 'مغایرت رزرو',
    TRANSFER_SHIPMENT_WITHOUT_MOVEMENT: 'محموله بدون حرکت',
    TRANSFER_RECEIPT_WITHOUT_MOVEMENT: 'دریافت بدون حرکت',
    TRANSFER_RECEIPT_EXCEEDS_SHIPMENT: 'دریافت بیش از ارسال',
    SERIAL_LOCATION_INCONSISTENT: 'مغایرت مکان سریال',
    SERIAL_STATUS_INCONSISTENT: 'مغایرت وضعیت سریال',
    AUDIT_CHAIN_INCOMPLETE: 'زنجیرهٔ Audit ناقص',
    AUDIT_CHAIN_TAMPERED: 'مغایرت زنجیرهٔ Audit'
  },
  verification: {
    verified: 'تأیید شده',
    pending: 'در انتظار تأیید',
    notRequired: 'نیاز نیست'
  },
  integrityResources: {
    STOCK_BALANCE: 'مانده موجودی',
    STOCK_MOVEMENT: 'گردش موجودی',
    STOCK_TRANSFER_SHIPMENT: 'ارسال انتقال',
    STOCK_TRANSFER_RECEIPT: 'دریافت انتقال',
    SERIAL_NUMBER: 'شماره سریال',
    AUDIT_EVENT: 'رویداد بازرسی'
  }
} as const

export default fa
