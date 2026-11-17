// src/renderer/src/features/products/hooks/useProducts.ts

import {
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'

import type {
  Dispatch,
  SetStateAction
} from 'react'

import {
  PRODUCT_METHODS
} from '../../../../../shared/contracts/products'

import type {
  ProductRecord,
  ProductListRequest,
  ProductListResult,
  ProductIdRequest,
  CreateProductRequest,
  UpdateProductRequest,
  ChangeProductStatusRequest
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

// --------------------------------------------------
// RPC Client
// --------------------------------------------------

export function invokeProductRpc<T>(
  method: string,
  payload: unknown
): Promise<T> {
  return window.api.rpc.invoke<T>(
    method,
    payload
  )
}

export const productsApi = {
  list(
    request: ProductListRequest
  ): Promise<ProductListResult> {
    return invokeProductRpc(
      PRODUCT_METHODS.LIST,
      request
    )
  },

  get(
    request: ProductIdRequest
  ): Promise<ProductRecord> {
    return invokeProductRpc(
      PRODUCT_METHODS.GET,
      request
    )
  },

  create(
    request: CreateProductRequest
  ): Promise<ProductRecord> {
    return invokeProductRpc(
      PRODUCT_METHODS.CREATE,
      request
    )
  },

  update(
    request: UpdateProductRequest
  ): Promise<ProductRecord> {
    return invokeProductRpc(
      PRODUCT_METHODS.UPDATE,
      request
    )
  },

  changeStatus(
    request: ChangeProductStatusRequest
  ): Promise<ProductRecord> {
    return invokeProductRpc(
      PRODUCT_METHODS.CHANGE_STATUS,
      request
    )
  },

  variants: {
    list(
      request: ProductChildListRequest
    ): Promise<ProductChildListResult<ProductVariantRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.VARIANTS_LIST,
        request
      )
    },

    create(
      request: CreateProductVariantRequest
    ): Promise<ProductVariantRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.VARIANTS_CREATE,
        request
      )
    },

    update(
      request: UpdateProductVariantRequest
    ): Promise<ProductVariantRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.VARIANTS_UPDATE,
        request
      )
    },

    changeStatus(
      request: ChangeProductVariantStatusRequest
    ): Promise<ProductVariantRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.VARIANTS_STATUS,
        request
      )
    }
  },

  barcodes: {
    list(
      request: ProductChildListRequest
    ): Promise<ProductChildListResult<ProductBarcodeRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.BARCODES_LIST,
        request
      )
    },

    create(
      request: CreateProductBarcodeRequest
    ): Promise<ProductBarcodeRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.BARCODES_CREATE,
        request
      )
    },

    update(
      request: UpdateProductBarcodeRequest
    ): Promise<ProductBarcodeRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.BARCODES_UPDATE,
        request
      )
    },

    changeStatus(
      request: ChangeProductBarcodeStatusRequest
    ): Promise<ProductBarcodeRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.BARCODES_STATUS,
        request
      )
    }
  },

  attributes: {
    list(
      request: ProductAttributeListRequest
    ): Promise<ProductDetailListResult<ProductAttributeRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTES_LIST,
        request
      )
    },

    create(
      request: CreateProductAttributeRequest
    ): Promise<ProductAttributeRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTES_CREATE,
        request
      )
    },

    update(
      request: UpdateProductAttributeRequest
    ): Promise<ProductAttributeRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTES_UPDATE,
        request
      )
    },

    changeStatus(
      request: ChangeProductAttributeStatusRequest
    ): Promise<ProductAttributeRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTES_STATUS,
        request
      )
    }
  },

  attributeValues: {
    list(
      request: ProductDetailListRequest
    ): Promise<ProductDetailListResult<ProductAttributeValueRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTE_VALUES_LIST,
        request
      )
    },

    save(
      request: SaveProductAttributeValueRequest
    ): Promise<ProductAttributeValueRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTE_VALUES_SAVE,
        request
      )
    },

    archive(
      request: ArchiveProductAttributeValueRequest
    ): Promise<ProductAttributeValueRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.ATTRIBUTE_VALUES_ARCHIVE,
        request
      )
    }
  },

  units: {
    list(
      request: ProductDetailListRequest
    ): Promise<ProductDetailListResult<ProductUnitRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.UNITS_LIST,
        request
      )
    },

    create(
      request: CreateProductUnitRequest
    ): Promise<ProductUnitRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.UNITS_CREATE,
        request
      )
    },

    update(
      request: UpdateProductUnitRequest
    ): Promise<ProductUnitRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.UNITS_UPDATE,
        request
      )
    },

    changeStatus(
      request: ChangeProductUnitStatusRequest
    ): Promise<ProductUnitRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.UNITS_STATUS,
        request
      )
    }
  },

  conversions: {
    list(
      request: ProductDetailListRequest
    ): Promise<ProductDetailListResult<ProductConversionRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.CONVERSIONS_LIST,
        request
      )
    },

    create(
      request: CreateProductConversionRequest
    ): Promise<ProductConversionRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.CONVERSIONS_CREATE,
        request
      )
    },

    update(
      request: UpdateProductConversionRequest
    ): Promise<ProductConversionRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.CONVERSIONS_UPDATE,
        request
      )
    },

    changeStatus(
      request: ChangeProductConversionStatusRequest
    ): Promise<ProductConversionRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.CONVERSIONS_STATUS,
        request
      )
    }
  },

  media: {
    list(
      request: ProductDetailListRequest
    ): Promise<ProductDetailListResult<ProductMediaRecord>> {
      return invokeProductRpc(
        PRODUCT_METHODS.MEDIA_LIST,
        request
      )
    },

    import(
      request: ProductMediaImportRequest
    ): Promise<ProductMediaRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.MEDIA_IMPORT,
        request
      )
    },

    update(
      request: ProductMediaUpdateRequest
    ): Promise<ProductMediaRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.MEDIA_UPDATE,
        request
      )
    },

    archive(
      request: ProductMediaArchiveRequest
    ): Promise<ProductMediaRecord> {
      return invokeProductRpc(
        PRODUCT_METHODS.MEDIA_ARCHIVE,
        request
      )
    },

    read(
      request: ProductMediaReadRequest
    ): Promise<ProductMediaReadResult> {
      return invokeProductRpc(
        PRODUCT_METHODS.MEDIA_READ,
        request
      )
    }
  }
} as const

// --------------------------------------------------
// Error Mapping
// --------------------------------------------------

const PRODUCT_ERRORS: Record<string, string> = {
  ACCESS_DENIED: 'errors.accessDenied',

  PRODUCT_INVALID_REQUEST: 'errors.invalidRequest',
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
  PRODUCT_FRACTIONAL_UNIT_INVALID:
    'errors.fractionalUnitInvalid',
  PRODUCT_DEPENDENCIES_EXIST: 'errors.dependenciesExist',
  PRODUCT_STATUS_TRANSITION_INVALID: 'errors.statusInvalid',
  PRODUCT_REQUIRED_FIELDS_MISSING: 'errors.requiredFields',

  PRODUCT_DEFAULT_VARIANT_REQUIRED:
    'errors.defaultVariantRequired',
  PRODUCT_BASE_CONFIGURATION_REQUIRED:
    'errors.baseConfigurationRequired',
  PRODUCT_STOCK_UNIT_REQUIRED: 'errors.stockUnitRequired',
  PRODUCT_SALES_UNIT_REQUIRED: 'errors.salesUnitRequired',
  PRODUCT_PURCHASE_UNIT_REQUIRED:
    'errors.purchaseUnitRequired',

  PRODUCT_VARIANT_NOT_FOUND: 'errors.variantNotFound',
  PRODUCT_VARIANTS_NOT_ALLOWED: 'errors.variantsNotAllowed',
  PRODUCT_VARIANT_IDENTITY_LOCKED:
    'errors.variantIdentityLocked',
  PRODUCT_VARIANT_IN_USE: 'errors.variantInUse',

  PRODUCT_BARCODE_NOT_FOUND: 'errors.barcodeNotFound',

  PRODUCT_ATTRIBUTE_NOT_FOUND: 'errors.attributeNotFound',
  PRODUCT_ATTRIBUTE_NOT_ACTIVE: 'errors.attributeNotActive',
  PRODUCT_ATTRIBUTE_SCOPE_INVALID:
    'errors.attributeScopeInvalid',
  PRODUCT_ATTRIBUTE_SCHEMA_IN_USE:
    'errors.attributeSchemaInUse',
  PRODUCT_ATTRIBUTE_TYPE_MISMATCH:
    'errors.attributeTypeMismatch',
  PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE:
    'errors.attributeValueInvalid',
  PRODUCT_ATTRIBUTE_DECIMAL_PRECISION:
    'errors.attributeValueInvalid',
  PRODUCT_ATTRIBUTE_DATE_INVALID:
    'errors.attributeValueInvalid',
  PRODUCT_ATTRIBUTE_OPTION_INVALID:
    'errors.attributeOptionInvalid',
  PRODUCT_ATTRIBUTE_VALUE_NOT_FOUND:
    'errors.attributeValueInvalid',
  PRODUCT_ATTRIBUTE_IN_USE: 'errors.attributeSchemaInUse',

  PRODUCT_UNIT_NOT_FOUND: 'errors.unitNotFound',
  PRODUCT_UNIT_INVALID: 'errors.unitInvalid',
  PRODUCT_UNIT_IN_USE: 'errors.unitInUse',
  PRODUCT_UNIT_RANGE_INVALID: 'errors.unitRangeInvalid',
  PRODUCT_UNIT_SCALE_INVALID: 'errors.unitScaleInvalid',
  PRODUCT_UNIT_IDENTITY_LOCKED: 'errors.unitInUse',
  PRODUCT_STOCK_UNIT_NOT_ALLOWED: 'errors.unitInvalid',
  PRODUCT_BASE_FRACTION_MISMATCH:
    'errors.fractionalUnitInvalid',

  PRODUCT_CONVERSION_NOT_FOUND: 'errors.conversionNotFound',
  PRODUCT_CONVERSION_LOCKED: 'errors.conversionLocked',
  PRODUCT_CONVERSION_PERIOD_OVERLAP:
    'errors.conversionOverlap',
  PRODUCT_CONVERSION_UNIT_INCOMPATIBLE:
    'errors.conversionIncompatible',
  PRODUCT_CONVERSION_UNIT_NOT_ASSIGNED:
    'errors.conversionUnitMissing',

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
  PRODUCT_MEDIA_VERSION_CONFLICT: 'errors.conflict'
}

function extractErrorCode(error: unknown): string | null {
  if (
    typeof error === 'object' &&
    error !== null
  ) {
    const record = error as {
      code?: unknown
      message?: unknown
    }

    if (
      typeof record.code === 'string' &&
      PRODUCT_ERRORS[record.code]
    ) {
      return record.code
    }

    if (typeof record.message === 'string') {
      for (const code of Object.keys(PRODUCT_ERRORS)) {
        if (
          record.message === code ||
          record.message.includes(code)
        ) {
          return code
        }
      }
    }
  }

  return null
}

export function productErrorKey(
  error: unknown
): string {
  const code = extractErrorCode(error)

  return code !== null
    ? PRODUCT_ERRORS[code]
    : 'errors.unknown'
}

export function isProductMediaCancelled(
  error: unknown
): boolean {
  return extractErrorCode(error) ===
    'PRODUCT_MEDIA_SELECTION_CANCELLED'
}

// --------------------------------------------------
// Generic Paginated Query
// --------------------------------------------------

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

export interface ProductPagedState<
  T,
  Q extends ProductPageQuery
> {
  readonly items: readonly T[]
  readonly total: number
  readonly query: Q
  readonly loading: boolean
  readonly error: string | null

  readonly setQuery: Dispatch<
    SetStateAction<Q>
  >

  readonly refresh: () => void
}

export function useProductPagedList<
  T,
  Q extends ProductPageQuery
>(
  method: string,
  initialQuery: Q,
  identityKey: string
): ProductPagedState<T, Q> {
  const [query, setQuery] = useState<Q>(
    () => ({ ...initialQuery })
  )

  const [items, setItems] =
    useState<readonly T[]>([])

  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] =
    useState<string | null>(null)

  const [revision, setRevision] = useState(0)

  const refresh = useCallback((): void => {
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    setLoading(true)
    setError(null)
    setItems([])
    setTotal(0)

    void (async (): Promise<void> => {
      try {
        const result =
          await invokeProductRpc<ProductPagedResult<T>>(
            method,
            query
          )

        if (cancelled) {
          return
        }

        if (
          !result ||
          !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.page !== query.page ||
          result.pageSize !== query.pageSize
        ) {
          throw new Error('PRODUCT_INVALID_RESPONSE')
        }

        setItems(result.items)
        setTotal(result.total)
      } catch (caught: unknown) {
        if (cancelled) {
          return
        }

        setItems([])
        setTotal(0)
        setError(productErrorKey(caught))
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    method,
    query,
    identityKey,
    revision
  ])

  return {
    items,
    total,
    query,
    loading,
    error,
    setQuery,
    refresh
  }
}

// --------------------------------------------------
// Product List
// --------------------------------------------------

export const DEFAULT_PRODUCT_PAGE_SIZE = 25

export const DEFAULT_PRODUCTS_QUERY:
  ProductListRequest = {
    page: 1,
    pageSize: DEFAULT_PRODUCT_PAGE_SIZE,
    search: '',
    status: 'ALL',
    kind: 'ALL'
  }

export function useProductsList(
  identityKey: string,
  initialQuery: ProductListRequest =
    DEFAULT_PRODUCTS_QUERY
): ProductPagedState<ProductRecord, ProductListRequest> {
  return useProductPagedList<
    ProductRecord,
    ProductListRequest
  >(
    PRODUCT_METHODS.LIST,
    initialQuery,
    identityKey
  )
}

// --------------------------------------------------
// Product Details
// --------------------------------------------------

export interface ProductDetailsState {
  readonly product: ProductRecord | null
  readonly loading: boolean
  readonly error: string | null
  readonly refresh: () => void
}

export function useProductDetails(
  productId: string | null,
  identityKey: string
): ProductDetailsState {
  const [product, setProduct] =
    useState<ProductRecord | null>(null)

  const [loading, setLoading] =
    useState(productId !== null)

  const [error, setError] =
    useState<string | null>(null)

  const [revision, setRevision] =
    useState(0)

  const refresh = useCallback((): void => {
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    setProduct(null)
    setError(null)

    if (productId === null) {
      setLoading(false)

      return () => {
        cancelled = true
      }
    }

    setLoading(true)

    void (async (): Promise<void> => {
      try {
        const result = await productsApi.get({
          productId
        })

        if (!cancelled) {
          setProduct(result)
        }
      } catch (caught: unknown) {
        if (!cancelled) {
          setError(productErrorKey(caught))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    productId,
    identityKey,
    revision
  ])

  return {
    product,
    loading,
    error,
    refresh
  }
}

// --------------------------------------------------
// Product Mutations
// --------------------------------------------------

export interface ProductMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void

  readonly execute: <T>(
    operation: () => Promise<T>
  ) => Promise<T>
}

export function useProductMutation(
  onCompleted?: () => void
): ProductMutationState {
  const busyRef = useRef(false)

  const [saving, setSaving] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const callbackRef = useRef(onCompleted)
  callbackRef.current = onCompleted

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(
    async <T,>(
      operation: () => Promise<T>
    ): Promise<T> => {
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
      } catch (caught: unknown) {
        if (!isProductMediaCancelled(caught)) {
          setError(productErrorKey(caught))
        }

        throw caught
      } finally {
        busyRef.current = false
        setSaving(false)
      }
    },
    []
  )

  return {
    saving,
    error,
    clearError,
    execute
  }
}