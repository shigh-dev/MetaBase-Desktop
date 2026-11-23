// src\main\modules\accounting\accounting.accounts.lifecycle.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isLedgerAccountTransitionRequest } from '../../../shared/contracts/accounting/ledger-account-lifecycle'
import type { LedgerAccountTransitionRequest, LedgerAccountTransitionResult
} from '../../../shared/contracts/accounting/ledger-account-lifecycle'
import { authorizeAccounting, ACCOUNTING_PERMISSIONS, requireAccountingDevice,
  accountingFailure } from './accounting.access'
import { appendAccountingLifecycleAudit } from './accounting.lifecycle.audit'

const selected = { id: true, code: true, status: true, version: true, updatedAt: true
} as const satisfies Prisma.LedgerAccountSelect

async function transition(ctx: RpcContext, input: LedgerAccountTransitionRequest,
  next: 'ACTIVE' | 'INACTIVE'): Promise<LedgerAccountTransitionResult> {
  if (!isLedgerAccountTransitionRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorizeAccounting(ctx, ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE, input.legalEntityId)
  const db = await connectDatabase()
  try {
    return await db.$transaction(async tx => {
      await requireAccountingDevice(tx, actor, input.legalEntityId)
      const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        id: input.accountId }
      const account = await tx.ledgerAccount.findFirst({ where, select: {
        id: true, version: true, status: true, type: true, currencyPolicy: true,
        currencyCode: true, isPostable: true, isControlAccount: true,
        isSystemProtected: true, parentLedgerAccountId: true,
        hierarchyDepth: true, isCashAccount: true, isBankAccount: true,
        isTaxAccount: true
      } })
      const expected = next === 'ACTIVE' ? 'DRAFT' : 'ACTIVE'
      if (!account || account.version !== input.expectedVersion || account.status !== expected)
        throw new RpcFault('CONFLICT')
      if (account.isSystemProtected) throw new RpcFault('ACCESS_DENIED')
      if (next === 'ACTIVE') {
        if (account.parentLedgerAccountId) {
          const parent = await tx.ledgerAccount.findFirst({ where: {
            tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
            id: account.parentLedgerAccountId, status: 'ACTIVE', isPostable: false
          }, select: { id: true, hierarchyDepth: true, type: true } })
          if (!parent || parent.hierarchyDepth + 1 !== account.hierarchyDepth ||
              parent.type !== account.type) throw new RpcFault('INVALID_REQUEST')
        }
        if (account.currencyPolicy === 'SPECIFIC_CURRENCY') {
          if (!account.currencyCode) throw new RpcFault('INVALID_REQUEST')
          const currency = await tx.currency.findFirst({ where: {
            code: account.currencyCode, status: 'ACTIVE' }, select: { id: true } })
          if (!currency) throw new RpcFault('INVALID_REQUEST')
        } else if (account.currencyCode !== null) throw new RpcFault('CONFLICT')
        if (account.isCashAccount || account.isBankAccount || account.isTaxAccount ||
            account.isControlAccount) throw new RpcFault('INVALID_REQUEST')
      } else {
        const [children, lines, rules, parties, banks] = await Promise.all([
          tx.ledgerAccount.count({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, parentLedgerAccountId: account.id,
            status: { in: ['DRAFT', 'ACTIVE'] } } }),
          tx.journalLine.count({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, ledgerAccountId: account.id } }),
          tx.postingRule.count({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, ledgerAccountId: account.id } }),
          tx.partyAccount.count({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, ledgerAccountId: account.id } }),
          tx.bankAccount.count({ where: { tenantId: actor.tenantId,
            legalEntityId: input.legalEntityId, ledgerAccountId: account.id } })
        ])
        if (children || lines || rules || parties || banks) throw new RpcFault('CONFLICT')
      }
      const changed = await tx.ledgerAccount.updateMany({ where: {
        ...where, status: expected, version: input.expectedVersion
      }, data: {
        status: next, version: { increment: 1 }, updatedById: actor.userId,
        ...(next === 'ACTIVE' ? { activatedAt: new Date() } : { deactivatedAt: new Date() })
      } })
      if (changed.count !== 1) throw new RpcFault('CONFLICT')
      const result = await tx.ledgerAccount.findFirst({ where, select: selected })
      if (!result || result.status !== next || result.version !== input.expectedVersion + 1)
        throw new RpcFault('CONFLICT')
      await appendAccountingLifecycleAudit(tx, actor, {
        legalEntityId: input.legalEntityId,
        actionCode: next === 'ACTIVE' ? 'LEDGER_ACCOUNT_ACTIVATE' : 'LEDGER_ACCOUNT_DEACTIVATE',
        resourceType: 'LEDGER_ACCOUNT', resourceId: account.id,
        beforeStatus: expected, afterStatus: next,
        beforeVersion: input.expectedVersion, afterVersion: result.version
      })
      return { id: result.id, code: result.code, status: next,
        version: result.version, updatedAt: result.updatedAt.toISOString(),
        postingPerformed: false }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  } catch (error: unknown) { return accountingFailure(error) }
}

export const accountingAccountsLifecycleService = {
  activate: (ctx: RpcContext, input: LedgerAccountTransitionRequest): Promise<LedgerAccountTransitionResult> =>
    transition(ctx, input, 'ACTIVE'),
  deactivate: (ctx: RpcContext, input: LedgerAccountTransitionRequest): Promise<LedgerAccountTransitionResult> =>
    transition(ctx, input, 'INACTIVE')
}
