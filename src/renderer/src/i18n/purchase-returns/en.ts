// src/renderer/src/i18n/purchase-returns/en.ts
const translations = {
  "title": "Purchase returns",
  "subtitle": "Return purchased goods to suppliers",
  "selectBranch": "Select branch",
  "navigation": "Purchase return navigation",
  "sections": {
    "returns": "Purchase returns",
    "detail": "Return details",
    "lifecycle": "Return workflow",
    "readiness": "Stock and credit",
    "integrity": "Document integrity",
    "credit": "Financial credit"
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
    "CANCEL_DRAFT": "Cancel draft",
    "checkStock": "Check stock",
    "checkCredit": "Check supplier credit",
    "checkIntegrity": "Check integrity",
    "postCredit": "Post supplier credit",
    "search": "Search",
    "retry": "Retry same request"
  },
  "fields": {
    "status": "Status",
    "returnCode": "Return code",
    "invoiceId": "Original purchase invoice",
    "invoiceLineId": "Original invoice line",
    "reason": "Return reason",
    "description": "Description",
    "lines": "Lines",
    "line": "Line",
    "returnQuantity": "Return quantity",
    "lineReason": "Line reason",
    "cancellationReason": "Cancellation reason code",
    "stockReady": "Stock ready",
    "integrityResult": "Integrity passed",
    "payableReady": "PAYABLE account ready",
    "payableUnavailable": "PAYABLE account unavailable",
    "postedTotals": "Filtered stock-posted returns, not financial credits"
  },
  "pagination": {
    "label": "Purchase return pages"
  },
  "filters": {
    "all": "All statuses",
    "search": "Search return, invoice or supplier"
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
    "scaledQuantity": "Enter quantities using the precision permitted for the original invoice unit. No implicit rounding or conversion.",
    "approvalRequired": "Approval and stock posting require valid server-side permissions and verified online approval.",
    "confirmStockIssue": "I confirm that returned goods will be issued from inventory.",
    "creditDisabled": "Financial posting is unavailable until the displayed requirements are satisfied.",
    "auditLinkScope": "Checks audit references and predecessor links, not full cryptographic chain reconstruction.",
    "sourceInvoiceGate": "Select an eligible posted purchase invoice.",
    "permissionRequired": "You do not have permission to access this branch.",
    "yes": "Yes",
    "no": "No",
    "recheckStock": "Stock readiness is advisory and is rechecked during posting.",
    "recheckRequired": "Data changed or the result could not be confirmed. Check again before continuing.",
    "confirmCredit": "I confirm that the supplier has accepted this credit.",
    "creditPosted": "Supplier credit posted",
    "creditPending": "Financial credit not posted",
    "integrityPassed": "Integrity checks passed",
    "integrityFailed": "Integrity issues found",
    "saved": "Saved successfully"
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
    "AUDIT_CHAIN_LINK_MISMATCH": "Audit predecessor link mismatch",
    "FINANCIAL_CREDIT_INVALID": "Financial credit is invalid"
  },
  "blockers": {
    "RETURN_NOT_POSTED": "Return has not been posted",
    "SOURCE_INVOICE_NOT_POSTED": "Source invoice has not been posted",
    "RETURN_STOCK_LEDGER_MISMATCH": "Return stock ledger does not match",
    "PAYABLE_ACCOUNT_UNAVAILABLE": "Supplier payable account unavailable",
    "SOURCE_INVOICE_JOURNAL_UNVERIFIED": "Original invoice journal unverified",
    "ACCOUNTING_MODULE_PENDING": "Accounting module is pending",
    "RETURN_EVIDENCE_INVALID": "Return evidence is invalid",
    "ACCOUNTING_NOT_READY": "Accounting settings are not ready",
    "ACCESS_DENIED": "Financial posting permission unavailable",
    "EXISTING_CREDIT_INVALID": "Existing supplier credit evidence is invalid"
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
  },
  "stockIssues": {
    "READY": "Ready",
    "INSUFFICIENT_AVAILABLE": "Insufficient available stock",
    "INVALID_PROJECTION": "Invalid stock balance"
  },
  "creditStatuses": {
    "NOT_POSTED": "Stock not posted",
    "PENDING": "Credit pending",
    "VERIFIED": "Credit verified",
    "INVALID": "Credit invalid"
  }
} as const

export default translations
