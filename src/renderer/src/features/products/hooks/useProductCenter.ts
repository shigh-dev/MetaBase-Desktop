// src/renderer/src/features/products/hooks/useProductCenter.ts
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PRODUCT_CENTER_METHODS as M, isMatchingProductCenterList, isMatchingProductCenterDetail,
  isMatchingProductCenterHistory, isMatchingProductCenterCreate, isProductCenterCreateRequest,
  isProductCenterMinimumRequest, isCenterProductRecord
} from '../../../../../shared/contracts/product-center'
import type { ProductCenterListRequest, ProductCenterListResult, ProductCenterDetailRequest, ProductCenterDetailResult,
  ProductCenterHistoryRequest, ProductCenterHistoryResult, ProductCenterCreateRequest, ProductCenterMinimumRequest } from '../../../../../shared/contracts/product-center'
import { invokeProductRpc, productErrorKey, useProductInvalidation } from './useProducts'

const topics = ['products','inventory','catalog','pricing','settings','warehouses'] as const

function useCenterRead<Q, R>(identityKey: string, method: string, request: Q | null,
  validate: (value: unknown, request: Q, tenantId: string) => value is R) {
  const key = JSON.stringify([identityKey, method, request])
  const [revision, setRevision] = useState(0)
  const epoch = useRef(0)
  const [snapshot, setSnapshot] = useState<{ key: string; revision: number; result: R | null; error: string | null } | null>(null)
  const refresh = useCallback(() => { epoch.current++; setRevision(x => x + 1) }, [])
  const clear = useCallback(() => { setSnapshot(null); refresh() }, [refresh])
  useProductInvalidation(identityKey, refresh, clear, topics, request !== null)
  const enabled = request !== null
  useEffect(() => {
    if (!enabled) return
    let live = true
    const run = ++epoch.current
    const [, , payload] = JSON.parse(key) as [string, string, Q]
    void invokeProductRpc<unknown>(method, payload).then(data => {
      if (!validate(data, payload, identityKey.split(':')[0])) throw new Error('PRODUCT_INVALID_RESPONSE')
      if (live && epoch.current === run) setSnapshot({key, revision, result: data, error: null})
    }).catch((error: unknown) => {
      if (live && epoch.current === run) setSnapshot({key, revision, result: null, error: productErrorKey(error)})
    })
    return () => { live = false }
  }, [enabled, identityKey, key, method, revision, validate])
  const current = enabled && snapshot?.key === key && snapshot.revision === revision ? snapshot : null
  return { data: current?.result ?? null, error: current?.error ?? null, loading: enabled && !current, refresh }
}

export const useProductCenterList = (identity: string, request: ProductCenterListRequest | null) =>
  useCenterRead<ProductCenterListRequest, ProductCenterListResult>(identity, M.LIST, request, isMatchingProductCenterList)
export const useProductCenterDetail = (identity: string, request: ProductCenterDetailRequest | null) =>
  useCenterRead<ProductCenterDetailRequest, ProductCenterDetailResult>(identity, M.DETAIL, request, isMatchingProductCenterDetail)
export const useProductCenterHistory = (identity: string, request: ProductCenterHistoryRequest | null) =>
  useCenterRead<ProductCenterHistoryRequest, ProductCenterHistoryResult>(identity, M.HISTORY, request, isMatchingProductCenterHistory)

export async function createCenterProduct(identity: string, request: ProductCenterCreateRequest) {
  if (!isProductCenterCreateRequest(request)) throw new Error('PRODUCT_INVALID_REQUEST')
  const value = await invokeProductRpc<unknown>(M.CREATE, request)
  if (!isMatchingProductCenterCreate(value, request, identity.split(':')[0])) throw new Error('PRODUCT_INVALID_RESPONSE')
  return value
}

export async function setProductMinimum(identity: string, request: ProductCenterMinimumRequest) {
  if (!isProductCenterMinimumRequest(request)) throw new Error('PRODUCT_INVALID_REQUEST')
  const value = await invokeProductRpc<unknown>(M.MINIMUM, request)
  if (!isCenterProductRecord(value, identity.split(':')[0]) || value.id !== request.productId || value.version !== request.version + 1)
    throw new Error('PRODUCT_INVALID_RESPONSE')
  return value
}
