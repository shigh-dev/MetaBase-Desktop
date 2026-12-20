// src/renderer/src/i18n/inventory/en.ts
const en = {
  openingFinancialPolicy: "Saving records actual opening costs. Eligible sole-owner posting initializes empty accounting setup and posts a balanced opening journal.",
  openingUnitCost: "Actual cost per unit",
  openingExchangeRate: "Exchange rate",
  openingEquivalent: "Total equivalent",
  openingCurrencyLoading: "Loading currencies…",
  openingCurrencyRetry: "Retry",
  openingCostCurrency: "Cost currency",
  title: 'Inventory',
  subtitle: 'Stock, movements, counts and transfers',
  navigation: 'Inventory',
  sections: {
    movements: 'Stock movements',
    balances: 'Stock balances',
    tracking: 'Lot & serial tracking',
    lots: 'Lots',
    serials: 'Serial numbers',
    holds: 'Reserved stock',
    reservations: 'Reservations',
    allocations: 'Allocations',
    counts: 'Stock counts',
    adjustments: 'Stock adjustments',
    countsAndAdjustments: 'Counts and adjustments',
    countLines: 'Count lines',
    transfers: 'Stock transfers',
    transferLines: 'Transfer lines',
    integrity: 'Inventory integrity'
  },
  actions: {
    refresh: 'Refresh',
    view: 'View',
    viewLines: 'View lines',
    createCount: 'New count',
    createTransfer: 'New transfer',
    previous: 'Previous',
    next: 'Next',
    cancel: 'Cancel',
    close: 'Close',
    startCount: 'Start count',
    submitCount: 'Submit count',
    approveCount: 'Approve count',
    postCount: 'Post count',
    measure: 'Record measurement',
    review: 'Review variance',
    acceptVariance: 'Accept variance',
    rejectVariance: 'Reject variance',
    checkIntegrity: 'Check integrity'
  },
  forms: {
    createCount: 'Create stock count',
    createTransfer: 'Create stock transfer',
    countWorkflow: 'Stock count workflow',
    transferWorkflow: 'Transfer workflow',
    confirmAction: 'I have reviewed the details and confirm this operation.'
  },
  fields: {
    status: 'Status',
    code: 'Code',
    identifier: 'Identifier',
    product: 'Product',
    productId: 'Product ID',
    variantId: 'Variant ID',
    unitId: 'Unit ID',
    type: 'Type',
    source: 'Source',
    quantity: 'Quantity',
    quantityScaled: 'Quantity (scaled integer)',
    quantityScale: 'Quantity scale',
    date: 'Date',
    onHand: 'On hand',
    reserved: 'Reserved',
    available: 'Available',
    events: 'Movements',
    actions: 'Actions',
    lot: 'Lot / quality',
    fulfilled: 'Fulfilled',
    lines: 'Lines',
    expected: 'Expected',
    counted: 'Counted',
    variance: 'Variance',
    countedQuantityScaled: 'Counted quantity (scaled integer)',
    countLine: 'Count line',
    version: 'Version',
    reasonCode: 'Reason code',
    reviewOutcome: 'Review decision',
    lineKey: 'Line key',
    transferLine: 'Transfer line',
    shipmentId: 'Posted shipment ID',
    entryKey: 'Shipment / receipt line key',
    locationOptional: 'Storage location ID (optional)',
    binOptional: 'Storage bin ID (optional)',
    lotOptional: 'Lot ID (optional)',
    destinationBranch: 'Destination branch ID',
    destinationWarehouse: 'Destination warehouse ID',
    description: 'Description',
    blindCount: 'Blind count',
    direction: 'Direction',
    requested: 'Requested',
    shipped: 'Shipped',
    received: 'Received',
    balancesChecked: 'Balances checked',
    ledgerEventsChecked: 'Ledger events checked',
    transferEventsChecked: 'Transfer events checked',
    serialsChecked: 'Serials checked',
    issue: 'Issue',
    resource: 'Resource',
    quantityStep: 'Quantity step',
    shipmentReference: 'Shipment reference',
    action: 'Operation',
    quality: 'Quality',
    verification: 'Verification',
    expiryDate: 'Expiry date',
    lotId: 'Lot ID',
    released: 'Released',
    checkedAt: 'Checked at'
  },
  filters: {
    movementType: 'Movement type',
    status: 'Status'
  },
  values: {
    all: 'All',
    inbound: 'Inbound',
    outbound: 'Outbound'
  },
  placeholders: {
    productUuid: 'Product UUID (optional)',
    uuid: 'UUID',
    optionalUuid: 'Optional UUID',
    selectLine: 'Select a line',
    scaledQuantity: 'Enter a scaled integer, e.g. 1250000'
  },
  pagination: {
    total: 'Total: {{total}}'
  },
  messages: {
    selectWarehouse: 'Select a warehouse you are authorized to access.',
    empty: 'No records found.',
    loading: 'Loading…',
    saving: 'Saving…',
    checking: 'Checking…',
    noIssues: 'No issues found within the scanned scope.',
    recalled: 'Recall affected',
    incompleteWarning:
      'This scan was incomplete. Do not treat it as proof of consistency.',
    noActions: 'No actions available for the current status.',
    countSnapshotHelp:
      'Starting a count freezes a warehouse-specific ledger and balance snapshot. Opening counts without existing balances are unavailable.',
    countApprovalHelp:
      'Approvals must exist in the approval system. Approving yourself or reusing an applied approval is prohibited.',
    scaledQuantityHelp:
      'Enter the integer quantity at scale {{scale}} (for example, 1500000 means 1.5 when scale is 6).',
    transferBothBranches:
      'Creating a transfer requires authority for both source and destination branches.',
    shipmentReferenceHelp:
      'Shipping and receiving require real document IDs and approved source records. Enter a posted shipment UUID for receipt; no shipment lookup RPC is currently available.',
    integrityReady:
      'Run a bounded integrity check when needed. No scan runs automatically.',
    integrityStale:
      'Inventory or access changed. Run a new check for an up-to-date result.'
  },
  errors: {
    PRODUCT_OPENING_CURRENCY_INVALID: "The currency, precision or exchange rate is invalid.",
    PRODUCT_OPENING_COST_INVALID: "The cost or converted amount is invalid.",
    PRODUCT_OPENING_PERIOD_REQUIRED: "An open accounting period is required.",
    PRODUCT_OPENING_ACCOUNTS_REQUIRED: "Opening ledger accounts are not ready.",

    INVALID_REQUEST: 'Invalid request.',
    INVALID_PAYLOAD: 'Invalid request payload.',
    ACCESS_DENIED: 'You do not have permission.',
    AUTH_REQUIRED: 'Sign in to continue.',
    CONFLICT: 'The record changed. Refresh and retry.',
    BUSY: 'Another operation is in progress.',
    RATE_LIMITED: 'Too many requests. Try again.',
    LICENSE_UNAVAILABLE: 'Inventory is not enabled by your license.',
    METHOD_NOT_FOUND: 'This RPC is not registered.',
    UNAVAILABLE: 'Service unavailable.',
    INTERNAL_ERROR: 'The operation could not be completed.',
    SETUP_REQUIRED: 'The workspace requires setup.',
    invalidForm: 'Check the identifiers and required form values.',
    invalidResponse: 'Unexpected response from the inventory service.',
    confirmRequired: 'Confirm this operation before continuing.'
  },
  integrityStatuses: {
    OK: 'Complete — no issues found',
    ISSUES: 'Issues detected',
    INCOMPLETE: 'Incomplete scan'
  },
  transferActions: {
    ADD_LINE: 'Add transfer line',
    SUBMIT: 'Submit for approval',
    APPROVE: 'Apply approved decision',
    SHIP: 'Post shipment',
    RECEIVE: 'Post receipt'
  },
  movementTypes: {
    OPENING: 'Opening',
    PURCHASE_RECEIPT: 'Purchase receipt',
    PURCHASE_RETURN_ISSUE: 'Purchase return issue',
    SALES_ISSUE: 'Sales issue',
    SALES_RETURN_RECEIPT: 'Sales return receipt',
    TRANSFER_ISSUE: 'Transfer issue',
    TRANSFER_RECEIPT: 'Transfer receipt',
    ADJUSTMENT_IN: 'Adjustment in',
    ADJUSTMENT_OUT: 'Adjustment out',
    COUNT_GAIN: 'Count gain',
    COUNT_LOSS: 'Count loss',
    MANUAL_RECEIPT: 'Manual receipt',
    MANUAL_ISSUE: 'Manual issue',
    REVERSAL: 'Reversal'
  },
  sourceTypes: {
    OPENING: 'Opening',
    PURCHASE_INVOICE: 'Purchase invoice',
    PURCHASE_RETURN: 'Purchase return',
    SALES_INVOICE: 'Sales invoice',
    SALES_RETURN: 'Sales return',
    GOODS_RECEIPT: 'Goods receipt',
    DELIVERY_NOTE: 'Delivery note',
    STOCK_TRANSFER: 'Stock transfer',
    STOCK_ADJUSTMENT: 'Stock adjustment',
    STOCK_COUNT: 'Stock count',
    MANUAL: 'Manual',
    OTHER: 'Other'
  },
  balanceStatuses: {
    CURRENT: 'Current',
    STALE: 'Stale',
    REBUILDING: 'Rebuilding',
    FAILED: 'Failed'
  },
  lotStatuses: {
    PENDING: 'Pending',
    ACTIVE: 'Active',
    QUARANTINED: 'Quarantined',
    EXPIRED: 'Expired',
    RECALLED: 'Recalled',
    DEPLETED: 'Depleted',
    ARCHIVED: 'Archived'
  },
  qualityStatuses: {
    UNKNOWN: 'Unknown',
    PENDING_INSPECTION: 'Pending inspection',
    RELEASED: 'Released',
    QUARANTINED: 'Quarantined',
    REJECTED: 'Rejected'
  },
  serialStatuses: {
    REGISTERED: 'Registered',
    AVAILABLE: 'Available',
    RESERVED: 'Reserved',
    IN_TRANSIT: 'In transit',
    SOLD: 'Sold',
    RETURNED: 'Returned',
    QUARANTINED: 'Quarantined',
    DAMAGED: 'Damaged',
    LOST: 'Lost',
    SCRAPPED: 'Scrapped',
    ARCHIVED: 'Archived'
  },
  reservationStatuses: {
    PENDING: 'Pending',
    ACTIVE: 'Active',
    PARTIALLY_FULFILLED: 'Partially fulfilled',
    FULFILLED: 'Fulfilled',
    RELEASED: 'Released',
    EXPIRED: 'Expired',
    CANCELLED: 'Cancelled'
  },
  allocationStatuses: {
    PENDING: 'Pending',
    RESERVED: 'Reserved',
    COMMITTED: 'Committed',
    PARTIALLY_FULFILLED: 'Partially fulfilled',
    FULFILLED: 'Fulfilled',
    RELEASED: 'Released',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired'
  },
  countStatuses: {
    DRAFT: 'Draft',
    IN_PROGRESS: 'In progress',
    SUBMITTED: 'Submitted',
    APPROVED: 'Approved',
    POSTED: 'Posted',
    CANCELLED: 'Cancelled'
  },
  countLineStatuses: {
    PENDING: 'Pending',
    COUNTED: 'Counted',
    REVIEW_REQUIRED: 'Needs review',
    ACCEPTED: 'Accepted',
    REJECTED: 'Rejected',
    POSTED: 'Posted'
  },
  countTypes: {
    FULL: 'Full count',
    CYCLE: 'Cycle count',
    SPOT: 'Spot count',
    OPENING: 'Opening',
    RECONCILIATION: 'Reconciliation'
  },
  adjustmentStatuses: {
    DRAFT: 'Draft',
    PENDING_APPROVAL: 'Pending approval',
    APPROVED: 'Approved',
    POSTED: 'Posted',
    REJECTED: 'Rejected',
    CANCELLED: 'Cancelled'
  },
  adjustmentReasons: {
    DAMAGE: 'Damage',
    LOSS: 'Loss',
    FOUND: 'Found',
    SHRINKAGE: 'Shrinkage',
    EXPIRY: 'Expiry',
    CORRECTION: 'Correction',
    OPENING_BALANCE: 'Opening balance',
    COUNT_VARIANCE: 'Count variance',
    OTHER: 'Other'
  },
  transferStatuses: {
    DRAFT: 'Draft',
    PENDING_APPROVAL: 'Pending approval',
    APPROVED: 'Approved',
    PARTIALLY_SHIPPED: 'Partially shipped',
    IN_TRANSIT: 'In transit',
    PARTIALLY_RECEIVED: 'Partially received',
    RECEIVED: 'Received',
    RECONCILED: 'Reconciled',
    REJECTED: 'Rejected',
    CANCELLED: 'Cancelled',
    CLOSED: 'Closed'
  },
  transferTypes: {
    WAREHOUSE: 'Warehouse transfer',
    INTER_BRANCH: 'Inter-branch transfer'
  },
  integrityIssues: {
    LEDGER_TRUNCATED: 'Ledger scan incomplete',
    BALANCES_TRUNCATED: 'Balances scan incomplete',
    TRANSFER_EVENTS_TRUNCATED: 'Transfers scan incomplete',
    SERIALS_TRUNCATED: 'Serials scan incomplete',
    SERIAL_MOVEMENT_MISMATCH: 'Serial movement mismatch',
    BALANCE_MISSING: 'Balance missing',
    BALANCE_WITHOUT_LEDGER: 'Balance without ledger',
    BALANCE_NON_CURRENT: 'Balance not current',
    BALANCE_QUANTITY_MISMATCH: 'Balance quantity mismatch',
    BALANCE_MOVEMENT_COUNT_MISMATCH: 'Movement count mismatch',
    BALANCE_AVAILABLE_MISMATCH: 'Available quantity mismatch',
    BALANCE_NEGATIVE: 'Negative balance',
    BALANCE_RESERVATION_MISMATCH: 'Reservation mismatch',
    TRANSFER_SHIPMENT_WITHOUT_MOVEMENT: 'Shipment missing movement',
    TRANSFER_RECEIPT_WITHOUT_MOVEMENT: 'Receipt missing movement',
    TRANSFER_RECEIPT_EXCEEDS_SHIPMENT: 'Receipt exceeds shipment',
    SERIAL_LOCATION_INCONSISTENT: 'Serial location mismatch',
    SERIAL_STATUS_INCONSISTENT: 'Serial status mismatch',
    AUDIT_CHAIN_INCOMPLETE: 'Audit chain incomplete',
    AUDIT_CHAIN_TAMPERED: 'Audit chain mismatch'
  },
  verification: {
    verified: 'Verified',
    pending: 'Pending verification',
    notRequired: 'Not required'
  },
  integrityResources: {
    STOCK_BALANCE: 'Stock balance',
    STOCK_MOVEMENT: 'Stock movement',
    STOCK_TRANSFER_SHIPMENT: 'Transfer shipment',
    STOCK_TRANSFER_RECEIPT: 'Transfer receipt',
    SERIAL_NUMBER: 'Serial number',
    AUDIT_EVENT: 'Audit event'
  }
} as const

export default en
