// src/renderer/src/features/inventory/navigation.ts
import { Boxes } from 'lucide-react'
import {
  defineNavigationFeature,
  navigationLanguage
} from '../../app/navigation/types'

export const INVENTORY_UI_PERMISSIONS = {
  VIEW: 'inventory.view',
  MOVEMENTS_VIEW: 'inventory.movements.view',
  BALANCES_VIEW: 'inventory.balances.view',
  TRACKING_VIEW: 'inventory.tracking.view',
  RESERVATIONS_VIEW: 'inventory.reservations.view',
  ADJUSTMENTS_VIEW: 'inventory.adjustments.view',
  COUNTS_VIEW: 'inventory.counts.view',
  COUNTS_MANAGE: 'inventory.counts.manage',
  TRANSFERS_VIEW: 'inventory.transfers.view',
  TRANSFERS_MANAGE: 'inventory.transfers.manage',
  TRANSFERS_LOCAL: 'inventory.transfers.local',
  APPROVAL_APPLY: 'inventory.approvals.apply',
  INTEGRITY_VIEW: 'inventory.integrity.view',
  WAREHOUSES_VIEW: 'warehouses.view'
} as const

export default defineNavigationFeature({
  id: 'inventory',
  order: 49,
  label: { fa: 'موجودی کالا', ps: 'د توکو زېرمه', en: 'Inventory' },
  icon: Boxes,
  items: [
    {
      id: 'inventory-operations',
      path: '/inventory',
      label: {
        fa: 'موجودی',
        ps: 'زېرمه',
        en: 'Stock'
      },
      permission: { code: INVENTORY_UI_PERMISSIONS.VIEW, scope: 'BRANCH' }
    }
  ]
})

const transferCopy = {
  ps: {
    direct: 'مستقیم لېږد',
    dispatch: 'لېږل او ترلاسه کول',
    draft: 'د تایید لپاره مسوده',
    directHelp:
      'یوازې له فزیکي سپارلو وروسته ثبت کړئ. د دواړو ګودامونو زېرمه یوځای بدلېږي.',
    dispatchHelp: 'له سرچینې کمېږي؛ په مقصد کې د ترلاسه کولو وروسته زیاتېږي.',
    draftHelp: 'دا مسوده زېرمه نه بدلوي. ځانګړې آنلاین تایید ته اړتیا لري.',
    previewHelp: 'شمېره تر ثبت پورې نه ساتل کېږي.',
    autoCode: 'اتومات شمېره',
    source: 'سرچینه',
    destination: 'مقصد',
    selectBranch: 'څانګه وټاکئ',
    selectWarehouse: 'ګودام وټاکئ',
    selectProduct: 'توکی وټاکئ',
    available: 'د لېږد وړ',
    quantity: 'مقدار',
    add: 'زیاتول',
    remove: 'لرې کول',
    search: 'د توکي نوم یا کوډ',
    invalidQuantity: 'مقدار د واحد له دقت او موجودې زېرمې سره برابر کړئ.',
    emptyOptions: 'د لېږد وړ توکي نشته.',
    emptyDest: 'مناسب مقصد نشته.',
    receive: 'ټول پاتې توکي ترلاسه کول',
    receiveHelp: 'یوازې ترلاسه شوي فزیکي توکي تایید کړئ.',
    success: 'لېږد ثبت شو.',
    advanced: 'ځانګړې عملیات',
    unavailable: 'دا عملیات اوس مجاز نه دي.',
    retry: 'هماغه غوښتنه بیا ولېږئ',
    uncertain:
      'پایله تایید نه شوه. هماغه غوښتنه بیا ولېږئ یا د نوي ثبت مخکې تاریخچه وګورئ.',
    closeReview: 'بندول او تاریخچه کتل',
    incoming: 'راتلونکي',
    outgoing: 'وتونکي',
    unknown: 'نوم نشته',
    confirmed: 'زه د توکو، مقدار او مقصد تایید کوم.',
    noLines: 'توکي زیات کړئ.',
    localOnly: 'د عادي، بې رهګیرۍ توکو لپاره؛ مالک ته مجاز.'
  },
  en: {
    direct: 'Direct transfer',
    dispatch: 'Dispatch and receive',
    draft: 'Approval draft',
    directHelp:
      'Record only after physical handover. Both warehouse balances change atomically.',
    dispatchHelp:
      'Stock leaves the source now and enters the destination after receipt.',
    draftHelp:
      'This draft does not change stock. The specialist online approval workflow is required.',
    previewHelp: 'The number is not reserved until registration.',
    autoCode: 'Automatic number',
    source: 'Source',
    destination: 'Destination',
    selectBranch: 'Select branch',
    selectWarehouse: 'Select warehouse',
    selectProduct: 'Select product',
    available: 'Available to transfer',
    quantity: 'Quantity',
    add: 'Add',
    remove: 'Remove',
    search: 'Product name or code',
    invalidQuantity:
      'Enter a quantity within the available stock and unit precision.',
    emptyOptions: 'No eligible stock to transfer.',
    emptyDest: 'No eligible destination.',
    receive: 'Receive all remaining items',
    receiveHelp: 'Confirm only items physically received.',
    success: 'Transfer recorded.',
    advanced: 'Specialist operations',
    unavailable: 'This operation is not currently permitted.',
    retry: 'Retry the same request',
    uncertain:
      'The result was not confirmed. Retry the same request or check history before creating another.',
    closeReview: 'Close and review history',
    incoming: 'Incoming',
    outgoing: 'Outgoing',
    unknown: 'Name unavailable',
    confirmed: 'I confirm the items, quantities and destination.',
    noLines: 'Add items.',
    localOnly: 'For ordinary untracked stock and authorized owners.'
  },
  fa: {
    direct: 'انتقال مستقیم',
    dispatch: 'ارسال و دریافت',
    draft: 'پیش‌نویس برای تأیید',
    directHelp:
      'فقط پس از تحویل فیزیکی ثبت کنید. موجودی هر دو گدام هم‌زمان تغییر می‌کند.',
    dispatchHelp: 'موجودی از مبدأ کم و پس از دریافت به مقصد اضافه می‌شود.',
    draftHelp:
      'این پیش‌نویس موجودی را تغییر نمی‌دهد و به گردش تخصصی تأیید آنلاین نیاز دارد.',
    previewHelp: 'شماره تا زمان ثبت رزرو نمی‌شود.',
    autoCode: 'شماره خودکار',
    source: 'مبدأ',
    destination: 'مقصد',
    selectBranch: 'شعبه را انتخاب کنید',
    selectWarehouse: 'گدام را انتخاب کنید',
    selectProduct: 'جنس را انتخاب کنید',
    available: 'موجودی قابل انتقال',
    quantity: 'مقدار',
    add: 'افزودن',
    remove: 'حذف',
    search: 'نام یا کد جنس',
    invalidQuantity: 'مقدار را مطابق دقت واحد و موجودی قابل استفاده وارد کنید.',
    emptyOptions: 'جنس قابل انتقال وجود ندارد.',
    emptyDest: 'گدام مقصد مناسب وجود ندارد.',
    receive: 'دریافت تمام اقلام باقی‌مانده',
    receiveHelp: 'فقط اجناسی را تأیید کنید که واقعاً دریافت شده‌اند.',
    success: 'انتقال ثبت شد.',
    advanced: 'عملیات تخصصی',
    unavailable: 'این عملیات فعلاً مجاز نیست.',
    retry: 'تلاش مجدد با همان درخواست',
    uncertain:
      'نتیجه تأیید نشد. همان درخواست را تکرار کنید یا پیش از ثبت جدید تاریخچه را بررسی کنید.',
    closeReview: 'بستن و بررسی تاریخچه',
    incoming: 'ورودی',
    outgoing: 'خروجی',
    unknown: 'نام در دسترس نیست',
    confirmed: 'اقلام، مقدار و مقصد را تأیید می‌کنم.',
    noLines: 'اجناس را اضافه کنید.',
    localOnly: 'برای اجناس عادی بدون رهگیری و مالک دارای مجوز.'
  }
} as const

export function transferText(language: string) {
  return transferCopy[navigationLanguage(language.toLowerCase())]
}
