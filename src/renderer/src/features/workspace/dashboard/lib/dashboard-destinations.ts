// src/renderer/src/features/workspace/dashboard/lib/dashboard-destinations.ts

import type { DashboardDestination } from '../../../../../../shared/contracts/dashboard/dashboard'

const destinations: Readonly<Record<DashboardDestination, string>> = {
  sales: '/sales/invoices', purchasing: '/purchasing/invoices', products: '/products', newProduct: '/products/new', parties: '/parties', payments: '/payments', pos: '/pos', inventory: '/inventory', reports: '/reports', salesReturns: '/sales-returns', purchaseReturns: '/purchase-returns'
}

export function dashboardDestination(destination: DashboardDestination): string | undefined {
  return Object.prototype.hasOwnProperty.call(destinations, destination) ? destinations[destination] : undefined
}
