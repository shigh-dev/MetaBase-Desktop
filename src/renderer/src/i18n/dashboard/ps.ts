// src/renderer/src/i18n/dashboard/ps.ts
import type { TranslationDictionary } from '../index'

const ps = {
  "header": {
    "title": "ډشبورډ",
    "lastUpdated": "وروستی تازه‌والی: {{time}}"
  },
  "live": {
    "active": "خپلکار تازه کول",
    "updating": "تازه کېږي",
    "unavailable": "خپلکار تازه کول نشته"
  },
  "filters": {
    "title": "فلټرونه",
    "period": "د نېټو موده",
    "today": "نن",
    "yesterday": "پرون",
    "last7Days": "وروستۍ ۷ ورځې",
    "thisMonth": "روانه میاشت",
    "thisYear": "روان کال",
    "custom": "خپله ټاکنه",
    "from": "له نېټې",
    "to": "تر نېټې",
    "branch": "څانګه",
    "allBranches": "ټولې مجازې څانګې",
    "activeBranch": "فعاله څانګه",
    "apply": "پلي کول",
    "reset": "نن ته ستنېدل",
    "invalidRange": "تر ۳۶۶ ورځو پورې سمه موده وټاکئ.",
    "noBranches": "مجازې څانګې نشته",
    "cancel": "لغوه کول",
    "editRange": "د مودې سمون"
  },
  "branches": {
    "title": "د څانګو شننه",
    "show": "د څانګو شننه پرانیستل",
    "hide": "د څانګو شننه تړل",
    "description": "د فعال حقوقي واحد د مجازو څانګو یوازې لوستلو پرتله. ټولې شمېرې د فعالې څانګې د راپور وخت سیمې پر بنسټ دي. د عملیاتو ساحه نه بدلېږي.",
    "total": "د مجازو څانګو مجموعه",
    "totalNote": "که د کوم شاخص لپاره په یوه شامله څانګه کې تایید شوي معلومات یا اجازه نه وي، مجموعه نه ښودل کېږي."
  },
  "comparison": {
    "previousPeriod": "د پرتله کولو موده: {{range}}",
    "partialPeriod": "اوسني معلومات تر {{current}}؛ د تېرې مودې معلومات تر {{previous}}.",
    "change": "بدلون",
    "noBaseline": "د پرتله کولو بنسټ نشته",
    "unavailable": "پرتله نشته",
    "newCustomers": "نوي پېرودونکي د تېرې مودې په پرتله",
    "vsPrevious": "له تېرې مودې سره پرتله"
  },
  "kpi": {
    "title": "لنډیز",
    "netSales": "خالص پلور",
    "netSalesDescription": "د ثبت شوي پلور مبلغ د بېرته ستنولو له کسر وروسته، له مالیې پرته.",
    "grossProfit": "ناخالصه ګټه",
    "grossProfitDescription": "خالص پلور د پلورل شوو توکو د تمام شوي لګښت تر کسر وروسته.",
    "purchases": "پېرود",
    "purchasesDescription": "د ثبت شوو پېرودونو مبلغ د بېرته ستنولو له کسر وروسته، له مالیې پرته.",
    "cashBalance": "د نغدو دفتري پاتې شوني",
    "cashBalanceDescription": "د فعالې څانګې د نغدي حسابونو ثبت شوي پاتې شوني؛ له فزیکي نغدو سره تطبیق شوي نه دي.",
    "totalCustomers": "پېرودونکي",
    "totalCustomersDescription": "په اداره کې د لیدلو وړ بې تکراره مشتریان، نه یوازې فعاله څانګه.",
    "activeCustomers": "فعال",
    "newCustomers": "نوي",
    "inventoryValue": "د موجودۍ لګښت",
    "inventoryValueDescription": "د فعالې څانګې د موجودو توکو تایید شوی وزن لرونکی منځنی لګښت؛ د عمومي دفتر له حساب سره تطبیق شوی بیلانس نه دی.",
    "receivables": "ترلاسه کېدونکې پیسې",
    "receivablesDescription": "د فعالې څانګې د ثبت شوو پلور انوایسونو تایید شوي پاتې مبلغونه؛ د اشخاصو بشپړ حساب نه دی.",
    "payables": "ورکول کېدونکې پیسې",
    "payablesDescription": "د فعالې څانګې د ثبت شوو پېرود انوایسونو تایید شوي پاتې مبلغونه؛ د اشخاصو بشپړ حساب نه دی.",
    "salesTransactions": "د پلور شمېر",
    "salesTransactionsDescription": "په ټاکلې موده کې د قطعي پلور شمېر.",
    "currentValue": "اوسنی ارزښت",
    "periodTotal": "د ټاکلې مودې مجموعه",
    "details": "د شاخصونو جزئیات"
  },
  "analytics": {
    "title": "شننې",
    "performance": "فعالیت",
    "topProducts": "غوره پلورل شوي توکي",
    "paymentMethods": "ترلاسه شوې پیسې د طریقې له مخې",
    "customerGrowth": "نوي پېرودونکي",
    "sales": "پلور",
    "purchases": "پېرود",
    "profit": "ناخالصه ګټه",
    "date": "نېټه",
    "noData": "په دې موده کې معلومات نشته",
    "viewTable": "د معلوماتو جدول ښودل",
    "topProductsDescription": "د مثبت خالص پلور له مخې ۵ غوره توکي، د هرې اسعارو لپاره جلا.",
    "paymentMethodsDescription": "د ثبت شوو ترلاسه شوو پیسو له مخې ۸ غوره طریقې، د هرې اسعارو لپاره جلا؛ تصفیه شوی نغدي موجودي نه ده.",
    "customerGrowthDescription": "هغه مشتریان چې د مشتری اوسنی رول یې په هره موده کې جوړ شوی، د مجازې ادارې په کچه.",
    "hideTable": "د معلوماتو جدول پټول",
    "currency": "د چارټ اسعار"
  },
  "alertSettings": {
    "title": "د موجودۍ خبرتیا امستنې",
    "description": "دا تنظیمات د فعالې څانګې لپاره دي. د لږې زېرمې حد د هر ډول توکي په اصلي واحد کې د ثبت شوو زېرمو پر مجموعې حسابېږي. د پای نېټې هره ورځ ۲۴ ساعته ده. که خبرتیا نه تنظیموئ، اړونده خانه تشه پرېږدئ.",
    "lowStockUnits": "لږه زېرمه (اصلي واحدونه)",
    "expiryWarningDays": "د پای نېټې خبرتیا (ورځې)",
    "save": "خوندي کول",
    "saving": "د خوندي کولو په حال کې…",
    "saved": "تنظیمات خوندي شول.",
    "error": "تنظیمات خوندي نه شول. ارزښتونه او د لاسرسي اجازه وګورئ.",
    "conflict": "تنظیمات بل ځای بدل شوي دي. له سمون مخکې ډشبورډ تازه کړئ."
  },
  "alerts": {
    "title": "خبرتیاوې",
    "outOfStock": "د پلور وړ موجودي نشته",
    "lowStock": "د کمې موجودۍ توکي",
    "expired": "تېرمهاله موجودي",
    "expiringSoon": "د پای نېټې ته نږدې توکي",
    "overdueReceivables": "له نېټې تېر د پلور بلونه",
    "overduePayables": "له نېټې تېر د پېر بلونه",
    "incompleteDocuments": "د بلونو مسودې",
    "pendingApproval": "د تایید په تمه بلونه",
    "licenseExpiry": "د جواز د پای نېټه",
    "count": "د خبرتیا {{count}} ډولونه",
    "currentDescription": "د څانګې اوسنی وضعیت، له ټاکلې مودې پرته.",
    "configurationRequired": "امستنو ته اړتیا لري",
    "noVerifiedAlerts": "تایید شوې پلټنې بې ستونزې دي",
    "restricted": "ځینې پلټنې محدودې دي"
  },
  "quickActions": {
    "title": "چټک عملیات",
    "newSale": "پلور",
    "newPurchase": "پېرود",
    "newProduct": "نوی محصول",
    "newCustomer": "پېرودونکي",
    "receivePayment": "ترلاسه شوې پیسې",
    "makePayment": "ورکړې",
    "inventory": "موجودي",
    "payments": "ترلاسه کول او ورکړې"
  },
  "activity": {
    "title": "فعالیتونه",
    "sale": "پلور",
    "salesReturn": "د پلور بېرته ګرځونه",
    "purchase": "پېرود",
    "purchaseReturn": "د پېرود بېرته ګرځونه",
    "receipt": "ترلاسه شوې پیسې",
    "payment": "ورکړل شوې پیسې",
    "customerCreated": "د پېرېدونکي رول ثبت شو",
    "inventoryMovement": "د موجودۍ حرکت",
    "noActivity": "وروستی فعالیت نشته",
    "scopeDescription": "په ټاکلې موده کې وروستي ۱۰ مجاز ریکارډونه؛ پېرېدونکي د ادارې او نور فعالیتونه د څانګې په کچه دي.",
    "restricted": "ځینې فعالیتونه محدود دي"
  },
  "states": {
    "loading": "ډشبورډ بارېږي",
    "errorTitle": "معلومات ترلاسه نه شول",
    "errorDescription": "د وروستیو معلوماتو ترلاسه کولو لپاره بیا هڅه وکړئ.",
    "retry": "بیا هڅه وکړئ",
    "deniedTitle": "محدود لاسرسی",
    "deniedDescription": "تاسو د دې معلوماتو د لیدلو اجازه نه لرئ.",
    "unavailable": "شتون نه لري",
    "unverified": "تایید شوی نه دی",
    "stale": "مخکې بار شوي معلومات ښودل کېږي",
    "partial": "نیمګړي معلومات",
    "multipleCurrencies": "مبلغونه د اسعارو له مخې جلا ښودل کېږي."
  },
  "a11y": {
    "kpiGrid": "د کاروبار د شاخصونو کارتونه",
    "chart": "د {{title}} چارټ",
    "openDetails": "جزئیات وګورئ: {{name}}",
    "refresh": "د ډشبورډ معلومات تازه کړئ",
    "metricInfo": "د {{name}} په اړه معلومات"
  }
} satisfies TranslationDictionary

export default ps
