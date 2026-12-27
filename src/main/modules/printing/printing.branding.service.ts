import { app, nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import { open, lstat, realpath } from 'node:fs/promises'
import {
  join,
  resolve,
  relative,
  isAbsolute,
  sep
} from 'node:path'

import { connectDatabase } from '../../database/client'

import {
  RpcFault,
  type RpcContext
} from '../../platform/ipc/rpc-router'

import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintBranding } from '../../../shared/contracts/printing/printing-document'

import { printingActor } from './printing.security'
import { PRINT_LAYOUT_LIMITS } from './printing.layout'

type BrandingScope = Pick<
  PrintSource,
  'legalEntityId' | 'branchId'
>

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const pngSignature = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10
])

async function loadLogo(
  tenantId: string,
  deviceId: string,
  entityId: string,
  branchId: string,
  id: string,
  profileUserId?: string
): Promise<string | undefined> {
  if (profileUserId && !uuid.test(id)) {
    return
  }

  const db = await connectDatabase()

  const asset = await db.mediaAsset.findFirst({
    where: {
      id,
      kind: 'IMAGE',
      status: 'READY',
      deletedAt: null,
      archivedAt: null,

      ...(profileUserId
        ? {
            ownerUserId: profileUserId,
            ownershipScope: 'USER' as const,
            visibility: 'PRIVATE' as const,
            tenantId: null,
            legalEntityId: null,
            branchId: null
          }
        : {
            tenantId,
            OR: [
              { legalEntityId: null },
              { legalEntityId: entityId }
            ],
            AND: [
              {
                OR: [
                  { branchId: null },
                  { branchId }
                ]
              }
            ]
          })
    },

    select: {
      sha256: true,
      mimeType: true,
      metadataStripped: true,
      width: true,
      height: true,

      storageLocations: {
        where: {
          deviceId,
          backend: 'LOCAL_DEVICE',
          status: 'AVAILABLE',
          mediaVariantId: null,
          deletedAt: null,

          ...(profileUserId
            ? {
                storageNamespace: 'user-profile',
                storageKey: {
                  in: [
                    `user-profile/${id}.jpg`,
                    `user-profile/${id}.png`
                  ]
                },
                isPrimary: true
              }
            : {})
        },

        select: {
          storageKey: true,
          sizeBytes: true,
          contentSha256: true
        },

        take: 2
      }
    }
  })

  if (
    !asset?.sha256 ||
    (
      asset.mimeType !== 'image/png' &&
      asset.mimeType !== 'image/jpeg'
    ) ||
    asset.storageLocations.length !== 1
  ) {
    return
  }

  if (
    !asset.width ||
    !asset.height ||
    asset.width < 1 ||
    asset.height < 1 ||
    asset.width * asset.height > 12_000_000
  ) {
    return
  }

  const storage = asset.storageLocations[0]

  if (
    !storage ||
    !storage.contentSha256 ||
    storage.contentSha256 !== asset.sha256 ||
    !storage.sizeBytes ||
    storage.sizeBytes > 2_000_000n ||
    storage.sizeBytes <= 0n
  ) {
    return
  }

  const key = storage.storageKey.replace(/\\/g, '/')

  const extension =
    asset.mimeType === 'image/png' ? 'png' : 'jpg'

  if (
    profileUserId &&
    key !== `user-profile/${id}.${extension}`
  ) {
    return
  }

  if (
    !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(key) ||
    key.split('/').some(part =>
      part === '.' || part === '..'
    )
  ) {
    return
  }

  try {
    const root = await realpath(
      join(app.getPath('userData'), 'media')
    )

    const path = resolve(root, key)
    const actual = await realpath(path)
    const rel = relative(root, actual)

    if (
      !rel ||
      isAbsolute(rel) ||
      rel === '..' ||
      rel.startsWith('..' + sep) ||
      actual !== path
    ) {
      return
    }

    const stat = await lstat(path)

    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      BigInt(stat.size) !== storage.sizeBytes
    ) {
      return
    }

    const file = await open(path, 'r')

    let bytes: Buffer

    try {
      const info = await file.stat()

      if (
        !info.isFile() ||
        info.size !== stat.size
      ) {
        return
      }

      bytes = Buffer.alloc(info.size)

      let offset = 0

      while (offset < bytes.length) {
        const result = await file.read(
          bytes,
          offset,
          bytes.length - offset,
          offset
        )

        if (!result.bytesRead) {
          return
        }

        offset += result.bytesRead
      }

      if ((await file.stat()).size !== info.size) {
        return
      }
    } finally {
      await file.close()
    }

    if (
      createHash('sha256')
        .update(bytes)
        .digest('hex') !== asset.sha256
    ) {
      return
    }

    if (
      asset.mimeType === 'image/png' &&
      !bytes.subarray(0, 8).equals(pngSignature)
    ) {
      return
    }

    if (
      asset.mimeType === 'image/jpeg' &&
      (bytes[0] !== 0xff || bytes[1] !== 0xd8)
    ) {
      return
    }

    const image = nativeImage.createFromBuffer(bytes)

    if (image.isEmpty()) {
      return
    }

    const size = image.getSize()

    if (
      size.width < 1 ||
      size.height < 1 ||
      size.width * size.height > 12_000_000
    ) {
      return
    }

    // Reuse the exact sanitized profile image when possible.
    // PNG remains PNG, preserving its alpha channel.
    if (profileUserId && asset.metadataStripped) {
      const exact =
        `data:${asset.mimeType};base64,${bytes.toString('base64')}`

      if (exact.length <= PRINT_LAYOUT_LIMITS.logoChars) {
        return exact
      }
    }

    // Bounded fallback for larger images without flattening PNG.
    for (const edge of [512, 400, 320, 256, 192, 144, 96, 64]) {
      const scale = Math.min(
        1,
        edge / Math.max(size.width, size.height)
      )

      const width = Math.max(
        1,
        Math.round(size.width * scale)
      )

      const height = Math.max(
        1,
        Math.round(size.height * scale)
      )

      const resized =
        width === size.width && height === size.height
          ? image
          : image.resize({
              width,
              height,
              quality: 'best'
            })

      const jpeg =
        !!profileUserId &&
        asset.mimeType === 'image/jpeg'

      const encoded = jpeg
        ? resized.toJPEG(85)
        : resized.toPNG()

      const mime = jpeg
        ? 'image/jpeg'
        : 'image/png'

      const url =
        `data:${mime};base64,${encoded.toString('base64')}`

      if (
        encoded.length &&
        url.length <= PRINT_LAYOUT_LIMITS.logoChars
      ) {
        return url
      }
    }

    return undefined
  } catch {
    return undefined
  }
}

async function profileLogo(
  actor: Awaited<ReturnType<typeof printingActor>>,
  scope: BrandingScope
): Promise<string | undefined> {
  const db = await connectDatabase()

  const read = () =>
    db.userProfile.findUnique({
      where: {
        userId: actor.userId
      },
      select: {
        status: true,
        archivedAt: true,
        avatarMediaAssetId: true,
        avatarRevision: true
      }
    })

  for (let attempt = 0; attempt < 2; attempt++) {
    const profile = await read()

    if (
      !profile ||
      profile.archivedAt ||
      profile.status === 'ARCHIVED' ||
      !profile.avatarMediaAssetId
    ) {
      return undefined
    }

    const url = await loadLogo(
      actor.tenantId,
      actor.deviceId,
      scope.legalEntityId,
      scope.branchId,
      profile.avatarMediaAssetId,
      actor.userId
    )

    const current = await read()

    if (
      current &&
      !current.archivedAt &&
      current.status !== 'ARCHIVED' &&
      current.avatarMediaAssetId ===
        profile.avatarMediaAssetId &&
      current.avatarRevision ===
        profile.avatarRevision
    ) {
      return url
    }
  }

  return undefined
}

export async function resolvePrintBranding(
  ctx: RpcContext,
  source: BrandingScope
): Promise<PrintBranding> {
  const actor = await printingActor(ctx)
  const db = await connectDatabase()

  const branch = await db.branch.findFirst({
    where: {
      tenantId: actor.tenantId,
      id: source.branchId,
      legalEntityId: source.legalEntityId,
      status: 'ACTIVE',
      archivedAt: null,

      legalEntity: {
        status: 'ACTIVE',
        archivedAt: null
      }
    },

    select: {
      name: true,

      branchProfile: {
        select: {
          displayName: true,
          publicPhone: true,
          publicEmail: true,
          logoMediaAssetId: true,
          archivedAt: true,

          addresses: {
            where: {
              status: 'ACTIVE',
              archivedAt: null
            },
            orderBy: [
              { isPrimary: 'desc' },
              { sortOrder: 'asc' }
            ],
            take: 1,
            select: {
              addressLine1: true,
              city: true,
              province: true
            }
          }
        }
      },

      legalEntity: {
        select: {
          name: true,

          businessProfile: {
            select: {
              displayName: true,
              publicPhone: true,
              publicEmail: true,
              logoMediaAssetId: true,
              archivedAt: true,

              addresses: {
                where: {
                  status: 'ACTIVE',
                  archivedAt: null
                },
                orderBy: [
                  { isPrimary: 'desc' },
                  { sortOrder: 'asc' }
                ],
                take: 1,
                select: {
                  addressLine1: true,
                  city: true,
                  province: true
                }
              }
            }
          }
        }
      }
    }
  })

  if (!branch) {
    throw new RpcFault('ACCESS_DENIED')
  }

  const bp = branch.branchProfile?.archivedAt
    ? null
    : branch.branchProfile

  const ep = branch.legalEntity.businessProfile?.archivedAt
    ? null
    : branch.legalEntity.businessProfile

  const address = bp?.addresses[0] ?? ep?.addresses[0]

  const logo =
    bp?.logoMediaAssetId ??
    ep?.logoMediaAssetId

  const name =
    ep?.displayName ||
    branch.legalEntity.name

  const lines = [
    bp?.displayName || branch.name,

    address
      ? [
          address.addressLine1,
          address.city,
          address.province
        ].filter(Boolean).join(' · ')
      : null,

    bp?.publicPhone || ep?.publicPhone,
    bp?.publicEmail || ep?.publicEmail
  ]
    .filter(
      (value): value is string =>
        !!value && value !== name
    )
    .map(value => value.slice(0, 500))

  // The authenticated user's profile image has priority.
  const avatar = await profileLogo(actor, source)

  // Retain existing business-logo behavior as a fallback.
  const logoDataUrl = avatar ?? (
    logo
      ? await loadLogo(
          actor.tenantId,
          actor.deviceId,
          source.legalEntityId,
          source.branchId,
          logo
        )
      : undefined
  )

  const current = await printingActor(ctx)

  if (
    current.userId !== actor.userId ||
    current.tenantId !== actor.tenantId ||
    current.deviceId !== actor.deviceId ||
    current.sessionId !== actor.sessionId
  ) {
    throw new RpcFault('ACCESS_DENIED')
  }

  return {
    name,
    lines,
    ...(logoDataUrl ? { logoDataUrl } : {})
  }
}