// src/main/modules/pricing/pricing.sheet.print.ts

import { BrowserWindow, webContents } from 'electron'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPriceSheetPrintRequest } from '../../../shared/contracts/pricing/product-price-sheet'
import type { PriceSheetPrintRequest, PriceSheetPrintResult } from '../../../shared/contracts/pricing/product-price-sheet'
import { authorizeSheet, pricingSheetService } from './pricing.sheet.service'
import { renderPriceSheetPrint } from './pricing.sheet.print-template'

let printing = false

export async function printPriceSheet(context: RpcContext, request: PriceSheetPrintRequest): Promise<PriceSheetPrintResult> {
  if (!isPriceSheetPrintRequest(request)) throw new RpcFault('INVALID_PAYLOAD')
  if (printing) throw new RpcFault('BUSY')
  printing = true
  let child: BrowserWindow | null = null
  try {
    const sender = webContents.fromId(context.senderId)
    if (!sender || sender.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
    const parent = BrowserWindow.fromWebContents(sender)
    if (!parent || parent.isDestroyed() || parent.webContents !== sender) throw new RpcFault('ACCESS_DENIED')
    const originalUrl = sender.getURL()
    const validParent = () => !parent.isDestroyed() && !sender.isDestroyed() && sender.getURL() === originalUrl
    const result = await pricingSheetService.printSnapshot(context, request)
    if (result.status !== 'READY') return { status: result.status, count: result.count }
    if (!validParent()) throw new RpcFault('ACCESS_DENIED')
    const html = renderPriceSheetPrint(result.snapshot, request.locale)
    const encoded = Buffer.from(html, 'utf8').toString('base64')
    if (encoded.length > 1_800_000) return { status: 'SIZE_LIMIT', count: result.snapshot.items.length }
    child = new BrowserWindow({ parent, show: false, width: 900, height: 1200, autoHideMenuBar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, webSecurity: true, devTools: false, partition: 'price-sheet-print' } })
    const window = child
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', event => event.preventDefault())
    window.webContents.on('will-redirect', event => event.preventDefault())
    await window.loadURL(`data:text/html;charset=utf-8;base64,${encoded}`)
    await authorizeSheet(context, request, request.purchaseListId !== null)
    if (!validParent() || window.isDestroyed() || window.webContents.isDestroyed()) throw new RpcFault('ACCESS_DENIED')
    const status = await new Promise<PriceSheetPrintResult['status']>(resolve => {
      const closed = () => resolve('FAILED')
      window.once('closed', closed)
      try {
        window.webContents.print({ silent: false, printBackground: true, pageSize: 'A4', landscape: false }, (success, reason) => {
          window.removeListener('closed', closed)
          resolve(success ? 'SUBMITTED' : /cancel/i.test(reason ?? '') ? 'CANCELLED' : 'FAILED')
        })
      } catch {
        window.removeListener('closed', closed)
        resolve('FAILED')
      }
    })
    return { status, count: result.snapshot.items.length }
  } finally {
    try { if (child && !child.isDestroyed()) child.destroy() } finally { printing = false }
  }
}
