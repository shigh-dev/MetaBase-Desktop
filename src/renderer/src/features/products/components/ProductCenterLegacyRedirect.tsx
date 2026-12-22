// src/renderer/src/features/products/components/ProductCenterLegacyRedirect.tsx
import { Navigate, useLocation, useParams } from 'react-router'

import { productCenterLegacyDestination } from '../product-center-navigation'

export default function ProductCenterLegacyRedirect(): React.JSX.Element {
  const location = useLocation()
  const { priceListId } = useParams<{ priceListId?: string }>()
  return <Navigate to={productCenterLegacyDestination(location.pathname, location.search, priceListId)} replace />
}
