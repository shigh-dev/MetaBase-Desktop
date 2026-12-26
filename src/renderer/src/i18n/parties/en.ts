// src/renderer/src/i18n/parties/en.ts

export default {
  "invoiceAnalytics": {
    "partyAnalytics": "Customer analytics",
    "labor": "Labor fees",
    "laborInvoices": "Invoices with labor",
    "salesLabor": "Sales labor income",
    "purchaseLabor": "Purchase labor expense",
    "scope": "Accessible local branches",
    "invoices": "invoices",
    "invoice": "Invoice",
    "date": "Date",
    "branch": "Branch",
    "party": "Customer / supplier",
    "items": "Item lines",
    "goods": "Goods incl. tax",
    "total": "Invoice total",
    "settled": "Paid / received",
    "returned": "Return credit",
    "refunded": "Refunded",
    "outstanding": "Outstanding",
    "credit": "Customer / supplier credit",
    "sale": "Sale",
    "purchase": "Purchase",
    "unverified": "Settlement could not be verified; shown as —, not zero.",
    "empty": "No matching posted invoices.",
    "itemsCount": "Invoices",
    "previous": "Previous",
    "next": "Next",
    "type": "Invoice type",
    "all": "All",
    "search": "Search invoice or party",
    "searchAction": "Search",
    "close": "Close",
    "loading": "Loading…",
    "error": "Data unavailable or access not granted.",
    "retry": "Retry",
    "statement": "Account statement",
    "TODAY": "Today",
    "THIS_WEEK": "This week",
    "THIS_MONTH": "This month",
    "THIS_YEAR": "This year",
    "from": "From",
    "to": "To",
    "apply": "Apply",
    "receivables": "Current receivables",
    "payables": "Current payables",
    "salesTotal": "Sales invoices",
    "purchasesTotal": "Purchase invoices",
    "received": "Received in period",
    "paid": "Paid in period",
    "salesReturns": "Sales return credits",
    "purchaseReturns": "Purchase return credits",
    "currentBalanceNote": "Current balances are not limited to the selected dates. Invoice settlement reflects the current verified position.",
    "history": "Invoice history"
  },
  opening: {
    "statement": "Statement",
    "documents": "Paper documents",
    "date": "Date",
    "document": "Document",
    "debit": "Debit",
    "credit": "Credit",
    "balance": "Balance",
    "sources": {"PARTY_OPENING": "Opening balance", "SALES_INVOICE": "Sale", "PURCHASE_INVOICE": "Purchase", "SALES_RETURN": "Sales return", "PURCHASE_RETURN": "Purchase return", "PAYMENT": "Payment", "REFUND": "Refund"},
    "title": "Opening balances",
    "financial": "Branch account activity",
    "add": "Line",
    "remove": "Remove line",
    "RECEIVABLE": "Party owes us",
    "PAYABLE": "We owe the party",
    "currency": "Currency",
    "amount": "Amount",
    "paperDate": "Paper record date",
    "reference": "Document / book page",
    "description": "Reason and details",
    "noRate": "Rate unavailable",
    "required": "Complete all fields and use a valid amount. A configured rate is required for foreign currency.",
    "empty": "No opening document recorded.",
    "status": "Status",
    "correction": "Correction document",
    "corrected": "Corrected",
    "posted": "Posted",
    "correct": "Correct opening balance",
    "reason": "Correction reason",
    "confirmCorrection": "Post reversing document",
    "accountSettings": "Account settings"
  },
  
  title: 'Parties',
  subtitle: 'Maintain customer and supplier identities with controlled access and a clear activity status.',
  sections: {
    analytics: "Customer analytics",
    list: 'Party directory',
    details: 'Party details',
    editor: 'Party editor',
    filters: 'Search and filters',
    actions: 'Actions',
    sensitive: 'Restricted information',
    contacts: 'Contacts',
    addresses: 'Addresses',
    roles: 'Customer and supplier roles',
    relationships: 'Relationships',
    accounts: 'Party accounts',
    creditTerms: 'Credit terms',
    lifecycle: 'Verification and lifecycle'
  },
  actions: {
    new: 'New party',
    edit: 'Edit',
    save: 'Save changes',
    saving: 'Saving…',
    cancel: 'Cancel',
    close: 'Close',
    view: 'View details',
    search: 'Search',
    clear: 'Clear filters',
    refresh: 'Refresh',
    refreshDetails: 'Refresh details',
    previous: 'Previous',
    next: 'Next',
    changeStatus: 'Change status',
    apply: 'Apply',
    add: 'Add',
    remove: 'Remove'
  },
  fields: {
    code: 'Party code',
    type: 'Party type',
    status: 'Status',
    version: 'Version',
    verificationStatus: 'Verification',
    privacyLevel: 'Privacy level',
    isSensitive: 'Mark this record as sensitive',
    displayName: 'Display name',
    legalName: 'Legal name',
    tradingName: 'Trading name',
    shortName: 'Short name',
    firstName: 'First name',
    middleName: 'Middle name',
    lastName: 'Last name',
    preferredName: 'Preferred name',
    organizationRegistrationNumber: 'Registration number',
    taxIdentificationNumber: 'Tax identification number',
    organizationType: 'Organization type',
    countryCode: 'Country code',
    preferredLocale: 'Preferred language',
    preferredCurrencyCode: 'Preferred currency',
    description: 'Description',
    internalNotes: 'Internal notes',
    externalReference: 'External reference',
    address: 'Address',
    contact: 'Contact',
    currency: 'Currency',
    creditLimit: 'Credit limit',
    effectiveFrom: 'Effective from',
    effectiveUntil: 'Effective until'
  },
  types: {
    ALL: 'All types',
    PERSON: 'Individual',
    ORGANIZATION: 'Organization'
  },
  statuses: {
    ALL: 'All statuses',
    DRAFT: 'Draft',
    ACTIVE: 'Active',
    ON_HOLD: 'On hold',
    BLOCKED: 'Blocked',
    INACTIVE: 'Inactive',
    MERGED: 'Merged',
    ARCHIVED: 'Archived'
  },
  verification: {
    UNVERIFIED: 'Unverified',
    PENDING: 'Pending',
    VERIFIED: 'Verified',
    REJECTED: 'Rejected',
    EXPIRED: 'Expired'
  },
  privacy: {
    TENANT: 'Tenant-wide',
    RESTRICTED: 'Restricted',
    CONFIDENTIAL: 'Confidential'
  },
  messages: {
    created: 'Party created successfully.',
    saved: 'Party changes saved.',
    statusChanged: 'Party status updated.',
    noChanges: 'There are no changes to save.',
    loading: 'Loading parties…',
    empty: 'No parties match the current filters.',
    searchPlaceholder: 'Search by code or name',
    selectStatus: 'Select the new status',
    confirmStatus: 'Change the status of this party?',
    restrictedDetails: 'Some details are hidden because your role does not have sensitive-data access.',
    sensitiveGuidance: 'Sensitive fields require additional permission. They are not included in ordinary edits.'
  },
  pagination: {
    total: '{{count}} parties',
    page: 'Page {{page}} of {{total}}'
  },
  contacts: {
    fields: {
      contactType: 'Contact type',
      value: 'Contact value',
      label: 'Label',
      contactPersonName: 'Contact person',
      department: 'Department',
      extensionNumber: 'Extension',
      privacyLevel: 'Privacy level',
      sortOrder: 'Display order',
      status: 'Contact status',
      isPrimary: 'Primary for this type',
      isPreferred: 'Preferred contact',
      isBillingContact: 'Billing contact',
      isSalesContact: 'Sales contact',
      isPurchasingContact: 'Purchasing contact'
    },
    types: {
      EMAIL: 'Email',
      PHONE: 'Phone',
      MOBILE: 'Mobile',
      WHATSAPP: 'WhatsApp',
      TELEGRAM: 'Telegram',
      FAX: 'Fax',
      WEBSITE: 'Website',
      OTHER: 'Other'
    },
    statuses: {
      ALL: 'All statuses',
      ACTIVE: 'Active',
      INACTIVE: 'Inactive',
      ARCHIVED: 'Archived'
    },
    verification: {
      UNVERIFIED: 'Not verified',
      PENDING: 'Verification pending',
      VERIFIED: 'Verified',
      REVOKED: 'Verification revoked'
    },
    actions: {
      new: 'Add contact',
      edit: 'Edit contact',
      save: 'Save contact',
      saving: 'Saving…',
      deactivate: 'Deactivate',
      activate: 'Activate',
      archive: 'Archive'
    },
    messages: {
      normalization: 'Email, phone numbers, and other contact values are checked and normalized before saving.',
      noChanges: 'There are no changes to save.',
      updated: 'Contact updated.',
      created: 'Contact added.',
      statusChanged: 'Contact status updated.',
      confirmStatus: 'Change this contact to {{status}}?',
      total: '{{count}} contacts',
      loading: 'Loading contacts…',
      empty: 'No contacts match the current filter.'
    }
  },
  addresses: {
    fields: {
      addressType: 'Address type', status: 'Address status', label: 'Label',
      recipientName: 'Recipient name', organizationName: 'Organization name',
      contactPersonName: 'Contact person', contactPhone: 'Contact phone',
      addressLine1: 'Address line 1', addressLine2: 'Address line 2',
      landmark: 'Landmark', district: 'District', city: 'City',
      province: 'Province', stateOrRegion: 'State or region', postalCode: 'Postal code',
      countryCode: 'Country code', latitudeE7: 'Latitude × 10⁷',
      longitudeE7: 'Longitude × 10⁷', deliveryInstructions: 'Delivery instructions',
      internalNotes: 'Internal notes', isPrimary: 'Primary address',
      isDefaultBilling: 'Default billing address',
      isDefaultShipping: 'Default shipping address',
      privacyLevel: 'Privacy level', sortOrder: 'Display order'
    },
    types: {
      REGISTERED: 'Registered', HOME: 'Home', OFFICE: 'Office',
      BILLING: 'Billing', SHIPPING: 'Shipping', DELIVERY: 'Delivery',
      PICKUP: 'Pickup', WAREHOUSE: 'Warehouse', OTHER: 'Other'
    },
    statuses: { ALL: 'All statuses', ACTIVE: 'Active', INACTIVE: 'Inactive', ARCHIVED: 'Archived' },
    actions: {
      new: 'Add address', edit: 'Edit address', save: 'Save address',
      saving: 'Saving…', deactivate: 'Deactivate', activate: 'Activate', archive: 'Archive'
    },
    messages: {
      noChanges: 'There are no changes to save.', created: 'Address added.',
      updated: 'Address updated.', statusChanged: 'Address status updated.',
      confirmStatus: 'Change this address to {{status}}?', total: '{{count}} addresses',
      loading: 'Loading addresses…', empty: 'No addresses match the selected filter.',
      coordinates: 'Coordinates are optional. Enter both as integer degrees multiplied by 10,000,000.',
      verified: 'Verified address'
    }
  },
  roles: {
    fields: {
      roleType: 'Business role', roleCode: 'Role code', description: 'Description',
      internalNotes: 'Internal notes', isPreferred: 'Preferred role',
      status: 'Role status', version: 'Version'
    },
    types: { CUSTOMER: 'Customer', SUPPLIER: 'Supplier' },
    statuses: {
      ALL: 'All statuses', ACTIVE: 'Active', SUSPENDED: 'Suspended',
      INACTIVE: 'Inactive', ARCHIVED: 'Archived'
    },
    actions: {
      add: 'Assign business role', edit: 'Edit role', save: 'Save role', saving: 'Saving…',
      to: { ACTIVE: 'Activate', SUSPENDED: 'Suspend', INACTIVE: 'Deactivate', ARCHIVED: 'Archive' }
    },
    messages: {
      uniqueness: 'One customer role and one supplier role are permitted per party. Archived roles remain reserved.',
      created: 'Business role assigned.', updated: 'Business role updated.',
      statusChanged: 'Business role status updated.', noChanges: 'No changes to save.',
      confirmStatus: 'Change this role to {{status}}?',
      protected: 'This system-protected role cannot be changed.',
      total: '{{count}} roles', loading: 'Loading business roles…',
      empty: 'No roles match the selected filter.'
    }
  },
  relationships: {
    fields: {
      relationshipType: "Relationship type",
      relationshipCode: "Relationship code",
      targetParty: "Related party",
      description: "Description",
      validFrom: "Valid from",
      validUntil: "Valid until",
      direction: "Direction",
      status: "Status",
      internalNotes: "Internal notes",
      sourceReference: "Source reference",
      supportingDocumentReference: "Supporting document reference"
    },
    directions: {
      ALL: "Both directions",
      OUTGOING: "Outgoing",
      INCOMING: "Incoming"
    },
    types: {
      PARENT_ORGANIZATION: "Parent organization",
      SUBSIDIARY: "Subsidiary",
      AFFILIATE: "Affiliate",
      GROUP_MEMBER: "Group member",
      GUARANTOR: "Guarantor",
      GUARANTEED_BY: "Guaranteed by",
      REPRESENTATIVE: "Representative",
      REPRESENTED_BY: "Represented by",
      REFERRAL: "Referral",
      RELATED_PARTY: "Related party",
      OTHER: "Other"
    },
    statuses: {
      ALL: "All statuses",
      ACTIVE: "Active",
      SUSPENDED: "Suspended",
      ENDED: "Ended",
      REVOKED: "Revoked"
    },
    actions: {
      add: "Add relationship",
      edit: "Edit relationship",
      save: "Save relationship",
      saving: "Saving…",
      to: {
        ACTIVE: "Reactivate",
        SUSPENDED: "Suspend",
        ENDED: "End",
        REVOKED: "Revoke"
      }
    },
    messages: {
      guidance: "Link two active parties within this organization. Ended and revoked relationships remain in history.",
      searchTargets: "Search active parties by name or code",
      searching: "Searching parties…",
      noTargets: "No matching active parties found.",
      selectTarget: "Choose a related party from the search results.",
      created: "Relationship added.",
      updated: "Relationship updated.",
      statusChanged: "Relationship status updated.",
      noChanges: "There are no changes to save.",
      confirmStatus: "Change this relationship to {{status}}?",
      connects: "is linked to",
      verified: "Verified relationship",
      total: "{{count}} relationships",
      loading: "Loading relationships…",
      empty: "No relationships match this filter."
    }
  },
  accounts: {
    fields: {
      legalEntityId: 'Legal entity ID', accountCode: 'Account code', accountType: 'Account type',
      currencyCode: 'Currency code', status: 'Account status', name: 'Account name',
      description: 'Description', internalNotes: 'Restricted internal notes',
      openingBalanceMinor: 'Opening amount (minor units)',
      allowPartialSettlement: 'Allow partial settlement', allowOverpayment: 'Allow overpayment',
      requireCreditApproval: 'Require credit approval'
    },
    types: { ALL: 'All types', RECEIVABLE: 'Receivable (customer)', PAYABLE: 'Payable (supplier)' },
    statuses: {
      ALL: 'All statuses', ACTIVE: 'Active', ON_HOLD: 'On hold', SUSPENDED: 'Suspended',
      CLOSED: 'Closed', ARCHIVED: 'Archived'
    },
    actions: {
      add: 'Create account', edit: 'Edit account', save: 'Save account', saving: 'Saving…',
      to: { ACTIVE: 'Reactivate', ON_HOLD: 'Put on hold', SUSPENDED: 'Suspend' }
    },
    messages: {
      guidance: 'Accounts are separated by legal entity, currency and receivable/payable type. Opening amounts are zero until the accounting workflow is implemented. This is not a live account balance. Closing and archiving await ledger safeguards.',
      restricted: 'Financial account details require permission to view sensitive Party information.',
      selectEntity: 'Select an available legal entity. If none is listed, configure your workspace access first.',
      created: 'Account created.', updated: 'Account details updated.',
      statusChanged: 'Account status updated.', noChanges: 'No account changes to save.',
      confirmStatus: 'Change this account to {{status}}?',
      loading: 'Loading accounts…', empty: 'No accounts match this filter.',
      total: '{{count}} accounts'
    }
  },
  creditTerms: {
    fields: {
      account: 'Linked receivable/payable account', termCode: 'Credit term code',
      name: 'Term name', description: 'Description', dueRule: 'Due date rule',
      paymentDueDays: 'Payment due days', gracePeriodDays: 'Grace period (days)',
      fixedDueDayOfMonth: 'Day of month (1–31)',
      creditLimitMinor: 'Credit limit (minor currency units)',
      maximumOverdueMinor: 'Maximum overdue (minor units)',
      maximumOverdueDays: 'Maximum overdue days',
      allowPartialPayment: 'Allow partial payment', allowEarlyPayment: 'Allow early payment',
      allowOverLimitWithApproval: 'Allow over-limit with approval',
      requireApprovalForNewCredit: 'Require approval for new credit',
      effectiveFrom: 'Valid from (UTC date)', effectiveUntil: 'Valid until (exclusive UTC date)',
      internalNotes: 'Restricted internal notes', status: 'Term status'
    },
    dueRules: {
      INVOICE_DATE: 'From invoice date', END_OF_MONTH: 'End of month',
      FIXED_DAY_OF_MONTH: 'Fixed day of month'
    },
    statuses: {
      ALL: 'All statuses', DRAFT: 'Draft', ACTIVE: 'Active',
      SUSPENDED: 'Suspended', EXPIRED: 'Expired',
      REVOKED: 'Revoked', ARCHIVED: 'Archived'
    },
    actions: {
      add: 'Create credit terms', edit: 'Edit draft/paused terms',
      viewDetails: 'Details', hideDetails: 'Hide details',
      save: 'Save terms', saving: 'Saving…',
      to: {
        ACTIVE: 'Activate', SUSPENDED: 'Suspend', EXPIRED: 'Mark expired',
        REVOKED: 'Revoke', ARCHIVED: 'Archive'
      }
    },
    values: { yes: 'Yes', no: 'No' },
    messages: {
      guidance: 'Credit conditions are linked to one account and one currency. Amounts are minor units, not formatted balances. No credit usage, settlement, posting or automatic due-date calculation is performed here. Approval-requiring terms stay drafts until a real approval workflow exists.',
      restricted: 'Viewing and managing credit terms requires sensitive Party access.',
      noAccounts: 'No Party accounts available',
      created: 'Credit terms created as draft.', updated: 'Credit terms updated.',
      statusChanged: 'Credit term status changed.', noChanges: 'Nothing changed.',
      approvalRequired: 'Activation requires a real approval workflow or an active account without approval requirements.',
      confirmStatus: 'Change these credit terms to {{status}}?',
      empty: 'No credit terms match this account and filter.',
      loading: 'Loading credit terms…', total: '{{count}} credit terms'
    }
  },
  lifecycle: {
    fields: {
        reference: "Verification evidence / case reference",
        referencePlaceholder: "CASE-2026-001",
        expiresAt: "Verification expiry (UTC)",
        mergedInto: "Merged into Party ID",
        targetSearch: "Search destination parties",
        target: "Destination Party",
        reasonCode: "Merge reason code",
      },
    sections: {
        verification: "Manual verification",
        retirement: "Archive and dependency protection",
        merge: "Merge an unused duplicate",
      },
    actions: {
        request: "Request review",
        verify: "Confirm reviewed",
        reject: "Reject review",
        expire: "Mark expired",
        archive: "Archive unused Party",
        merge: "Merge duplicate into destination",
      },
    messages: {
        restricted: "Sensitive-information access is required for lifecycle details.",
        loading: "Checking verification and dependencies…",
        saved: "Lifecycle change saved.",
        manualReview: "Verification is a privileged manual attestation. Review supporting evidence outside the application before confirming; a reference alone is not independent verification.",
        referenceRequired: "Enter a valid case or evidence reference (4–120 permitted characters).",
        confirmVerification: "Confirm this verification action?",
        guardExplanation: "Archiving or merging is allowed only for an inactive or draft Party with no associated records or incoming merges. No financial, relational or contact data is transferred.",
        blockedBy: "This Party has references that prevent archival or merging:",
        mergeGuidance: "Only an unused duplicate can be merged, and only into an active, unprotected Party of the same type. Both records require their current version.",
        selectTarget: "Choose an active destination Party",
        targetRequired: "Select a valid destination and merge reason.",
        confirmArchive: "Archive this unused Party? This cannot be undone here.",
        confirmMerge: "Merge this unused Party into {{target}}? The duplicate will become read-only and no related records will be moved.",
      },
    dependencies: {
        contacts: "Contacts",
        addresses: "Addresses",
        roles: "Customer/supplier roles",
        outgoingRelationships: "Outgoing relationships",
        incomingRelationships: "Incoming relationships",
        accounts: "Accounts",
        creditTerms: "Credit terms",
        salesOrders: "Sales orders",
        salesInvoices: "Sales invoices",
        salesReturns: "Sales returns",
        deliveryNotes: "Delivery notes",
        purchaseOrders: "Purchase orders",
        purchaseInvoices: "Purchase invoices",
        purchaseReturns: "Purchase returns",
        payments: "Payments",
        refunds: "Refunds",
        expenses: "Expenses",
        mergedParties: "Parties already merged into this record",
      },
  },
  errors: {
    invalidFields: 'Check the entered values and try again.',
    notFound: 'This party is not available or you do not have access to it.',
    INVALID_REQUEST: 'The requested party or operation is not available.',
    METHOD_NOT_FOUND: 'The Parties service is not installed or available.',
    INVALID_PAYLOAD: 'Some entered values are invalid. Check the form before retrying.',
    ACCESS_DENIED: 'You do not have permission for this operation.',
    AUTH_REQUIRED: 'Your session has expired. Sign in again.',
    SETUP_REQUIRED: 'Application setup is required.',
    CONFLICT: 'The record or a unique value conflicts with existing data. Refresh before retrying.',
    RATE_LIMITED: 'Too many requests. Try again shortly.',
    BUSY: 'The service is busy or a concurrent operation is in progress. Try again.',
    UNAVAILABLE: 'The service is currently unavailable.',
    INTERNAL_ERROR: 'The operation could not be completed.'
  }
} as const
