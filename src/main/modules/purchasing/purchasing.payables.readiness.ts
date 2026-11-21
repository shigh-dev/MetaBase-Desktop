// src\main\modules\purchasing\purchasing.payables.readiness.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { isPurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { PurchasingActor } from './purchasing.permission-definitions'

export async function checkPurchasePayableAccountReadiness(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  input: { readonly legalEntityId: string; readonly supplierPartyId: string;
    readonly currencies: readonly string[] }
): Promise<readonly PurchaseCurrency[]> {
  const missing: PurchaseCurrency[] = []
  for (const currencyCode of [...new Set(input.currencies)]) {
    if (!isPurchaseCurrency(currencyCode)) continue
    const [account, currency] = await Promise.all([
      tx.partyAccount.findFirst({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        partyId: input.supplierPartyId, currencyCode,
        accountType: 'PAYABLE', status: 'ACTIVE'
      }, select: { id: true } }),
      tx.currency.findFirst({ where: { code: currencyCode, status: 'ACTIVE' },
        select: { code: true } })
    ])
    if (!account || !currency) missing.push(currencyCode)
  }
  return missing
}
