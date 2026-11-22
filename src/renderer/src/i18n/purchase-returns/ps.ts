// src\renderer\src\i18n\purchase-returns\ps.ts
const translations = {
  "title": "د پېرود بېرته ستنول",
  "subtitle": "عرضه کوونکي ته د توکو ستنول، د اصلي اسنادو او زېرمو له کنټرول سره",
  "selectBranch": "څانګه وټاکئ",
  "navigation": "د پېرود د ستنولو برخې",
  "sections": {
    "returns": "د پېرود بېرته ستنونې",
    "detail": "د ستنولو جزئیات",
    "lifecycle": "د ستنولو پړاوونه",
    "readiness": "د زېرمو او عرضه کوونکي د اعتبار چمتووالی",
    "integrity": "د ستنولو د بشپړتیا څېړنه"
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
    "CANCEL_DRAFT": "مسوده لغوه کول"
  },
  "fields": {
    "status": "حالت",
    "returnCode": "د ستنولو کوډ",
    "invoiceId": "د اصلي ثبت شوي پېرود بیل پېژند",
    "invoiceLineId": "د اصلي بیل د کرښې پېژند",
    "reason": "د ستنولو دلیل",
    "description": "تشریح",
    "lines": "کرښې",
    "line": "کرښه",
    "returnQuantity": "د ستنولو اندازه (پیمانه‌لرونکی صحیح عدد)",
    "lineReason": "د کرښې دلیل",
    "cancellationReason": "د لغوه کولو دلیل کوډ",
    "stockReady": "د زېرمو چمتووالی",
    "integrityResult": "د بشپړتیا پایله",
    "payableReady": "د ورکړې حساب چمتو دی",
    "payableUnavailable": "د ورکړې حساب چمتو نه دی"
  },
  "pagination": {"label": "د پېرود ستنولو پاڼې"},
  "filters": {
    "all": "ټول حالتونه"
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
    "scaledQuantity": "اندازه د اصلي بیل په کچه د صحیح عدد په توګه ولیکئ؛ پټ ګردول یا د اسعارو بدلون نشته.",
    "approvalRequired": "تایید او د زېرمو ثبت د سرور معتبر واک او د آنلاین تایید کره کولو ته اړتیا لري.",
    "confirmStockIssue": "زه تاییدوم چې ستانه شوي توکي له زېرمو څخه وایستل شي.",
    "creditDisabled": "د مالي اعتبار ثبت تر حسابدارۍ د بشپړېدو پورې نشته.",
    "auditLinkScope": "د Audit څېړنه د پېښو تړاوونه ګوري، نه د ټولې ځنځیر بشپړ رمزنگاري.",
    "sourceInvoiceGate": "ستنونه اصلي POSTED پېرود بیل ته اړتیا لري؛ د بیل وروستی ثبت تر اوسه نه دی برابر.",
    "permissionRequired": "دې څانګې ته د لاسرسي اجازه نه لرئ.",
    "yes": "هو",
    "no": "نه",
    "recheckStock": "د زېرمو چمتووالی لومړنی دی او د ثبت پر وخت بیا کتل کېږي."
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
    "AUDIT_CHAIN_LINK_MISMATCH": "د Audit مخکینۍ پېښې تړاو ناسم دی"
  },
  "blockers": {
    "RETURN_NOT_POSTED": "ستنونه لا نه ده ثبت شوې",
    "SOURCE_INVOICE_NOT_POSTED": "اصلي بیل وروستی ثبت نه لري",
    "RETURN_STOCK_LEDGER_MISMATCH": "د زېرمو د ستنولو دفتر نه سمون خوري",
    "PAYABLE_ACCOUNT_UNAVAILABLE": "د عرضه کوونکي د ورکړې حساب نشته",
    "SOURCE_INVOICE_JOURNAL_UNVERIFIED": "د اصلي بیل حسابداري نه ده تایید شوې",
    "ACCOUNTING_MODULE_PENDING": "حسابداري لا نه ده چمتو"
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
  }
} as const

export default translations
