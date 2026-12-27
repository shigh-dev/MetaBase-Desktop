import { app, BrowserWindow, dialog, nativeImage, webContents } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { connectDatabase } from '../../database/client'
import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import {
  PROFILE_IMAGE_LIMITS as LIMITS,
  type ProfileImageKind,
  type ProfileImageImport,
  type ProfileImageRead,
  type ProfileImageMutation,
  type ProfileImageResult,
  type ProfileImageMutationResult
} from '../../../shared/contracts/user-profile/user-profile-media'
import { assertProfileSession, profileActor } from './user-profile.security'
import { profileForMutation } from './user-profile.service'
import type { Prisma } from '../../../../generated/prisma/client'

type ImageFormat = 'jpg' | 'png'

const namespace = 'user-profile'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

const busyUsers = new Set<string>()

const hash = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

function invalid(): never {
  throw new RpcFault('INVALID_PAYLOAD')
}

function mimeFor(format: ImageFormat): 'image/png' | 'image/jpeg' {
  return format === 'png' ? 'image/png' : 'image/jpeg'
}

function isPng(bytes: Buffer): boolean {
  return bytes.length >= 8 && bytes.subarray(0, 8).equals(pngSignature)
}

function root(): string {
  return join(app.getPath('userData'), 'media', namespace)
}

async function ensureRoot(): Promise<void> {
  for (const path of [join(app.getPath('userData'), 'media'), root()]) {
    await mkdir(path, {
      recursive: true,
      mode: 0o700
    })

    const info = await lstat(path)

    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new RpcFault('UNAVAILABLE')
    }
  }
}

function key(id: string, thumbnail: boolean, format: ImageFormat): string {
  if (!uuid.test(id)) {
    throw new RpcFault('UNAVAILABLE')
  }

  return `${namespace}/${id}${thumbnail ? '-thumb' : ''}.${format}`
}

function pathFor(id: string, thumbnail: boolean, format: ImageFormat): string {
  return join(root(), key(id, thumbnail, format).split('/')[1])
}

async function store(path: string, bytes: Buffer, written: string[]): Promise<void> {
  const file = await open(path, 'wx', 0o600)

  written.push(path)

  try {
    await file.writeFile(bytes)
    await file.sync()
  } finally {
    await file.close()
  }
}

async function boundedRead(path: string, max: number): Promise<Buffer> {
  const entry = await lstat(path)

  if (!entry.isFile() || entry.isSymbolicLink() || entry.size < 1 || entry.size > max) {
    invalid()
  }

  const file = await open(path, 'r')

  try {
    const stat = await file.stat()

    if (!stat.isFile() || stat.size < 1 || stat.size > max || stat.size !== entry.size) {
      invalid()
    }

    const bytes = Buffer.alloc(stat.size)

    let offset = 0

    while (offset < bytes.length) {
      const result = await file.read(bytes, offset, bytes.length - offset, offset)

      if (!result.bytesRead) invalid()

      offset += result.bytesRead
    }

    if ((await file.stat()).size !== stat.size) {
      invalid()
    }

    return bytes
  } finally {
    await file.close()
  }
}

// Validate image dimensions before decoding.
// Unsupported and animated formats are rejected.
export function imageDimensions(bytes: Buffer): [number, number] {
  if (bytes.length >= 33 && isPng(bytes) && bytes.toString('ascii', 12, 16) === 'IHDR') {
    if (bytes.readUInt32BE(8) !== 13) invalid()

    let i = 8

    while (i + 12 <= bytes.length) {
      const size = bytes.readUInt32BE(i)

      if (size > bytes.length - i - 12) invalid()

      const chunk = bytes.toString('ascii', i + 4, i + 8)

      if (chunk === 'acTL') invalid()

      if (chunk === 'IEND') break

      i += size + 12
    }

    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  }

  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2

    const sof = new Set([
      0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
    ])

    while (i + 4 <= bytes.length && bytes[i] === 0xff) {
      while (i < bytes.length && bytes[i] === 0xff) {
        i++
      }

      const marker = bytes[i++]

      if (marker === 0xda || marker === 0xd9 || i + 2 > bytes.length) {
        break
      }

      const length = bytes.readUInt16BE(i)

      if (length < 2 || i + length > bytes.length) {
        invalid()
      }

      if (sof.has(marker)) {
        if (length < 8) invalid()

        return [bytes.readUInt16BE(i + 5), bytes.readUInt16BE(i + 3)]
      }

      i += length
    }
  }

  if (
    bytes.length >= 30 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' &&
    bytes.readUInt32LE(4) + 8 === bytes.length
  ) {
    const type = bytes.toString('ascii', 12, 16)
    const size = bytes.readUInt32LE(16)

    if (size > bytes.length - 20) invalid()

    if (type === 'VP8X' && size >= 10) {
      if (bytes[20] & 2) invalid()

      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1]
    }

    if (type === 'VP8L' && size >= 5 && bytes[20] === 0x2f) {
      const bits = bytes.readUInt32LE(21)

      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
    }

    if (
      type === 'VP8 ' &&
      size >= 10 &&
      bytes[23] === 0x9d &&
      bytes[24] === 1 &&
      bytes[25] === 0x2a
    ) {
      return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff]
    }
  }

  return invalid()
}

export function checkDimensions(w: number, h: number): void {
  if (
    !Number.isSafeInteger(w) ||
    !Number.isSafeInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 8192 ||
    h > 8192 ||
    w * h > LIMITS.maxPixels
  ) {
    invalid()
  }
}

interface Prepared {
  bytes: Buffer
  width: number
  height: number
  quality: number | null
  format: ImageFormat
}

function encode(
  image: ReturnType<typeof nativeImage.createFromBuffer>,
  width: number,
  height: number,
  limit: number,
  format: ImageFormat
): Prepared {
  const scales =
    format === 'png' ? [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1] : [1, 0.8, 0.64, 0.5, 0.4]

  for (const scale of scales) {
    const w = Math.max(1, Math.floor(width * scale))
    const h = Math.max(1, Math.floor(height * scale))

    const resized =
      image.getSize().width === w && image.getSize().height === h
        ? image
        : image.resize({
            width: w,
            height: h,
            quality: 'best'
          })

    // Preserve PNG transparency.
    // Never convert uploaded PNG images to JPEG.
    if (format === 'png') {
      const bytes = resized.toPNG()

      if (bytes.length && bytes.length <= limit) {
        return {
          bytes,
          width: w,
          height: h,
          quality: null,
          format
        }
      }

      continue
    }

    for (const quality of [85, 72, 60, 48, 36]) {
      const bytes = resized.toJPEG(quality)

      if (bytes.length && bytes.length <= limit) {
        return {
          bytes,
          width: w,
          height: h,
          quality,
          format
        }
      }
    }
  }

  return invalid()
}

function prepare(
  bytes: Buffer,
  kind: ProfileImageKind
): {
  main: Prepared
  thumb: Prepared | null
} {
  const [w, h] = imageDimensions(bytes)

  checkDimensions(w, h)

  const preservePng = isPng(bytes)

  const format: ImageFormat = preservePng ? 'png' : 'jpg'

  const image = nativeImage.createFromBuffer(bytes)

  if (image.isEmpty()) invalid()

  const { width, height } = image.getSize()

  checkDimensions(width, height)

  const ratio = kind === 'avatar' ? 1 : 3

  // Keep the complete PNG logo and its aspect ratio.
  // Existing JPEG and WebP cropping behavior is preserved.
  const cropWidth = preservePng ? width : Math.min(width, Math.max(1, Math.floor(height * ratio)))

  const cropHeight = preservePng
    ? height
    : Math.min(height, Math.max(1, Math.floor(cropWidth / ratio)))

  const crop = preservePng
    ? image
    : image.crop({
        x: Math.floor((width - cropWidth) / 2),
        y: Math.floor((height - cropHeight) / 2),
        width: cropWidth,
        height: cropHeight
      })

  const factor = Math.min(1, (kind === 'avatar' ? 512 : 1536) / cropWidth, 512 / cropHeight)

  const main = encode(
    crop,
    Math.max(1, Math.floor(cropWidth * factor)),
    Math.max(1, Math.floor(cropHeight * factor)),
    kind === 'avatar' ? LIMITS.avatarBytes : LIMITS.coverBytes,
    format
  )

  const thumbFactor = Math.min(1, 96 / cropWidth, 96 / cropHeight)

  const thumb =
    kind === 'avatar'
      ? encode(
          crop,
          Math.max(1, Math.floor(cropWidth * thumbFactor)),
          Math.max(1, Math.floor(cropHeight * thumbFactor)),
          LIMITS.thumbnailBytes,
          format
        )
      : null

  return { main, thumb }
}

function imageUpdate(
  kind: ProfileImageKind,
  id: string | null
): Prisma.UserProfileUncheckedUpdateManyInput {
  const now = new Date()

  return kind === 'avatar'
    ? {
        avatarMediaAssetId: id,
        avatarChangedAt: now,
        avatarRevision: { increment: 1 },
        version: { increment: 1 }
      }
    : {
        coverMediaAssetId: id,
        coverChangedAt: now,
        coverRevision: { increment: 1 },
        version: { increment: 1 }
      }
}

async function archiveUnused(
  tx: Prisma.TransactionClient,
  id: string | null,
  userId: string
): Promise<void> {
  if (!id) return

  const asset = await tx.mediaAsset.findUnique({
    where: { id },
    select: {
      ownerUserId: true,
      ownershipScope: true,
      productId: true,
      productVariantId: true,
      _count: {
        select: {
          userProfileAvatars: true,
          userProfileCovers: true,
          userProfilePhotoHistory: true,
          businessProfileLogos: true,
          branchProfileLogos: true,
          attachments: true
        }
      }
    }
  })

  if (
    !asset ||
    asset.ownerUserId !== userId ||
    asset.ownershipScope !== 'USER' ||
    asset.productId ||
    asset.productVariantId ||
    Object.values(asset._count).some((n) => n > 0)
  ) {
    return
  }

  await tx.mediaAsset.updateMany({
    where: {
      id,
      ownerUserId: userId,
      status: 'READY'
    },
    data: {
      status: 'ARCHIVED',
      archivedAt: new Date(),
      updatedById: userId,
      version: { increment: 1 }
    }
  })
}

export const userProfileMediaService = {
  async import(
    context: RpcContext,
    request: ProfileImageImport
  ): Promise<ProfileImageMutationResult> {
    const actor = await profileActor(context)

    if (busyUsers.has(actor.userId)) {
      throw new RpcFault('BUSY')
    }

    busyUsers.add(actor.userId)

    const id = randomUUID()
    const written: string[] = []

    let committed = false

    try {
      const sender = webContents.fromId(context.senderId)

      const owner = sender ? BrowserWindow.fromWebContents(sender) : null

      if (!owner || owner.isDestroyed()) {
        throw new RpcFault('ACCESS_DENIED')
      }

      const title =
        request.language === 'fa'
          ? 'انتخاب تصویر'
          : request.language === 'ps'
            ? 'انځور غوره کړئ'
            : 'Select image'

      const selection = await dialog.showOpenDialog(owner, {
        title,
        properties: ['openFile'],
        filters: [
          {
            name: title,
            extensions: ['jpg', 'jpeg', 'png', 'webp']
          }
        ]
      })

      if (selection.canceled) {
        return { cancelled: true }
      }

      if (selection.filePaths.length !== 1) {
        invalid()
      }

      await profileActor(context)

      const prepared = prepare(
        await boundedRead(selection.filePaths[0], LIMITS.inputBytes),
        request.kind
      )

      await ensureRoot()

      const mainPath = pathFor(id, false, prepared.main.format)

      await store(mainPath, prepared.main.bytes, written)

      if (prepared.thumb) {
        const thumbPath = pathFor(id, true, prepared.thumb.format)

        await store(thumbPath, prepared.thumb.bytes, written)
      }

      await profileActor(context)

      const db = await connectDatabase()

      await db.$transaction(async (tx) => {
        await assertProfileSession(tx, actor)

        const p = await profileForMutation(tx, actor.userId, request.profileVersion)

        const now = new Date()
        const m = prepared.main

        await tx.mediaAsset.create({
          data: {
            id,
            ownerUserId: actor.userId,
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId,
            ownershipScope: 'USER',
            kind: 'IMAGE',
            visibility: 'PRIVATE',
            status: 'READY',
            scanStatus: 'NOT_APPLICABLE',
            mimeType: mimeFor(m.format),
            fileExtension: m.format,
            sizeBytes: BigInt(m.bytes.length),
            sha256: hash(m.bytes),
            width: m.width,
            height: m.height,
            metadataStripped: true,
            processedAt: now
          }
        })

        const storage = async (
          image: Prepared,
          thumbnail: boolean,
          variantId: string | null
        ): Promise<void> => {
          await tx.mediaStorageLocation.create({
            data: {
              mediaAssetId: id,
              mediaVariantId: variantId,
              deviceId: actor.deviceId,
              createdById: actor.userId,
              backend: 'LOCAL_DEVICE',
              status: 'AVAILABLE',
              locatorKey: `PROFILE:${actor.deviceId}:${id}:${thumbnail ? 'THUMB' : 'MAIN'}`,
              storageNamespace: namespace,
              storageKey: key(id, thumbnail, image.format),
              contentSha256: hash(image.bytes),
              sizeBytes: BigInt(image.bytes.length),
              isPrimary: true,
              availableAt: now
            }
          })
        }

        await storage(m, false, null)

        if (prepared.thumb) {
          const t = prepared.thumb

          const variant = await tx.mediaVariant.create({
            data: {
              mediaAssetId: id,
              createdById: actor.userId,
              originDeviceId: actor.deviceId,
              variantKey: 'THUMBNAIL',
              kind: 'THUMBNAIL',
              status: 'READY',
              mimeType: mimeFor(t.format),
              fileExtension: t.format,
              width: t.width,
              height: t.height,
              sizeBytes: BigInt(t.bytes.length),
              sha256: hash(t.bytes),
              quality: t.quality,
              processedAt: now
            },
            select: { id: true }
          })

          await storage(t, true, variant.id)
        }

        const updated = await tx.userProfile.updateMany({
          where: {
            id: p.id,
            version: p.version
          },
          data: imageUpdate(request.kind, id)
        })

        if (updated.count !== 1) {
          throw new RpcFault('CONFLICT')
        }

        await archiveUnused(
          tx,
          request.kind === 'avatar' ? p.avatarMediaAssetId : p.coverMediaAssetId,
          actor.userId
        )
      })

      committed = true

      return { cancelled: false }
    } finally {
      busyUsers.delete(actor.userId)

      if (!committed) {
        await Promise.allSettled(written.map((path) => rm(path, { force: true })))
      }
    }
  },

  async read(context: RpcContext, request: ProfileImageRead): Promise<ProfileImageResult> {
    const actor = await profileActor(context)
    const db = await connectDatabase()

    const profile = await db.userProfile.findUnique({
      where: {
        userId: actor.userId
      },
      select: {
        status: true,
        archivedAt: true,
        avatarMediaAssetId: true,
        coverMediaAssetId: true,
        avatarRevision: true,
        coverRevision: true
      }
    })

    if (profile?.archivedAt || profile?.status === 'ARCHIVED') {
      throw new RpcFault('ACCESS_DENIED')
    }

    const revision =
      request.kind === 'avatar' ? (profile?.avatarRevision ?? 0) : (profile?.coverRevision ?? 0)

    if (revision !== request.revision) {
      throw new RpcFault('CONFLICT')
    }

    const id = request.kind === 'avatar' ? profile?.avatarMediaAssetId : profile?.coverMediaAssetId

    if (!id) {
      return {
        revision,
        dataUrl: null
      }
    }

    const asset = await db.mediaAsset.findFirst({
      where: {
        id,
        ownerUserId: actor.userId,
        ownershipScope: 'USER',
        visibility: 'PRIVATE',
        kind: 'IMAGE',
        status: 'READY',
        archivedAt: null,
        deletedAt: null
      },
      select: {
        sha256: true,
        mimeType: true,
        variants: {
          where: {
            kind: 'THUMBNAIL',
            status: 'READY',
            sourceRevision: 1
          },
          select: {
            id: true,
            sha256: true,
            mimeType: true
          },
          take: 1
        }
      }
    })

    if (!asset || (asset.mimeType !== 'image/jpeg' && asset.mimeType !== 'image/png')) {
      throw new RpcFault('UNAVAILABLE')
    }

    const variant = request.thumbnail ? asset.variants[0] : null

    if (request.thumbnail && !variant) {
      throw new RpcFault('UNAVAILABLE')
    }

    const mime = variant ? variant.mimeType : asset.mimeType

    const format: ImageFormat | null =
      mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : null

    if (!format) {
      throw new RpcFault('UNAVAILABLE')
    }

    const expectedHash = variant ? variant.sha256 : asset.sha256

    const storage = await db.mediaStorageLocation.findFirst({
      where: {
        mediaAssetId: id,
        mediaVariantId: variant?.id ?? null,
        deviceId: actor.deviceId,
        backend: 'LOCAL_DEVICE',
        status: 'AVAILABLE',
        storageNamespace: namespace,
        storageKey: key(id, request.thumbnail, format),
        isPrimary: true,
        deletedAt: null
      },
      select: {
        contentSha256: true,
        sizeBytes: true
      }
    })

    if (!storage || !expectedHash || storage.contentSha256 !== expectedHash) {
      throw new RpcFault('UNAVAILABLE')
    }

    await ensureRoot()

    const bytes = await boundedRead(
      pathFor(id, request.thumbnail, format),
      request.thumbnail
        ? LIMITS.thumbnailBytes
        : request.kind === 'avatar'
          ? LIMITS.avatarBytes
          : LIMITS.coverBytes
    ).catch(() => {
      throw new RpcFault('UNAVAILABLE')
    })

    if (BigInt(bytes.length) !== storage.sizeBytes || hash(bytes) !== expectedHash) {
      throw new RpcFault('UNAVAILABLE')
    }

    if (
      (format === 'png' && !isPng(bytes)) ||
      (format === 'jpg' && (bytes[0] !== 0xff || bytes[1] !== 0xd8))
    ) {
      throw new RpcFault('UNAVAILABLE')
    }

    await profileActor(context)

    const current = await db.userProfile.findUnique({
      where: {
        userId: actor.userId
      },
      select: {
        avatarMediaAssetId: true,
        coverMediaAssetId: true,
        avatarRevision: true,
        coverRevision: true,
        status: true,
        archivedAt: true
      }
    })

    if (
      !current ||
      current.archivedAt ||
      current.status === 'ARCHIVED' ||
      (request.kind === 'avatar'
        ? current.avatarMediaAssetId !== id || current.avatarRevision !== revision
        : current.coverMediaAssetId !== id || current.coverRevision !== revision)
    ) {
      throw new RpcFault('CONFLICT')
    }

    return {
      revision,
      dataUrl: `data:${mimeFor(format)};base64,${bytes.toString('base64')}`
    }
  },

  async remove(
    context: RpcContext,
    request: ProfileImageMutation
  ): Promise<ProfileImageMutationResult> {
    const actor = await profileActor(context)
    const db = await connectDatabase()

    await db.$transaction(async (tx) => {
      await assertProfileSession(tx, actor)

      const p = await profileForMutation(tx, actor.userId, request.profileVersion)

      const id = request.kind === 'avatar' ? p.avatarMediaAssetId : p.coverMediaAssetId

      if (!id) return

      const updated = await tx.userProfile.updateMany({
        where: {
          id: p.id,
          version: p.version
        },
        data: imageUpdate(request.kind, null)
      })

      if (updated.count !== 1) {
        throw new RpcFault('CONFLICT')
      }

      await archiveUnused(tx, id, actor.userId)
    })

    return {
      cancelled: false
    }
  }
}
