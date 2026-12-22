export function productCenterLegacyDestination(pathname: string, search: string, priceListId?: string): string {
  const params = new URLSearchParams(search)
  const query = params.toString()
  const suffix = query ? `?${query}` : ''
  if (pathname === '/inventory') {
    const tab = params.get('tab')
    return (tab && tab !== 'balances' ? '/products/stock' : '/products') + suffix
  }
  if (pathname === '/pricing/currencies') return '/products/currencies' + suffix
  if (pathname === '/pricing/product-prices') return '/products/prices' + suffix
  if (pathname === '/pricing/price-lists') return '/products/price-lists' + suffix
  if (priceListId && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(priceListId)) {
    return `/products/price-lists/${priceListId}` + suffix
  }
  return '/products'
}

