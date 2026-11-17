// src/main/modules/settings/settings.service.ts

import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService } from '../auth/auth.session'
import { requireActiveLicense } from '../license/license.service'

import type {
  SettingsLanguage,
  SettingsLocale,
  SettingsPreferences,
  SettingsSnapshot,
  SettingsTheme,
  UpdateConfigurationRequest,
  UpdateOrganizationRequest,
  UpdatePreferencesRequest
} from '../../../shared/contracts/settings'

function deny(): never {
  throw new RpcFault('ACCESS_DENIED')
}

function conflict(): never {
  throw new Error('SETTINGS_VERSION_CONFLICT')
}

function languageFromDb(value: string): SettingsLanguage {
  switch (value) {
    case 'PASHTO':
      return 'ps'
    case 'ENGLISH':
      return 'en'
    default:
      return 'fa'
  }
}

function languageToDb(
  value: SettingsLanguage
): 'DARI' | 'PASHTO' | 'ENGLISH' {
  switch (value) {
    case 'ps':
      return 'PASHTO'
    case 'en':
      return 'ENGLISH'
    default:
      return 'DARI'
  }
}

function themeFromDb(value: string): SettingsTheme {
  switch (value) {
    case 'LIGHT':
      return 'light'
    case 'DARK':
      return 'dark'
    default:
      return 'system'
  }
}

function themeToDb(
  value: SettingsTheme
): 'SYSTEM' | 'LIGHT' | 'DARK' {
  switch (value) {
    case 'light':
      return 'LIGHT'
    case 'dark':
      return 'DARK'
    default:
      return 'SYSTEM'
  }
}

function localeFromDb(value: string): SettingsLocale {
  if (value === 'ps-AF' || value === 'en-US') {
    return value
  }

  return 'fa-AF'
}

interface VerifiedSettingsContext {
  userId: string
  tenantId: string
  legalEntityId: string | null
}

async function verifyContext(
  context: RpcContext
): Promise<VerifiedSettingsContext> {
  if (context.principal.kind !== 'session') {
    deny()
  }

  const principal = context.principal

  const session =
    await authSessionService.requireAuthenticated(
      context.senderId
    )

  if (
    principal.userId !== session.userId ||
    principal.tenantId !== session.tenantId ||
    principal.deviceId !== session.deviceId ||
    principal.sessionId !== session.sessionId
  ) {
    deny()
  }

  const license = await requireActiveLicense()

  if (license.tenantId !== session.tenantId) {
    deny()
  }

  const prisma = await connectDatabase()
  const now = new Date()

  const [tenant, membership, user, device] =
    await Promise.all([
      prisma.tenant.findUnique({
        where: { id: session.tenantId },
        select: {
          status: true,
          archivedAt: true
        }
      }),

      prisma.userMembership.findUnique({
        where: {
          tenantId_userId: {
            tenantId: session.tenantId,
            userId: session.userId
          }
        },
        select: {
          id: true,
          status: true,
          expiresAt: true,
          archivedAt: true
        }
      }),

      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          status: true
        }
      }),

      prisma.device.findFirst({
        where: {
          id: session.deviceId,
          tenantId: session.tenantId
        },
        select: {
          status: true,
          trustStatus: true,
          revokedAt: true,
          archivedAt: true,
          requiresReauthentication: true,
          legalEntityId: true,
          branchId: true
        }
      })
    ])

  if (
    !tenant ||
    tenant.status !== 'ACTIVE' ||
    tenant.archivedAt !== null ||
    !user ||
    user.status !== 'ACTIVE' ||
    !membership ||
    membership.id !== session.membershipId ||
    membership.status !== 'ACTIVE' ||
    membership.archivedAt !== null ||
    (
      membership.expiresAt !== null &&
      membership.expiresAt <= now
    ) ||
    !device ||
    device.status !== 'ACTIVE' ||
    device.trustStatus !== 'VERIFIED' ||
    device.revokedAt !== null ||
    device.archivedAt !== null ||
    device.requiresReauthentication
  ) {
    deny()
  }

  if (device.branchId !== null) {
    if (device.legalEntityId === null) {
      deny()
    }

    const branch = await prisma.branch.findFirst({
      where: {
        id: device.branchId,
        tenantId: session.tenantId,
        legalEntityId: device.legalEntityId,
        status: 'ACTIVE',
        archivedAt: null
      },
      select: { id: true }
    })

    if (!branch) {
      deny()
    }
  }

  return {
    userId: session.userId,
    tenantId: session.tenantId,
    legalEntityId: device.legalEntityId
  }
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export class SettingsService {
  async getSnapshot(
    context: RpcContext
  ): Promise<SettingsSnapshot> {
    const verified = await verifyContext(context)
    const prisma = await connectDatabase()

    const [
      tenant,
      configuration,
      legalEntity,
      legalEntityConfiguration,
      preference,
      currencies
    ] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: verified.tenantId },
        select: {
          id: true,
          code: true,
          name: true,
          version: true,
          status: true,
          archivedAt: true
        }
      }),

      prisma.tenantSettings.findUnique({
        where: { tenantId: verified.tenantId },
        select: {
          version: true,
          defaultCurrencyCode: true,
          defaultLocale: true,
          defaultTimeZone: true
        }
      }),

      verified.legalEntityId
        ? prisma.legalEntity.findFirst({
            where: {
              id: verified.legalEntityId,
              tenantId: verified.tenantId,
              status: 'ACTIVE',
              archivedAt: null
            },
            select: {
              id: true,
              code: true,
              name: true,
              legalName: true,
              version: true
            }
          })
        : Promise.resolve(null),

      verified.legalEntityId
        ? prisma.legalEntitySettings.findFirst({
            where: {
              tenantId: verified.tenantId,
              legalEntityId: verified.legalEntityId
            },
            select: {
              version: true,
              defaultCurrencyCode: true,
              functionalCurrencyCode: true,
              defaultLocale: true,
              defaultTimeZone: true
            }
          })
        : Promise.resolve(null),

      prisma.userPreference.upsert({
        where: { userId: verified.userId },
        create: {
          userId: verified.userId
        },
        update: {},
        select: {
          version: true,
          language: true,
          theme: true,
          compactModeEnabled: true,
          defaultPageSize: true,
          showHelpfulTips: true,
          confirmDestructiveActions: true
        }
      }),

      prisma.currency.findMany({
        where: {
          status: 'ACTIVE',
          retiredAt: null
        },
        select: { code: true },
        orderBy: { code: 'asc' }
      })
    ])

    if (
      !tenant ||
      tenant.status !== 'ACTIVE' ||
      tenant.archivedAt !== null ||
      !configuration ||
      (
        verified.legalEntityId !== null &&
        (
          !legalEntity ||
          !legalEntityConfiguration
        )
      )
    ) {
      deny()
    }

    const preferences: SettingsPreferences = {
      version: preference.version,
      language: languageFromDb(preference.language),
      theme: themeFromDb(preference.theme),
      compactModeEnabled: preference.compactModeEnabled,
      defaultPageSize: preference.defaultPageSize,
      showHelpfulTips: preference.showHelpfulTips,
      confirmDestructiveActions:
        preference.confirmDestructiveActions
    }

    return {
      userId: verified.userId,
      tenant: {
        id: tenant.id,
        code: tenant.code,
        name: tenant.name,
        version: tenant.version
      },
      legalEntity,
      configuration: {
        version: configuration.version,
        defaultCurrencyCode:
          configuration.defaultCurrencyCode,
        defaultLocale:
          localeFromDb(configuration.defaultLocale),
        defaultTimeZone:
          configuration.defaultTimeZone
      },
      legalEntityConfiguration:
        legalEntityConfiguration
          ? {
              version: legalEntityConfiguration.version,
              defaultCurrencyCode:
                legalEntityConfiguration.defaultCurrencyCode,
              functionalCurrencyCode:
                legalEntityConfiguration.functionalCurrencyCode,
              defaultLocale:
                localeFromDb(
                  legalEntityConfiguration.defaultLocale
                ),
              defaultTimeZone:
                legalEntityConfiguration.defaultTimeZone
            }
          : null,
      preferences,
      activeCurrencies: currencies.map(
        (currency) => currency.code
      )
    }
  }

  async updatePreferences(
    context: RpcContext,
    request: UpdatePreferencesRequest
  ): Promise<SettingsSnapshot> {
    const verified = await verifyContext(context)
    const prisma = await connectDatabase()

    const data: {
      language?: 'DARI' | 'PASHTO' | 'ENGLISH'
      locale?: string
      theme?: 'SYSTEM' | 'LIGHT' | 'DARK'
      compactModeEnabled?: boolean
      defaultPageSize?: number
      showHelpfulTips?: boolean
      confirmDestructiveActions?: boolean
      version: { increment: number }
    } = {
      version: { increment: 1 }
    }

    if (request.language !== undefined) {
      data.language = languageToDb(request.language)

      data.locale =
        request.language === 'ps'
          ? 'ps-AF'
          : request.language === 'en'
            ? 'en-US'
            : 'fa-AF'
    }

    if (request.theme !== undefined) {
      data.theme = themeToDb(request.theme)
    }

    if (request.compactModeEnabled !== undefined) {
      data.compactModeEnabled =
        request.compactModeEnabled
    }

    if (request.defaultPageSize !== undefined) {
      data.defaultPageSize = request.defaultPageSize
    }

    if (request.showHelpfulTips !== undefined) {
      data.showHelpfulTips = request.showHelpfulTips
    }

    if (
      request.confirmDestructiveActions !== undefined
    ) {
      data.confirmDestructiveActions =
        request.confirmDestructiveActions
    }

    const updated = await prisma.userPreference.updateMany({
      where: {
        userId: verified.userId,
        version: request.version
      },
      data
    })

    if (updated.count !== 1) {
      conflict()
    }

    return this.getSnapshot(context)
  }

  async updateOrganization(
    context: RpcContext,
    request: UpdateOrganizationRequest
  ): Promise<SettingsSnapshot> {
    const verified = await verifyContext(context)
    const prisma = await connectDatabase()

    if (
      request.legalEntity !== null &&
      request.legalEntity.id !== verified.legalEntityId
    ) {
      deny()
    }

    await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.updateMany({
        where: {
          id: verified.tenantId,
          version: request.tenant.version,
          status: 'ACTIVE',
          archivedAt: null
        },
        data: {
          name: normalizeName(request.tenant.name),
          updatedById: verified.userId,
          version: { increment: 1 }
        }
      })

      if (tenant.count !== 1) {
        conflict()
      }

      if (request.legalEntity !== null) {
        const entity = request.legalEntity

        const updated = await tx.legalEntity.updateMany({
          where: {
            id: entity.id,
            tenantId: verified.tenantId,
            version: entity.version,
            status: 'ACTIVE',
            archivedAt: null
          },
          data: {
            name: normalizeName(entity.name),
            legalName:
              entity.legalName === null
                ? null
                : normalizeName(entity.legalName),
            updatedById: verified.userId,
            version: { increment: 1 }
          }
        })

        if (updated.count !== 1) {
          conflict()
        }
      }
    })

    return this.getSnapshot(context)
  }

  async updateConfiguration(
    context: RpcContext,
    request: UpdateConfigurationRequest
  ): Promise<SettingsSnapshot> {
    const verified = await verifyContext(context)
    const prisma = await connectDatabase()

    if (
      (
        request.legalEntity !== null &&
        verified.legalEntityId === null
      )
    ) {
      deny()
    }

    const requestedCurrencies = [
      request.tenant.defaultCurrencyCode,
      ...(request.legalEntity
        ? [request.legalEntity.defaultCurrencyCode]
        : [])
    ]

    await prisma.$transaction(async (tx) => {
      const currencies = await tx.currency.findMany({
        where: {
          code: {
            in: [...new Set(requestedCurrencies)]
          },
          status: 'ACTIVE',
          retiredAt: null
        },
        select: { code: true }
      })

      const availableCodes = new Set(
        currencies.map((currency) => currency.code)
      )

      if (
        requestedCurrencies.some(
          (code) => !availableCodes.has(code)
        )
      ) {
        deny()
      }

      const updatedTenant =
        await tx.tenantSettings.updateMany({
          where: {
            tenantId: verified.tenantId,
            version: request.tenant.version
          },
          data: {
            defaultCurrencyCode:
              request.tenant.defaultCurrencyCode,
            defaultLocale:
              request.tenant.defaultLocale,
            defaultTimeZone:
              request.tenant.defaultTimeZone,
            version: { increment: 1 }
          }
        })

      if (updatedTenant.count !== 1) {
        conflict()
      }

      if (
        request.legalEntity &&
        verified.legalEntityId
      ) {
        const updatedLegalEntity =
          await tx.legalEntitySettings.updateMany({
            where: {
              tenantId: verified.tenantId,
              legalEntityId: verified.legalEntityId,
              version: request.legalEntity.version
            },
            data: {
              defaultCurrencyCode:
                request.legalEntity.defaultCurrencyCode,
              defaultLocale:
                request.legalEntity.defaultLocale,
              defaultTimeZone:
                request.legalEntity.defaultTimeZone,
              version: { increment: 1 }
            }
          })

        if (updatedLegalEntity.count !== 1) {
          conflict()
        }
      }
    })

    return this.getSnapshot(context)
  }
}

export const settingsService = new SettingsService()