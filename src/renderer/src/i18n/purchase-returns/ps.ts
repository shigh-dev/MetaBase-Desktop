// src/renderer/src/i18n/purchase-returns/ps.ts
const translations = {
  "title": "د پېرود بېرته ستنول",
  "subtitle": "پېرودل شوي توکي پلورونکي ته بېرته ستنول",
  "selectBranch": "څانګه وټاکئ",
  "navigation": "د پېرود د ستنولو برخې",
  "sections": {
    "returns": "د پېرود بېرته ستنونې",
    "detail": "د ستنولو جزئیات",
    "lifecycle": "د ستنولو پړاوونه",
    "readiness": "زېرمه او مالي اعتبار",
    "integrity": "د سند کره‌والی",
    "credit": "مالي اعتبار"
  },
  "actions": {
    "refresh": "بیا تازه کول",
    "create": "نوې ستنونه",
    "view": "کتل",
    "edit": "د مسودې سمول",
    "close": "تړل",
    "save": "مسوده خوندي کول",
    "cancel": "لغوه کول",
    "addLine": "کرښه زیاتول",
    "removeLine": "لرې کول",
    "previous": "مخکینی",
    "next": "راتلونکی",
    "post": "له زېرمو څخه ایستل ثبتول",
    "SUBMIT": "د تایید لپاره سپارل",
    "APPLY_APPROVAL": "باوري تایید پلي کول",
    "CANCEL_DRAFT": "مسوده لغوه کول",
    "checkStock": "زېرمه وګورئ",
    "checkCredit": "د پلورونکي اعتبار وګورئ",
    "checkIntegrity": "د سند کره‌والی وګورئ",
    "postCredit": "د پلورونکي اعتبار ثبت کړئ",
    "search": "لټون",
    "retry": "هماغه غوښتنه بیا وازمویئ"
  },
  "fields": {
    "status": "حالت",
    "returnCode": "د ستنولو کوډ",
    "invoiceId": "د پېرود اصلي بل",
    "invoiceLineId": "د اصلي بل توکی",
    "reason": "د ستنولو دلیل",
    "description": "تشریح",
    "lines": "کرښې",
    "line": "کرښه",
    "returnQuantity": "د بېرته ستنولو مقدار",
    "lineReason": "د توکي د ستنولو دلیل",
    "cancellationReason": "د لغوه کولو دلیل کوډ",
    "stockReady": "د زېرمو چمتووالی",
    "integrityResult": "د بشپړتیا پایله",
    "payableReady": "د ورکړې حساب چمتو دی",
    "payableUnavailable": "د ورکړې حساب چمتو نه دی",
    "postedTotals": "د ثبت شویو فلټر شوو ستنونو مجموعه؛ نه مالي اعتبار"
  },
  "pagination": {
    "label": "د پېرود ستنولو پاڼې"
  },
  "filters": {
    "all": "ټول حالتونه",
    "search": "د ستنولو سند، بل یا پلورونکی ولټوئ"
  },
  "forms": {
    "create": "د پېرود ستنونه جوړول",
    "edit": "د ستنولو مسوده سمول"
  },
  "messages": {
    "saving": "خوندي کېږي…",
    "loading": "بارېږي…",
    "empty": "هېڅ ستنونه ونه موندل شوه",
    "notFound": "ستنونه ونه موندل شوه",
    "scaledQuantity": "مقدار د اصلي بل د واحد د مجاز دقت له مخې ولیکئ. اتومات ګردول یا بدلول نه کېږي.",
    "approvalRequired": "تایید او د زېرمو ثبت د سرور معتبر واک او د آنلاین تایید کره کولو ته اړتیا لري.",
    "confirmStockIssue": "زه تاییدوم چې ستانه شوي توکي له زېرمو څخه وایستل شي.",
    "creditDisabled": "تر ښودل شویو شرایطو پوره کېدو پورې مالي ثبت ممکن نه دی.",
    "auditLinkScope": "د پلټنې د پېښو مراجع او اړیکې کتل کېږي، نه د ټولې ځنځیرې رمزګذاري بیا جوړول.",
    "sourceInvoiceGate": "یو ثبت شوی او وړ د پېرود بل وټاکئ.",
    "permissionRequired": "دې څانګې ته د لاسرسي اجازه نه لرئ.",
    "yes": "هو",
    "no": "نه",
    "recheckStock": "د زېرمو چمتووالی لومړنی دی او د ثبت پر وخت بیا کتل کېږي.",
    "recheckRequired": "معلومات بدل شوي یا پایله نه ده تایید شوې. له دوام مخکې بیا یې وګورئ.",
    "confirmCredit": "تاییدوم چې پلورونکي دا اعتبار منلی دی.",
    "creditPosted": "د پلورونکي اعتبار ثبت شو",
    "creditPending": "مالي اعتبار لا نه دی ثبت شوی",
    "integrityPassed": "د سند کره‌والی تایید شو",
    "integrityFailed": "د سند ستونزې وموندل شوې",
    "saved": "په بریالیتوب خوندي شو"
  },
  "statuses": {
    "DRAFT": "مسوده",
    "PENDING_APPROVAL": "د تایید په تمه",
    "APPROVED": "تایید شوی",
    "POSTED": "ثبت شوی",
    "VOIDED": "باطل شوی",
    "CANCELLED": "لغوه شوی"
  },
  "reasons": {
    "DAMAGED": "زیانمن",
    "DEFECTIVE": "ناقص",
    "EXPIRED": "له نېټې تېر",
    "WRONG_PRODUCT": "ناسم توکی",
    "EXCESS_QUANTITY": "اضافي اندازه",
    "QUALITY_FAILURE": "د کیفیت ناکامي",
    "PRICE_CORRECTION": "د بیې سمون",
    "AGREEMENT": "له عرضه کوونکي سره هوکړه",
    "OTHER": "نور"
  },
  "issues": {
    "DOCUMENT_STATE_INVALID": "د سند حالت ناسم دی",
    "SOURCE_INVOICE_INVALID": "اصلي بیل ناسم دی",
    "SOURCE_LINES_MISMATCH": "د اصلي بیل کرښې نه سمون خوري",
    "RETURN_QUANTITY_EXCEEDED": "ستانه شوې اندازه له اصلي اندازې زیاته ده",
    "RETURN_TOTALS_MISMATCH": "د ستنولو ټولیز مبلغ نه سمون خوري",
    "STOCK_EVIDENCE_MISMATCH": "د زېرمو د حرکت شواهد نه سمون خوري",
    "AUDIT_EVIDENCE_MISSING": "د Audit شواهد نشته",
    "AUDIT_EVIDENCE_DUPLICATE": "د Audit تکراري پېښه",
    "AUDIT_CHAIN_LINK_MISMATCH": "د Audit مخکینۍ پېښې تړاو ناسم دی",
    "FINANCIAL_CREDIT_INVALID": "مالي اعتبار ناسم دی"
  },
  "blockers": {
    "RETURN_NOT_POSTED": "ستنونه لا نه ده ثبت شوې",
    "SOURCE_INVOICE_NOT_POSTED": "اصلي بیل وروستی ثبت نه لري",
    "RETURN_STOCK_LEDGER_MISMATCH": "د زېرمو د ستنولو دفتر نه سمون خوري",
    "PAYABLE_ACCOUNT_UNAVAILABLE": "د عرضه کوونکي د ورکړې حساب نشته",
    "SOURCE_INVOICE_JOURNAL_UNVERIFIED": "د اصلي بیل حسابداري نه ده تایید شوې",
    "ACCOUNTING_MODULE_PENDING": "حسابداري لا نه ده چمتو",
    "RETURN_EVIDENCE_INVALID": "د ستنولو شواهد ناسم دي",
    "ACCOUNTING_NOT_READY": "حسابداري امستنې چمتو نه دي",
    "ACCESS_DENIED": "د مالي ثبت اجازه نشته",
    "EXISTING_CREDIT_INVALID": "د شته مالي اعتبار شواهد ناسم دي"
  },
  "errors": {
    "ACCESS_DENIED": "لاسرسی منع دی",
    "INVALID_REQUEST": "ناسمه غوښتنه",
    "INVALID_PAYLOAD": "ناسم معلومات",
    "AUTH_REQUIRED": "بیا ننوزئ",
    "CONFLICT": "سند بدل شوی؛ تازه یې کړئ",
    "BUSY": "بله غوښتنه روانه ده",
    "RATE_LIMITED": "ډېرې غوښتنې",
    "LICENSE_UNAVAILABLE": "د ځانګړنې جواز نشته",
    "METHOD_NOT_FOUND": "دا عملیات نه دي ثبت شوي",
    "UNAVAILABLE": "خدمت نشته",
    "INTERNAL_ERROR": "ناڅاپي تېروتنه",
    "SETUP_REQUIRED": "لومړی برابرول بشپړ کړئ",
    "invalidResponse": "د سرور ځواب ناسم دی",
    "invalidForm": "د فورم معلومات سم کړئ"
  },
  "stockIssues": {
    "READY": "چمتو",
    "INSUFFICIENT_AVAILABLE": "موجوده زېرمه کافي نه ده",
    "INVALID_PROJECTION": "د زېرمې پاتې شونی ناسم دی"
  },
  "creditStatuses": {
    "NOT_POSTED": "د زېرمې وتل لا نه دي ثبت شوي",
    "PENDING": "اعتبار د ثبت په تمه دی",
    "VERIFIED": "اعتبار تایید شو",
    "INVALID": "اعتبار ناسم دی"
  }
} as const

export default translations
