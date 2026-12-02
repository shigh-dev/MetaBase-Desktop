// src/renderer/src/i18n/catalog/en.ts

const en = {
  automaticCode: 'Automatic code',
  loadingCode: 'Loading next code...',
  automaticCodeHint:
    'The final code is assigned when you save.',
  brandNamePlaceholder: 'e.g. Samsung',
  categoryNamePlaceholder: 'e.g. Electronics',
  manufacturerPlaceholder: 'e.g. Samsung Electronics',
  descriptionPlaceholder:
    'e.g. Additional information about this record',
  iconKeyPlaceholder: 'e.g. electronics',
  sortOrderPlaceholder: 'e.g. 10',
  invalidDescription:
    'Enter at most 4,000 characters without unsupported control characters.',
  invalidManufacturer:
    'Enter a manufacturer name of at most 160 characters.',
  invalidSortOrder:
    'Enter an integer between -100,000 and 100,000.',
  invalidIconKey:
    'Enter an icon key of at most 80 characters.',

  title: 'Catalog management',
  subtitle: 'Manage categories, brands and units of measure',

  navigation: 'Catalog',
  foundations: 'Catalog foundations',

  categories: 'Categories',
  brands: 'Brands',
  brandsUnavailable: 'This feature is not yet available in Afghanistan’s markets.',
  units: 'Units of measure',

  categoriesDescription:
    'Manage product categories and their hierarchy.',
  brandsDescription:
    'Manage product brands and manufacturer information.',
  unitsDescription:
    'Manage units of measure and quantity specifications.',

  search: 'Search',
  searchPlaceholder: 'Search by name or code...',
  clearSearch: 'Clear search',
  filter: 'Filter',
  refresh: 'Refresh',

  status: 'Status',
  allStatuses: 'All statuses',
  active: 'Active',
  inactive: 'Inactive',
  archived: 'Archived',

  allDimensions: 'All dimensions',
  allSystems: 'All systems',

  code: 'Code',
  name: 'Name',
  description: 'Description',
  slug: 'URL slug',
  parentCategory: 'Parent category',
  rootCategory: 'Root category',
  hierarchy: 'Category hierarchy',
  depth: 'Depth',
  sortOrder: 'Sort order',
  featured: 'Featured',
  iconKey: 'Icon key',

  manufacturerName: 'Manufacturer name',
  websiteUrl: 'Website URL',
  countryCode: 'Country code',

  pluralName: 'Plural name',
  shortName: 'Short name',
  symbol: 'Unit symbol',
  dimension: 'Dimension',
  unitSystem: 'Measurement system',
  allowsFractionalQuantity: 'Allow fractional quantities',
  quantityScale: 'Decimal precision',
  isStandard: 'Standard unit',
  isSystemProtected: 'System protected',
  readOnly: 'Read-only',

  count: 'Count',
  mass: 'Mass / weight',
  length: 'Length',
  area: 'Area',
  volume: 'Volume',
  time: 'Time',
  other: 'Other',

  metric: 'Metric',
  imperial: 'Imperial',
  custom: 'Custom',

  childCount: 'Child categories',
  productCount: 'Products',
  createdAt: 'Created at',
  updatedAt: 'Last updated',
  version: 'Version',

  add: 'Create new',
  addCategory: 'Create category',
  addBrand: 'Create brand',
  addUnit: 'Create unit',
  editCategory: 'Edit category',
  editBrand: 'Edit brand',
  editUnit: 'Edit unit',

  actions: 'Actions',
  edit: 'Edit',
  view: 'View',
  save: 'Save',
  saving: 'Saving...',
  cancel: 'Cancel',
  close: 'Close',
  confirm: 'Confirm',

  activate: 'Activate',
  deactivate: 'Deactivate',
  archive: 'Archive',
  changeStatus: 'Change status',

  confirmActivate:
    'Are you sure you want to activate this item?',
  confirmDeactivate:
    'Are you sure you want to deactivate this item?',
  confirmArchive:
    'This item will be archived. Do you want to continue?',

  archivedCannotEdit:
    'Archived records cannot be edited.',
  protectedCannotEdit:
    'This record is protected by the system.',
  globalUnitInfo:
    'Shared standard units are read-only and cannot be modified.',
  productUnitInfo:
    'Product-specific units and conversions are configured in product management.',

  required: 'This field is required.',
  invalidCode:
    'The code must begin with an uppercase Latin letter and contain only uppercase letters, digits, hyphens or underscores.',
  invalidName:
    'The name must contain at least two characters.',
  invalidSlug:
    'The slug must contain lowercase Latin letters, digits and hyphens.',
  invalidWebsite:
    'Enter a valid HTTPS URL.',
  invalidQuantityScale:
    'Decimal precision must be between 0 and 12.',
  invalidParent:
    'Select a valid parent category.',

  loading: 'Loading records...',
  empty: 'No records found.',
  emptyDescription:
    'Create a new item or change the search filters.',
  loadingError: 'Unable to load records.',
  saveError: 'Unable to save the record.',
  saved: 'Record saved successfully.',
  statusChanged: 'Status updated successfully.',
  retry: 'Retry',
  noPermission:
    'You do not have permission to perform this action.',

  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageOf: 'Page {{page}} of {{pages}}',
  showing:
    'Showing {{from}}–{{to}} of {{total}} records',

  yes: 'Yes',
  no: 'No',

  errors: {
    invalidRequest: 'The submitted data is invalid.',
    duplicate: 'This code or identifier already exists.',
    conflict:
      'This record has changed. Reload the latest version and try again.',
    accessDenied: 'Access to this operation is denied.',
    categoryNotFound: 'Category not found.',
    categoryLocked:
      'The category is protected, archived or has changed.',
    parentInactive:
      'The parent category must be active.',
    categoryCycle:
      'The move would create a hierarchy cycle or exceed the allowed depth.',
    categoryDepth:
      'The category exceeds the maximum hierarchy depth.',
    categoryTreeConflict:
      'The category hierarchy is inconsistent or has changed.',
    categoryInUse:
      'The category has child categories or linked products.',
    brandNotFound: 'Brand not found.',
    brandLocked:
      'The brand is protected, archived or has changed.',
    brandInUse:
      'The brand is referenced by products.',
    unitNotFound: 'Unit not found.',
    unitReadOnly:
      'The unit is system-managed, standard, archived or outside the tenant’s ownership.',
    unitInUse:
      'The unit is referenced by products or business documents.',
    globalCodeReserved:
      'This code is reserved for a shared standard unit.',
    unknown:
      'The operation failed. Reload the data and try again.'
  }
}

export default en