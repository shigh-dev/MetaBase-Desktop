// src/renderer/src/i18n/dashboard/en.ts
import type { TranslationDictionary } from '../index'

const en = {
  "header": {
    "title": "Dashboard",
    "lastUpdated": "Last updated: {{time}}"
  },
  "live": {
    "active": "Auto-refresh",
    "updating": "Refreshing",
    "unavailable": "Auto-refresh unavailable"
  },
  "filters": {
    "title": "Filters",
    "period": "Date range",
    "today": "Today",
    "yesterday": "Yesterday",
    "last7Days": "Last 7 days",
    "thisMonth": "This month",
    "thisYear": "This year",
    "custom": "Custom",
    "from": "Start date",
    "to": "End date",
    "branch": "Branch",
    "allBranches": "All authorized branches",
    "activeBranch": "Active branch",
    "apply": "Apply",
    "reset": "Reset to today",
    "invalidRange": "Select a valid range of up to 366 days.",
    "noBranches": "No authorized branch",
    "cancel": "Cancel",
    "editRange": "Edit date range"
  },
  "branches": {
    "title": "Branch analytics",
    "show": "Expand branch analytics",
    "hide": "Collapse branch analytics",
    "description": "Read-only comparison of authorized branches within the active legal entity. All figures use the active branch reporting time zone. Operational scope does not change.",
    "total": "Authorized total",
    "totalNote": "Totals are withheld if any included branch lacks verified data or access for that metric."
  },
  "comparison": {
    "previousPeriod": "Comparison period: {{range}}",
    "partialPeriod": "Current data through {{current}}; previous data through {{previous}}.",
    "change": "Change",
    "noBaseline": "No baseline",
    "unavailable": "No comparison",
    "newCustomers": "New customers vs previous period",
    "vsPrevious": "vs previous period"
  },
  "kpi": {
    "title": "Overview",
    "netSales": "Net sales",
    "netSalesDescription": "Posted sales amounts less posted returns, excluding tax.",
    "grossProfit": "Gross profit",
    "grossProfitDescription": "Net sales less cost of goods sold.",
    "purchases": "Purchases",
    "purchasesDescription": "Posted purchase amounts less posted returns, excluding tax.",
    "cashBalance": "Cash ledger",
    "cashBalanceDescription": "Recorded balance of cash-designated ledger accounts in the active branch; not physically reconciled cash.",
    "totalCustomers": "Customers",
    "totalCustomersDescription": "Unique accessible customers across the tenant, not just the active branch.",
    "activeCustomers": "Active",
    "newCustomers": "New",
    "inventoryValue": "Stock cost",
    "inventoryValueDescription": "Verified weighted-average cost of stock on hand in the active branch; not a reconciled general ledger balance.",
    "receivables": "Receivables",
    "receivablesDescription": "Active-branch party ledger balances owed to us, including openings and opposite-direction credits.",
    "payables": "Payables",
    "payablesDescription": "Active-branch party ledger balances owed by us, including openings and opposite-direction credits.",
    "salesTransactions": "Sales count",
    "salesTransactionsDescription": "Number of finalized sales in the selected period.",
    "currentValue": "Current value",
    "periodTotal": "Selected period total",
    "details": "Metric details"
  },
  "analytics": {
    "title": "Analytics",
    "performance": "Performance",
    "topProducts": "Top products",
    "paymentMethods": "Receipts by method",
    "customerGrowth": "New customers",
    "sales": "Sales",
    "purchases": "Purchases",
    "profit": "Gross profit",
    "date": "Date",
    "noData": "No data for this period",
    "viewTable": "Show data table",
    "topProductsDescription": "Top 5 products by positive net sales amount, separately by currency.",
    "paymentMethodsDescription": "Top 8 methods by posted receipt amount, separately by currency. Not reconciled cash balances.",
    "customerGrowthDescription": "Customers whose current customer role was created in each period, across the authorized tenant.",
    "hideTable": "Hide data table",
    "currency": "Chart currency"
  },
  "alertSettings": {
    "title": "Stock alert settings",
    "description": "Applies to the active branch. The low-stock threshold is measured in each variant’s base unit across registered balances. Expiry uses 24-hour days. Leave a field blank to keep its alert unconfigured.",
    "lowStockUnits": "Low stock (base units)",
    "expiryWarningDays": "Expiry warning (days)",
    "save": "Save",
    "saving": "Saving…",
    "saved": "Settings saved.",
    "error": "Unable to save settings. Check values and access.",
    "conflict": "Settings changed elsewhere. Refresh the dashboard before editing."
  },
  "alerts": {
    "title": "Alerts",
    "outOfStock": "No available stock",
    "lowStock": "Low stock",
    "expired": "Expired lots in stock",
    "expiringSoon": "Expiring soon",
    "overdueReceivables": "Overdue sales invoices",
    "overduePayables": "Overdue purchase invoices",
    "incompleteDocuments": "Draft invoices",
    "pendingApproval": "Invoices awaiting approval",
    "licenseExpiry": "License expiration",
    "count": "{{count}} alert types",
    "currentDescription": "Current branch conditions, independent of selected period.",
    "configurationRequired": "Configuration required",
    "noVerifiedAlerts": "Verified checks clear",
    "restricted": "Some checks are restricted"
  },
  "quickActions": {
    "title": "Quick actions",
    "newSale": "Sales",
    "newPurchase": "Purchases",
    "newProduct": "New product",
    "newCustomer": "Customers",
    "receivePayment": "Receipts",
    "makePayment": "Payments",
    "inventory": "Inventory",
    "payments": "Payments & receipts"
  },
  "activity": {
    "title": "Activity",
    "sale": "Sale",
    "salesReturn": "Sales return",
    "purchase": "Purchase",
    "purchaseReturn": "Purchase return",
    "receipt": "Payment received",
    "payment": "Payment made",
    "customerCreated": "Customer role registered",
    "inventoryMovement": "Inventory movement",
    "noActivity": "No recent activity",
    "scopeDescription": "Latest 10 accessible records in the selected period. Customers are tenant-wide; other records are branch-scoped.",
    "restricted": "Some activity is restricted"
  },
  "states": {
    "loading": "Loading dashboard",
    "errorTitle": "Unable to load data",
    "errorDescription": "Try again to retrieve the latest information.",
    "retry": "Try again",
    "deniedTitle": "Access restricted",
    "deniedDescription": "You do not have permission to view this information.",
    "unavailable": "Unavailable",
    "unverified": "Not verified",
    "stale": "Showing previously loaded data",
    "partial": "Partial data",
    "multipleCurrencies": "Amounts are shown separately by currency."
  },
  "a11y": {
    "kpiGrid": "Business indicator cards",
    "chart": "{{title}} chart",
    "openDetails": "View details: {{name}}",
    "refresh": "Refresh dashboard data",
    "metricInfo": "Information about {{name}}"
  }
} satisfies TranslationDictionary

export default en
