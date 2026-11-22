// src\renderer\src\i18n\purchase-returns\en.ts
const translations = {
  "title": "Purchase returns",
  "subtitle": "Return purchased goods to suppliers with source and stock controls",
  "selectBranch": "Select branch",
  "navigation": "Purchase return navigation",
  "sections": {
    "returns": "Purchase returns",
    "detail": "Return details",
    "lifecycle": "Return workflow",
    "readiness": "Stock and supplier-credit readiness",
    "integrity": "Return integrity checks"
  },
  "actions": {
    "refresh": "Refresh",
    "create": "New return",
    "view": "View",
    "edit": "Edit draft",
    "close": "Close",
    "save": "Save draft",
    "cancel": "Cancel",
    "addLine": "Add line",
    "removeLine": "Remove",
    "previous": "Previous",
    "next": "Next",
    "post": "Post stock issue",
    "SUBMIT": "Submit for approval",
    "APPLY_APPROVAL": "Apply verified approval",
    "CANCEL_DRAFT": "Cancel draft"
  },
  "fields": {
    "status": "Status",
    "returnCode": "Return code",
    "invoiceId": "Original posted invoice ID",
    "invoiceLineId": "Original invoice line ID",
    "reason": "Return reason",
    "description": "Description",
    "lines": "Lines",
    "line": "Line",
    "returnQuantity": "Return quantity (scaled integer)",
    "lineReason": "Line reason",
    "cancellationReason": "Cancellation reason code",
    "stockReady": "Stock ready",
    "integrityResult": "Integrity passed",
    "payableReady": "PAYABLE account ready",
    "payableUnavailable": "PAYABLE account unavailable"
  },
  "pagination": {"label": "Purchase return pages"},
  "filters": {
    "all": "All statuses"
  },
  "forms": {
    "create": "Create purchase return",
    "edit": "Edit return draft"
  },
  "messages": {
    "saving": "Saving…",
    "loading": "Loading…",
    "empty": "No returns found",
    "notFound": "Return not found",
    "scaledQuantity": "Use exact scaled integers from the original invoice; no implicit rounding or foreign exchange conversion.",
    "approvalRequired": "Approval and stock posting require valid server-side permissions and verified online approval.",
    "confirmStockIssue": "I confirm that returned goods will be issued from inventory.",
    "creditDisabled": "Financial credit posting is unavailable until the accounting workflow is implemented.",
    "auditLinkScope": "Audit check verifies event references and predecessor links, not a full cryptographic chain reconstruction.",
    "sourceInvoiceGate": "Returns require an original POSTED purchase invoice; this system does not currently provide invoice posting.",
    "permissionRequired": "You do not have permission to access this branch.",
    "yes": "Yes",
    "no": "No",
    "recheckStock": "Stock readiness is advisory and is rechecked during posting."
  },
  "statuses": {
    "DRAFT": "Draft",
    "PENDING_APPROVAL": "Pending approval",
    "APPROVED": "Approved",
    "POSTED": "Posted",
    "VOIDED": "Voided",
    "CANCELLED": "Cancelled"
  },
  "reasons": {
    "DAMAGED": "Damaged",
    "DEFECTIVE": "Defective",
    "EXPIRED": "Expired",
    "WRONG_PRODUCT": "Wrong product",
    "EXCESS_QUANTITY": "Excess quantity",
    "QUALITY_FAILURE": "Quality failure",
    "PRICE_CORRECTION": "Price correction",
    "AGREEMENT": "Supplier agreement",
    "OTHER": "Other"
  },
  "issues": {
    "DOCUMENT_STATE_INVALID": "Invalid return status",
    "SOURCE_INVOICE_INVALID": "Original invoice invalid",
    "SOURCE_LINES_MISMATCH": "Source invoice lines do not match",
    "RETURN_QUANTITY_EXCEEDED": "Returned quantity exceeds original",
    "RETURN_TOTALS_MISMATCH": "Return totals do not match",
    "STOCK_EVIDENCE_MISMATCH": "Stock movement evidence mismatch",
    "AUDIT_EVIDENCE_MISSING": "Audit evidence missing",
    "AUDIT_EVIDENCE_DUPLICATE": "Duplicate audit evidence",
    "AUDIT_CHAIN_LINK_MISMATCH": "Audit predecessor link mismatch"
  },
  "blockers": {
    "RETURN_NOT_POSTED": "Return has not been posted",
    "SOURCE_INVOICE_NOT_POSTED": "Source invoice has not been posted",
    "RETURN_STOCK_LEDGER_MISMATCH": "Return stock ledger does not match",
    "PAYABLE_ACCOUNT_UNAVAILABLE": "Supplier payable account unavailable",
    "SOURCE_INVOICE_JOURNAL_UNVERIFIED": "Original invoice journal unverified",
    "ACCOUNTING_MODULE_PENDING": "Accounting module is pending"
  },
  "errors": {
    "ACCESS_DENIED": "Access denied",
    "INVALID_REQUEST": "Invalid request",
    "INVALID_PAYLOAD": "Invalid input",
    "AUTH_REQUIRED": "Sign in again",
    "CONFLICT": "Record was changed; refresh and retry",
    "BUSY": "Another request is in progress",
    "RATE_LIMITED": "Too many requests",
    "LICENSE_UNAVAILABLE": "Licensed feature is unavailable",
    "METHOD_NOT_FOUND": "Operation is not registered",
    "UNAVAILABLE": "Service unavailable",
    "INTERNAL_ERROR": "Unexpected error",
    "SETUP_REQUIRED": "Complete setup first",
    "invalidResponse": "Invalid server response",
    "invalidForm": "Correct the form values"
  }
} as const

export default translations
