// src/renderer/src/features/products/hooks/useProducts.ts

import { useCallback, useEffect, useRef, useState } from 'react'

import type { Dispatch, SetStateAction } from 'react'

import { PRODUCT_METHODS, isProductId, isProductStatus, isProductVersion, isProductOpeningStockResult, isProductDeletePreview, isDeleteProductResult } from '../../../../../shared/contracts/products'

import type {
  ProductRecord,
  ProductListRequest,
  ProductListResult,
  ProductIdRequest,
  CreateProductRequest,
  CreateProductResult,
  UpdateProductRequest,
  DeleteProductRequest,
  ProductDeletePreviewRequest,
  ProductDeletePreview
} from '../../../../../shared/contracts/products'

import type {
  ProductChildListRequest,
  ProductChildListResult,
  ProductVariantRecord,
  CreateProductVariantRequest,
  UpdateProductVariantRequest,
  ChangeProductVariantStatusRequest,
  ProductBarcodeRecord,
  CreateProductBarcodeRequest,
  UpdateProductBarcodeRequest,
  ChangeProductBarcodeStatusRequest
} from '../../../../../shared/contracts/product-variants'

import type {
  ProductDetailListRequest,
  ProductDetailListResult,
  ProductAttributeListRequest,
  ProductAttributeRecord,
  CreateProductAttributeRequest,
  UpdateProductAttributeRequest,
  ChangeProductAttributeStatusRequest,
  ProductAttributeValueRecord,
  SaveProductAttributeValueRequest,
  ArchiveProductAttributeValueRequest,
  ProductUnitRecord,
  CreateProductUnitRequest,
  UpdateProductUnitRequest,
  ChangeProductUnitStatusRequest,
  ProductConversionRecord,
  CreateProductConversionRequest,
  UpdateProductConversionRequest,
  ChangeProductConversionStatusRequest,
  ProductMediaRecord,
  ProductMediaImportRequest,
  ProductMediaUpdateRequest,
  ProductMediaArchiveRequest,
  ProductMediaReadRequest,
  ProductMediaReadResult
} from '../../../../../shared/contracts/product-details'

export function invokeProductRpc<T>(method: string, payload: unknown): Promise<T> {
  let request = payload

  if (
    method === PRODUCT_METHODS.LIST &&
    typeof payload === 'object' &&
    payload !== null &&
    !Array.isArray(payload)
  ) {
    request = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined))
  }

  return window.api.rpc.invoke<T>(method, request)
}

function matchesProduct(value: unknown, tenantId?: string): value is ProductRecord {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Partial<ProductRecord>
  return isProductId(row.id) && isProductId(row.tenantId) &&
    (tenantId === undefined || row.tenantId === tenantId) &&
    typeof row.name === 'string' && typeof row.code === 'string' &&
    isProductVersion(row.version) && isProductStatus(row.status) &&
    typeof row.isSystemProtected === 'boolean'
}

export const productsApi = {
  list(request: ProductListRequest): Promise<ProductListResult> {
    return invokeProductRpc(PRODUCT_METHODS.LIST, request)
  },

  async get(request: ProductIdRequest): Promise<ProductRecord> {
    const result = await invokeProductRpc<unknown>(PRODUCT_METHODS.GET, request)
    if (!matchesProduct(result) || result.id !== request.productId) throw new Error('PRODUCT_INVALID_RESPONSE')
    return result
  },

  async create(request: CreateProductRequest): Promise<CreateProductResult> {
    const result = await invokeProductRpc<unknown>(PRODUCT_METHODS.CREATE, request)
    if (!matchesProduct(result) || result.status !== 'ACTIVE' || !('openingStock' in result) ||
      (request.openingStock ? !isProductOpeningStockResult(result.openingStock) : result.openingStock !== null)) throw new Error('PRODUCT_INVALID_RESPONSE')
    return result as CreateProductResult
  },

  async update(request: UpdateProductRequest): Promise<ProductRecord> {
    const result = await invokeProductRpc<unknown>(PRODUCT_METHODS.UPDATE, request)
    if (!matchesProduct(result) || result.id !== request.productId || result.version !== request.version + 1) throw new Error('PRODUCT_INVALID_RESPONSE')
    return result
  },

  async deletePreview(request: ProductDeletePreviewRequest): Promise<ProductDeletePreview> {
    const result = await invokeProductRpc<unknown>(PRODUCT_METHODS.DELETE_PREVIEW, request)
    if (!isProductDeletePreview(result, request)) throw new Error('PRODUCT_INVALID_RESPONSE')
    return result
  },

  async delete(request: DeleteProductRequest): Promise<void> {
    const result = await invokeProductRpc<unknown>(PRODUCT_METHODS.DELETE, request)
    if (!isDeleteProductResult(result, request)) throw new Error('PRODUCT_INVALID_RESPONSE')
  },

  variants: {
    list(request: ProductChildListRequest): Promise<ProductChildListResult<ProductVariantRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.VARIANTS_LIST, request)
    },

    create(request: CreateProductVariantRequest): Promise<ProductVariantRecord> {
      return invokeProductRpc(PRODUCT_METHODS.VARIANTS_CREATE, request)
    },

    update(request: UpdateProductVariantRequest): Promise<ProductVariantRecord> {
      return invokeProductRpc(PRODUCT_METHODS.VARIANTS_UPDATE, request)
    },

    changeStatus(request: ChangeProductVariantStatusRequest): Promise<ProductVariantRecord> {
      return invokeProductRpc(PRODUCT_METHODS.VARIANTS_STATUS, request)
    }
  },

  barcodes: {
    list(request: ProductChildListRequest): Promise<ProductChildListResult<ProductBarcodeRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.BARCODES_LIST, request)
    },

    create(request: CreateProductBarcodeRequest): Promise<ProductBarcodeRecord> {
      return invokeProductRpc(PRODUCT_METHODS.BARCODES_CREATE, request)
    },

    update(request: UpdateProductBarcodeRequest): Promise<ProductBarcodeRecord> {
      return invokeProductRpc(PRODUCT_METHODS.BARCODES_UPDATE, request)
    },

    changeStatus(request: ChangeProductBarcodeStatusRequest): Promise<ProductBarcodeRecord> {
      return invokeProductRpc(PRODUCT_METHODS.BARCODES_STATUS, request)
    }
  },

  attributes: {
    list(
      request: ProductAttributeListRequest
    ): Promise<ProductDetailListResult<ProductAttributeRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTES_LIST, request)
    },

    create(request: CreateProductAttributeRequest): Promise<ProductAttributeRecord> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTES_CREATE, request)
    },

    update(request: UpdateProductAttributeRequest): Promise<ProductAttributeRecord> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTES_UPDATE, request)
    },

    changeStatus(request: ChangeProductAttributeStatusRequest): Promise<ProductAttributeRecord> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTES_STATUS, request)
    }
  },

  attributeValues: {
    list(
      request: ProductDetailListRequest
    ): Promise<ProductDetailListResult<ProductAttributeValueRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTE_VALUES_LIST, request)
    },

    save(request: SaveProductAttributeValueRequest): Promise<ProductAttributeValueRecord> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTE_VALUES_SAVE, request)
    },

    archive(request: ArchiveProductAttributeValueRequest): Promise<ProductAttributeValueRecord> {
      return invokeProductRpc(PRODUCT_METHODS.ATTRIBUTE_VALUES_ARCHIVE, request)
    }
  },

  units: {
    list(request: ProductDetailListRequest): Promise<ProductDetailListResult<ProductUnitRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.UNITS_LIST, request)
    },

    create(request: CreateProductUnitRequest): Promise<ProductUnitRecord> {
      return invokeProductRpc(PRODUCT_METHODS.UNITS_CREATE, request)
    },

    update(request: UpdateProductUnitRequest): Promise<ProductUnitRecord> {
      return invokeProductRpc(PRODUCT_METHODS.UNITS_UPDATE, request)
    },

    changeStatus(request: ChangeProductUnitStatusRequest): Promise<ProductUnitRecord> {
      return invokeProductRpc(PRODUCT_METHODS.UNITS_STATUS, request)
    }
  },

  conversions: {
    list(
      request: ProductDetailListRequest
    ): Promise<ProductDetailListResult<ProductConversionRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.CONVERSIONS_LIST, request)
    },

    create(request: CreateProductConversionRequest): Promise<ProductConversionRecord> {
      return invokeProductRpc(PRODUCT_METHODS.CONVERSIONS_CREATE, request)
    },

    update(request: UpdateProductConversionRequest): Promise<ProductConversionRecord> {
      return invokeProductRpc(PRODUCT_METHODS.CONVERSIONS_UPDATE, request)
    },

    changeStatus(request: ChangeProductConversionStatusRequest): Promise<ProductConversionRecord> {
      return invokeProductRpc(PRODUCT_METHODS.CONVERSIONS_STATUS, request)
    }
  },

  media: {
    list(request: ProductDetailListRequest): Promise<ProductDetailListResult<ProductMediaRecord>> {
      return invokeProductRpc(PRODUCT_METHODS.MEDIA_LIST, request)
    },

    import(request: ProductMediaImportRequest): Promise<ProductMediaRecord> {
      return invokeProductRpc(PRODUCT_METHODS.MEDIA_IMPORT, request)
    },

    update(request: ProductMediaUpdateRequest): Promise<ProductMediaRecord> {
      return invokeProductRpc(PRODUCT_METHODS.MEDIA_UPDATE, request)
    },

    archive(request: ProductMediaArchiveRequest): Promise<ProductMediaRecord> {
      return invokeProductRpc(PRODUCT_METHODS.MEDIA_ARCHIVE, request)
    },

    read(request: ProductMediaReadRequest): Promise<ProductMediaReadResult> {
      return invokeProductRpc(PRODUCT_METHODS.MEDIA_READ, request)
    }
  }
} as const

const PRODUCT_ERRORS: Record<string, string> = {
  ACCESS_DENIED: 'errors.accessDenied',
  AUTH_REQUIRED: 'errors.sessionChanged',
  INVALID_REQUEST: 'errors.invalidRequest',
  INVALID_PAYLOAD: 'errors.invalidRequest',
  CONFLICT: 'errors.conflict',
  BUSY: 'errors.busy',
  UNAVAILABLE: 'errors.unavailable',
  PRODUCT_OPERATION_BUSY: 'errors.busy',
  PRODUCT_INVALID_RESPONSE: 'errors.invalidResponse',
  INVALID_RESPONSE: 'errors.invalidResponse',
  INVALID_RPC_RESPONSE: 'errors.invalidResponse',
  INVALID_RPC_REQUEST: 'errors.invalidRequest',
  INVALID_RPC_METHOD: 'errors.methodUnavailable',
  METHOD_NOT_FOUND: 'errors.methodUnavailable',
  RATE_LIMITED: 'errors.rateLimited',
  SETUP_REQUIRED: 'errors.setupRequired',
  INTERNAL_ERROR: 'errors.internal',

  PRODUCT_INVALID_REQUEST: 'errors.invalidRequest',
  PRODUCT_OPENING_WAREHOUSE_INVALID: 'opening.warehouseInvalid',
  PRODUCT_OPENING_PERMISSION: 'opening.permission',
  PRODUCT_OPENING_QUANTITY_INVALID: 'opening.quantityInvalid',
  PRODUCT_OPENING_CURRENCY_INVALID: 'opening.currencyInvalid',
  PRODUCT_OPENING_COST_INVALID: 'opening.costInvalid',
  PRODUCT_OPENING_PERIOD_REQUIRED: 'opening.periodRequired',
  PRODUCT_OPENING_ACCOUNTS_REQUIRED: 'opening.accountsRequired',
  PRODUCT_OPENING_CONFLICT: 'opening.conflict',
  PRODUCT_OPENING_NOT_ELIGIBLE: 'opening.notEligible',
  PRODUCT_DUPLICATE_VALUE: 'errors.duplicate',
  PRODUCT_CONCURRENT_MODIFICATION: 'errors.conflict',
  PRODUCT_VERSION_CONFLICT: 'errors.conflict',
  PRODUCT_REFERENCE_CONFLICT: 'errors.dependenciesExist',

  PRODUCT_NOT_FOUND: 'errors.notFound',
  PRODUCT_READ_ONLY: 'errors.readOnly',

  PRODUCT_CATEGORY_INVALID: 'errors.categoryInvalid',
  PRODUCT_BRAND_INVALID: 'errors.brandInvalid',

  PRODUCT_BASE_UNIT_INVALID: 'errors.baseUnitInvalid',
  PRODUCT_BASE_UNIT_REQUIRED: 'errors.baseUnitInvalid',

  PRODUCT_FRACTIONAL_UNIT_INVALID: 'errors.fractionalUnitInvalid',

  PRODUCT_DEPENDENCIES_EXIST: 'errors.dependenciesExist',
  PRODUCT_DELETE_OPENING_PERIOD: 'errors.deleteOpeningPeriod',
  PRODUCT_DELETE_OPENING_INVALID: 'errors.deleteOpeningInvalid',
  PRODUCT_DELETE_INVENTORY: 'errors.deleteInventory',
  PRODUCT_DELETE_COMMERCIAL: 'errors.deleteCommercial',
  PRODUCT_DELETE_PRICE_HISTORY: 'errors.deletePriceHistory',
  PRODUCT_DELETE_FISCAL: 'errors.deleteFiscal',
  PRODUCT_DELETE_MEDIA_SHARED: 'errors.deleteMediaShared',
  PRODUCT_DELETE_MEDIA_BUSY: 'errors.deleteMediaBusy',
  PRODUCT_DELETE_CONFIGURATION_PERMISSION: 'errors.deleteConfigurationPermission',
  PRODUCT_DELETE_CHANGED: 'errors.deleteChanged',
  PRODUCT_DELETE_PROTECTED_CHILD: 'errors.deleteProtectedChild',

  PRODUCT_STATUS_TRANSITION_INVALID: 'errors.statusInvalid',
  PRODUCT_REQUIRED_FIELDS_MISSING: 'errors.requiredFields',
  PRODUCT_INVENTORY_FLAGS_INVALID: 'errors.invalidRequest',
  PRODUCT_EXPIRY_REQUIRES_LOTS: 'errors.invalidRequest',

  PRODUCT_DEFAULT_VARIANT_REQUIRED: 'errors.defaultVariantRequired',

  PRODUCT_BASE_CONFIGURATION_REQUIRED: 'errors.baseConfigurationRequired',

  PRODUCT_STOCK_UNIT_REQUIRED: 'errors.stockUnitRequired',
  PRODUCT_SALES_UNIT_REQUIRED: 'errors.salesUnitRequired',
  PRODUCT_PURCHASE_UNIT_REQUIRED: 'errors.purchaseUnitRequired',

  PRODUCT_VARIANT_NOT_FOUND: 'errors.variantNotFound',
  PRODUCT_VARIANTS_NOT_ALLOWED: 'errors.variantsNotAllowed',

  PRODUCT_VARIANT_IDENTITY_LOCKED: 'errors.variantIdentityLocked',

  PRODUCT_VARIANT_IN_USE: 'errors.variantInUse',

  PRODUCT_BARCODE_NOT_FOUND: 'errors.barcodeNotFound',

  PRODUCT_ATTRIBUTE_NOT_FOUND: 'errors.attributeNotFound',
  PRODUCT_ATTRIBUTE_NOT_ACTIVE: 'errors.attributeNotActive',

  PRODUCT_ATTRIBUTE_SCOPE_INVALID: 'errors.attributeScopeInvalid',

  PRODUCT_ATTRIBUTE_SCHEMA_IN_USE: 'errors.attributeSchemaInUse',

  PRODUCT_ATTRIBUTE_TYPE_MISMATCH: 'errors.attributeTypeMismatch',

  PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE: 'errors.attributeValueInvalid',

  PRODUCT_ATTRIBUTE_DECIMAL_PRECISION: 'errors.attributeValueInvalid',

  PRODUCT_ATTRIBUTE_DATE_INVALID: 'errors.attributeValueInvalid',

  PRODUCT_ATTRIBUTE_OPTION_INVALID: 'errors.attributeOptionInvalid',

  PRODUCT_ATTRIBUTE_VALUE_NOT_FOUND: 'errors.attributeValueInvalid',

  PRODUCT_ATTRIBUTE_IN_USE: 'errors.attributeSchemaInUse',

  PRODUCT_UNIT_NOT_FOUND: 'errors.unitNotFound',
  PRODUCT_UNIT_INVALID: 'errors.unitInvalid',
  PRODUCT_UNIT_IN_USE: 'errors.unitInUse',
  PRODUCT_UNIT_RANGE_INVALID: 'errors.unitRangeInvalid',
  PRODUCT_UNIT_SCALE_INVALID: 'errors.unitScaleInvalid',
  PRODUCT_UNIT_IDENTITY_LOCKED: 'errors.unitInUse',
  PRODUCT_STOCK_UNIT_NOT_ALLOWED: 'errors.unitInvalid',
  PRODUCT_BASE_FRACTION_MISMATCH: 'errors.fractionalUnitInvalid',

  PRODUCT_CONVERSION_NOT_FOUND: 'errors.conversionNotFound',
  PRODUCT_CONVERSION_LOCKED: 'errors.conversionLocked',

  PRODUCT_CONVERSION_PERIOD_OVERLAP: 'errors.conversionOverlap',

  PRODUCT_CONVERSION_UNIT_INCOMPATIBLE: 'errors.conversionIncompatible',

  PRODUCT_CONVERSION_UNIT_NOT_ASSIGNED: 'errors.conversionUnitMissing',

  PRODUCT_MEDIA_NOT_FOUND: 'errors.mediaNotFound',
  PRODUCT_MEDIA_TOO_LARGE: 'errors.mediaTooLarge',

  PRODUCT_MEDIA_INPUT_INVALID: 'errors.mediaInvalid',
  PRODUCT_MEDIA_FORMAT_UNSUPPORTED: 'errors.mediaInvalid',
  PRODUCT_MEDIA_DECODE_FAILED: 'errors.mediaInvalid',
  PRODUCT_MEDIA_DIMENSIONS_INVALID: 'errors.mediaInvalid',

  PRODUCT_MEDIA_PROCESSING_FAILED: 'errors.mediaProcessing',

  PRODUCT_MEDIA_FILE_MISSING: 'errors.mediaMissing',
  PRODUCT_MEDIA_FILE_UNAVAILABLE: 'errors.mediaMissing',
  PRODUCT_MEDIA_LOCAL_COPY_UNAVAILABLE: 'errors.mediaMissing',

  PRODUCT_MEDIA_INTEGRITY_FAILED: 'errors.mediaIntegrity',
  PRODUCT_MEDIA_SELECTION_CANCELLED: 'errors.mediaCancelled',
  PRODUCT_MEDIA_SESSION_CHANGED: 'errors.sessionChanged',
  PRODUCT_MEDIA_VERSION_CONFLICT: 'errors.conflict',

  PRODUCT_MEDIA_TARGET_INVALID: 'errors.mediaInvalid',
  PRODUCT_MEDIA_VARIANT_INVALID: 'errors.mediaInvalid',
  PRODUCT_MEDIA_VARIANT_NOT_FOUND: 'errors.variantNotFound',
  PRODUCT_MEDIA_WINDOW_INVALID: 'errors.mediaProcessing'
}

function extractErrorCode(error: unknown): string | null {
  if (typeof error === 'string') return error.split(/[^A-Z0-9_]+/).find(token => Object.prototype.hasOwnProperty.call(PRODUCT_ERRORS, token)) ?? null
  if (typeof error !== 'object' || error === null) return null

  const record = error as {
    code?: unknown
    message?: unknown
  }

  if (
    typeof record.code === 'string' &&
    Object.prototype.hasOwnProperty.call(PRODUCT_ERRORS, record.code)
  ) {
    return record.code
  }

  if (typeof record.message === 'string') {
    const tokens = record.message.split(/[^A-Z0-9_]+/)

    for (const token of tokens) {
      if (Object.prototype.hasOwnProperty.call(PRODUCT_ERRORS, token)) {
        return token
      }
    }
  }

  return null
}

export function productErrorKey(error: unknown): string {
  const code = extractErrorCode(error)

  return code !== null ? PRODUCT_ERRORS[code] : 'errors.unknown'
}

export function isProductMediaCancelled(error: unknown): boolean {
  return extractErrorCode(error) === 'PRODUCT_MEDIA_SELECTION_CANCELLED'
}

const PRODUCT_TOPICS = ['products', 'catalog'] as const
export const PRODUCT_STOCK_TOPICS = ['inventory', 'products'] as const
const SECURITY_TOPICS = ['*', 'auth', 'permissions', 'license'] as const

export function useProductInvalidation(identityKey: string, onRefresh: () => void, onSecurity: () => void,
  topics: readonly string[] = PRODUCT_TOPICS, enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = window.api.businessEvents.subscribe(event => {
      if (event.topics.some(topic => SECURITY_TOPICS.some(value => value === topic))) {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        onSecurity()
      } else if (event.topics.some(topic => topics.includes(topic))) {
        if (timer !== undefined) clearTimeout(timer)
        timer = setTimeout(() => { timer = undefined; onRefresh() }, 80)
      }
    })
    return () => { unsubscribe(); if (timer !== undefined) clearTimeout(timer) }
  }, [identityKey, onRefresh, onSecurity, topics, enabled])
}

export interface ProductPageQuery {
  page: number
  pageSize: number
}

export interface ProductPagedResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface ProductPagedState<T, Q extends ProductPageQuery> {
  readonly items: readonly T[]
  readonly total: number
  readonly query: Q
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<Q>>
  readonly refresh: () => void
}

interface PageSnapshot<T> {
  key: string
  items: readonly T[]
  total: number
  error: string | null
  pending: boolean
  loaded: boolean
}

export function useProductPagedList<T, Q extends ProductPageQuery>(
  method: string,
  initialQuery: Q,
  identityKey: string
): ProductPagedState<T, Q> {
  const [query, setQuery] = useState<Q>(() => ({ ...initialQuery }))

  const [snapshot, setSnapshot] = useState<PageSnapshot<T> | null>(null)

  const [revision, setRevision] = useState(0)
  const epochRef = useRef(0)
  const key = JSON.stringify([identityKey, method, query])
  const tenantId = identityKey.split(':')[0]

  const refresh = useCallback((): void => {
    epochRef.current += 1
    setRevision(value => value + 1)
  }, [])
  const clear = useCallback((): void => { setSnapshot(null); refresh() }, [refresh])
  useProductInvalidation(identityKey, refresh, clear)

  useEffect(() => {
    let cancelled = false
    const epoch = ++epochRef.current

    setSnapshot((previous) => {
      if (previous?.key === key && previous.loaded) {
        return {
          ...previous,
          error: null,
          pending: true
        }
      }

      return {
        key,
        items: [],
        total: 0,
        error: null,
        pending: true,
        loaded: false
      }
    })

    void (async (): Promise<void> => {
      try {
        const result = await invokeProductRpc<ProductPagedResult<T>>(method, query)

        if (cancelled || epochRef.current !== epoch) {
          return
        }

        if (
          !result ||
          !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.items.length > query.pageSize ||
          result.page !== query.page ||
          result.pageSize !== query.pageSize ||
          (method === PRODUCT_METHODS.LIST && result.items.some(item => !matchesProduct(item, tenantId)))
        ) {
          throw new Error('PRODUCT_INVALID_RESPONSE')
        }

        setSnapshot({
          key,
          items: result.items,
          total: result.total,
          error: null,
          pending: false,
          loaded: true
        })
      } catch (error: unknown) {
        if (cancelled || epochRef.current !== epoch) {
          return
        }

        setSnapshot({
          key,
          items: [],
          total: 0,
          error: productErrorKey(error),
          pending: false,
          loaded: false
        })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [method, query, key, revision, tenantId])

  const current = snapshot?.key === key ? snapshot : null

  return {
    items: current?.items ?? [],
    total: current?.total ?? 0,
    query,

    loading: current === null || (current.pending && !current.loaded),

    refreshing: current?.loaded === true && current.pending,
    error: current?.error ?? null,

    setQuery,
    refresh
  }
}

export const DEFAULT_PRODUCT_PAGE_SIZE = 25

export const DEFAULT_PRODUCTS_QUERY: ProductListRequest = {
  page: 1,
  pageSize: DEFAULT_PRODUCT_PAGE_SIZE,
  search: '',
  status: 'VISIBLE',
  kind: 'ALL'
}

export function useProductsList(
  identityKey: string,
  initialQuery: ProductListRequest = DEFAULT_PRODUCTS_QUERY
): ProductPagedState<ProductRecord, ProductListRequest> {
  return useProductPagedList<ProductRecord, ProductListRequest>(
    PRODUCT_METHODS.LIST,
    initialQuery,
    identityKey
  )
}

export interface ProductDetailsState {
  readonly product: ProductRecord | null
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly refresh: () => void
  readonly acceptProduct: (product: ProductRecord) => void
}

interface DetailSnapshot {
  key: string
  product: ProductRecord | null
  pending: boolean
  error: string | null
}

export function useProductDetails(
  productId: string | null,
  identityKey: string,
  initialProduct: ProductRecord | null = null
): ProductDetailsState {
  const key = JSON.stringify([identityKey, productId])

  const [snapshot, setSnapshot] = useState<DetailSnapshot>(() => ({
    key,

    product: initialProduct?.id === productId ? initialProduct : null,

    pending: productId !== null,
    error: null
  }))

  const [revision, setRevision] = useState(0)

  const epochRef = useRef(0)

  const refresh = useCallback((): void => {
    epochRef.current += 1
    setRevision((value) => value + 1)
  }, [])

  const clear = useCallback((): void => {
    setSnapshot({ key, product: null, pending: productId !== null, error: null })
    refresh()
  }, [key, productId, refresh])
  useProductInvalidation(identityKey, refresh, clear, PRODUCT_TOPICS, productId !== null)
  const tenantId = identityKey.split(':')[0]

  const acceptProduct = useCallback(
    (product: ProductRecord): void => {
      if (product.id !== productId || product.tenantId !== tenantId) {
        return
      }

      epochRef.current += 1

      setSnapshot({
        key,
        product,
        pending: false,
        error: null
      })
    },
    [key, productId, tenantId]
  )

  useEffect(() => {
    let cancelled = false

    const epoch = ++epochRef.current

    if (productId === null) {
      setSnapshot({
        key,
        product: null,
        pending: false,
        error: null
      })

      return
    }

    setSnapshot((previous) => ({
      key,

      product:
        previous.key === key
          ? previous.product
          : initialProduct?.id === productId
            ? initialProduct
            : null,

      pending: true,
      error: null
    }))

    void (async (): Promise<void> => {
      try {
        const result = await productsApi.get({
          productId
        })

        if (cancelled || epochRef.current !== epoch) {
          return
        }

        if (!result || result.id !== productId || result.tenantId !== tenantId) {
          throw new Error('PRODUCT_INVALID_RESPONSE')
        }

        setSnapshot((previous) => ({
          key,

          product:
            previous.key === key && previous.product && previous.product.version > result.version
              ? previous.product
              : result,

          pending: false,
          error: null
        }))
      } catch (error: unknown) {
        if (cancelled || epochRef.current !== epoch) {
          return
        }

        const code = extractErrorCode(error)

        const mustClear =
          code === 'ACCESS_DENIED' || code === 'AUTH_REQUIRED' || code === 'PRODUCT_NOT_FOUND'

        setSnapshot((previous) => ({
          key,

          product: !mustClear && previous.key === key ? previous.product : null,

          pending: false,
          error: productErrorKey(error)
        }))
      }
    })()

    return () => {
      cancelled = true
    }
  }, [key, productId, initialProduct, revision, tenantId])

  const current = snapshot.key === key ? snapshot : null

  const product = productId !== null ? (current?.product ?? null) : null

  return {
    product,

    loading: productId !== null && (current === null || (current.pending && product === null)),

    refreshing: product !== null && current?.pending === true,

    error: current?.error ?? null,

    refresh,
    acceptProduct
  }
}

export interface ProductMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void
  readonly execute: <T>(operation: () => Promise<T>) => Promise<T>
}

export function useProductMutation(onCompleted?: () => void): ProductMutationState {
  const busyRef = useRef(false)

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const callbackRef = useRef(onCompleted)

  callbackRef.current = onCompleted

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (busyRef.current) {
      throw new Error('PRODUCT_OPERATION_BUSY')
    }

    busyRef.current = true

    setSaving(true)
    setError(null)

    try {
      const result = await operation()

      callbackRef.current?.()

      return result
    } catch (error: unknown) {
      if (!isProductMediaCancelled(error)) {
        setError(productErrorKey(error))
      }

      throw error
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }, [])

  return {
    saving,
    error,
    clearError,
    execute
  }
}
