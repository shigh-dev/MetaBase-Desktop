// src/main/modules/products/products.media.service.ts

import {
  app,
  BrowserWindow,
  dialog,
  nativeImage,
  webContents
} from 'electron'
import {
  createHash,
  randomUUID
} from 'node:crypto'
import {
  lstat,
  mkdir,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import {
  isProductDetailListRequest,
  isProductMediaImportRequest,
  isProductMediaUpdateRequest,
  isProductMediaArchiveRequest,
  isProductMediaReadRequest
} from '../../../shared/contracts/product-details'
import type {
  ProductDetailListRequest,
  ProductDetailListResult,
  ProductMediaRecord,
  ProductMediaImportRequest,
  ProductMediaUpdateRequest,
  ProductMediaArchiveRequest,
  ProductMediaReadRequest,
  ProductMediaReadResult
} from '../../../shared/contracts/product-details'
import {
  PRODUCT_PERMISSIONS,
  authorizeProductOperation
} from './products.permissions'
import {
  productError,
  handleProductWriteError
} from './products.service'

const MAX_INPUT_BYTES = 6 * 1024 * 1024
const MAX_STORED_BYTES = 20 * 1024 * 1024
const MAX_PIXELS = 12_000_000
const THUMBNAIL_SIZE = 320

function sha256(content: Buffer): string {
  return createHash('sha256')
    .update(content)
    .digest('hex')
}

function mediaRoot(): string {
  return join(
    app.getPath('userData'),
    'media',
    'products'
  )
}

function assetDirectory(
  tenantId: string,
  mediaAssetId: string
): string {
  return join(
    mediaRoot(),
    tenantId,
    mediaAssetId
  )
}

function storagePath(
  tenantId: string,
  mediaAssetId: string,
  variant: 'original' | 'thumbnail'
): string {
  return join(
    assetDirectory(tenantId, mediaAssetId),
    `${variant}.png`
  )
}

function storageKey(
  tenantId: string,
  mediaAssetId: string,
  variant: 'original' | 'thumbnail'
): string {
  return `products/${tenantId}/${mediaAssetId}/${variant}.png`
}

function signatureAccepted(bytes: Buffer): boolean {
  const png = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10
  ])
  const jpeg =
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  const webp =
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'

  return (
    bytes.subarray(0, 8).equals(png) ||
    jpeg ||
    webp
  )
}

function prepareImage(
  bytes: Buffer
): {
  original: Buffer
  thumbnail: Buffer
  width: number
  height: number
} {
  if (!signatureAccepted(bytes)) {
    productError('PRODUCT_MEDIA_FORMAT_UNSUPPORTED')
  }

  const image = nativeImage.createFromBuffer(bytes)

  if (image.isEmpty()) {
    productError('PRODUCT_MEDIA_DECODE_FAILED')
  }

  const { width, height } = image.getSize()

  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > MAX_PIXELS
  ) {
    productError('PRODUCT_MEDIA_DIMENSIONS_INVALID')
  }

  const original = image.toPNG()

  if (
    original.length === 0 ||
    original.length > MAX_STORED_BYTES
  ) {
    productError('PRODUCT_MEDIA_TOO_LARGE')
  }

  const ratio = Math.min(
    1,
    THUMBNAIL_SIZE / Math.max(width, height)
  )

  const resized = image.resize({
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    quality: 'good'
  })

  const thumbnail = resized.toPNG()

  if (
    thumbnail.length === 0 ||
    thumbnail.length > MAX_STORED_BYTES
  ) {
    productError('PRODUCT_MEDIA_PROCESSING_FAILED')
  }

  return {
    original,
    thumbnail,
    width,
    height
  }
}

function toRecord(row: {
  id: string
  productId: string | null
  productVariantId: string | null
  status: ProductMediaRecord['status']
  originalFileName: string | null
  displayName: string | null
  caption: string | null
  altText: string | null
  mimeType: string | null
  width: number | null
  height: number | null
  sizeBytes: bigint | null
  sortOrder: number
  version: number
  createdAt: Date
}): ProductMediaRecord {
  if (row.productId === null) {
    productError('PRODUCT_MEDIA_TARGET_INVALID')
  }
  return {
    id: row.id,
    productId: row.productId,
    productVariantId: row.productVariantId,
    status: row.status,
    originalFileName: row.originalFileName,
    displayName: row.displayName,
    caption: row.caption,
    altText: row.altText,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    sizeBytes: row.sizeBytes?.toString() ?? null,
    sortOrder: row.sortOrder,
    version: row.version,
    createdAt: row.createdAt.toISOString()
  }
}

async function requireProductTarget(
  tenantId: string,
  productId: string,
  variantId: string | null
): Promise<void> {
  const db = await connectDatabase()
  const product = await db.product.findFirst({
    where: { tenantId, id: productId },
    select: {
      id: true,
      status: true,
      isSystemProtected: true
    }
  })

  if (!product) productError('PRODUCT_NOT_FOUND')
  if (
    product.status === 'ARCHIVED' ||
    product.isSystemProtected
  ) {
    productError('PRODUCT_READ_ONLY')
  }

  if (variantId !== null) {
    const variant = await db.productVariant.findFirst({
      where: {
        tenantId,
        productId,
        id: variantId,
        status: { not: 'ARCHIVED' }
      },
      select: { id: true }
    })
    if (!variant) productError('PRODUCT_VARIANT_NOT_FOUND')
  }
}

async function readStoredImage(
  tenantId: string,
  assetId: string,
  variant: 'original' | 'thumbnail',
  expectedSha: string | null
): Promise<Buffer> {
  const path = storagePath(
    tenantId,
    assetId,
    variant
  )
  let info

  try {
    info = await lstat(path)
  } catch {
    productError('PRODUCT_MEDIA_FILE_MISSING')
  }

  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.size < 1 ||
    info.size > MAX_STORED_BYTES
  ) {
    productError('PRODUCT_MEDIA_FILE_UNAVAILABLE')
  }

  const content = await readFile(path)

  if (
    content.length !== info.size ||
    (
      expectedSha !== null &&
      sha256(content) !== expectedSha
    )
  ) {
    productError('PRODUCT_MEDIA_INTEGRITY_FAILED')
  }

  return content
}

export class ProductsMediaService {
  async list(
    context: RpcContext,
    request: ProductDetailListRequest
  ): Promise<ProductDetailListResult<ProductMediaRecord>> {
    if (!isProductDetailListRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )
    const db = await connectDatabase()
    const parent = await db.product.findFirst({
      where: {
        tenantId: actor.tenantId,
        id: request.productId
      },
      select: { id: true }
    })
    if (!parent) productError('PRODUCT_NOT_FOUND')

    const where: Prisma.MediaAssetWhereInput = {
      tenantId: actor.tenantId,
      productId: request.productId,
      ownershipScope: 'TENANT',
      kind: 'IMAGE',
      status: { not: 'DELETED' }
    }

    const [rows, total] = await Promise.all([
      db.mediaAsset.findMany({
        where,
        orderBy: [
          { sortOrder: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' }
        ],
        skip: (request.page - 1) * request.pageSize,
        take: request.pageSize
      }),
      db.mediaAsset.count({ where })
    ])

    return {
      items: rows.map(toRecord),
      total,
      page: request.page,
      pageSize: request.pageSize
    }
  }

  async import(
    context: RpcContext,
    request: ProductMediaImportRequest
  ): Promise<ProductMediaRecord> {
    if (!isProductMediaImportRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }

    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MEDIA_MANAGE
    )
    await requireProductTarget(
      actor.tenantId,
      request.productId,
      request.productVariantId
    )

    const sender = webContents.fromId(context.senderId)
    const owner = sender
      ? BrowserWindow.fromWebContents(sender)
      : null

    if (!owner || owner.isDestroyed()) {
      productError('PRODUCT_MEDIA_WINDOW_INVALID')
    }

    const selection = await dialog.showOpenDialog(
      owner,
      {
        title: 'Select product image',
        properties: ['openFile'],
        filters: [
          {
            name: 'Images',
            extensions: ['png', 'jpg', 'jpeg', 'webp']
          }
        ]
      }
    )

    if (
      selection.canceled ||
      selection.filePaths.length !== 1
    ) {
      productError('PRODUCT_MEDIA_SELECTION_CANCELLED')
    }

    const selectedPath = selection.filePaths[0]
    const info = await lstat(selectedPath)

    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      info.size < 1 ||
      info.size > MAX_INPUT_BYTES
    ) {
      productError('PRODUCT_MEDIA_INPUT_INVALID')
    }

    const input = await readFile(selectedPath)

    if (
      input.length !== info.size ||
      input.length > MAX_INPUT_BYTES
    ) {
      productError('PRODUCT_MEDIA_INPUT_INVALID')
    }

    const prepared = prepareImage(input)

    await requireProductTarget(
      actor.tenantId,
      request.productId,
      request.productVariantId
    )

    const mediaAssetId = randomUUID()
    const mediaVariantId = randomUUID()
    const folder = assetDirectory(
      actor.tenantId,
      mediaAssetId
    )
    const originalPath = storagePath(
      actor.tenantId,
      mediaAssetId,
      'original'
    )
    const thumbnailPath = storagePath(
      actor.tenantId,
      mediaAssetId,
      'thumbnail'
    )
    const originalHash = sha256(prepared.original)
    const thumbnailHash = sha256(prepared.thumbnail)
    const now = new Date()

    await mkdir(folder, { recursive: true })

    try {
      await writeFile(
        originalPath,
        prepared.original,
        { flag: 'wx', mode: 0o600 }
      )
      await writeFile(
        thumbnailPath,
        prepared.thumbnail,
        { flag: 'wx', mode: 0o600 }
      )

      const db = await connectDatabase()

      await db.$transaction(async (tx) => {
        const product = await tx.product.findFirst({
          where: {
            tenantId: actor.tenantId,
            id: request.productId,
            status: { not: 'ARCHIVED' },
            isSystemProtected: false
          },
          select: { id: true }
        })
        if (!product) productError('PRODUCT_READ_ONLY')

        if (request.productVariantId !== null) {
          const variant = await tx.productVariant.findFirst({
            where: {
              tenantId: actor.tenantId,
              productId: request.productId,
              id: request.productVariantId,
              status: { not: 'ARCHIVED' }
            },
            select: { id: true }
          })
          if (!variant) {
            productError('PRODUCT_VARIANT_NOT_FOUND')
          }
        }

        await tx.mediaAsset.create({
          data: {
            id: mediaAssetId,
            tenantId: actor.tenantId,
            productId: request.productId,
            productVariantId: request.productVariantId,
            ownershipScope: 'TENANT',
            kind: 'IMAGE',
            visibility: 'TENANT',
            status: 'READY',
            scanStatus: 'NOT_APPLICABLE',
            originalFileName: basename(selectedPath)
              .replace(/[\u0000-\u001f\u007f]/g, '')
              .slice(0, 180),
            displayName: basename(selectedPath)
              .replace(/[\u0000-\u001f\u007f]/g, '')
              .slice(0, 180),
            mimeType: 'image/png',
            fileExtension: 'png',
            sizeBytes: BigInt(prepared.original.length),
            sha256: originalHash,
            width: prepared.width,
            height: prepared.height,
            orientationNormalized: true,
            metadataStripped: true,
            contentRevision: 1,
            createdById: actor.userId,
            updatedById: actor.userId,
            originDeviceId: actor.deviceId,
            processedAt: now
          }
        })

        await tx.mediaVariant.create({
          data: {
            id: mediaVariantId,
            mediaAssetId,
            variantKey: 'THUMBNAIL',
            kind: 'THUMBNAIL',
            status: 'READY',
            mimeType: 'image/png',
            fileExtension: 'png',
            sizeBytes: BigInt(prepared.thumbnail.length),
            sha256: thumbnailHash,
            width: Math.max(
              1,
              Math.round(
                prepared.width *
                Math.min(
                  1,
                  THUMBNAIL_SIZE /
                    Math.max(prepared.width, prepared.height)
                )
              )
            ),
            height: Math.max(
              1,
              Math.round(
                prepared.height *
                Math.min(
                  1,
                  THUMBNAIL_SIZE /
                    Math.max(prepared.width, prepared.height)
                )
              )
            ),
            sourceRevision: 1,
            recipeVersion: 1,
            createdById: actor.userId,
            originDeviceId: actor.deviceId,
            processedAt: now
          }
        })

        await tx.mediaStorageLocation.createMany({
          data: [
            {
              tenantId: actor.tenantId,
              mediaAssetId,
              mediaVariantId: null,
              deviceId: actor.deviceId,
              createdById: actor.userId,
              backend: 'LOCAL_DEVICE',
              status: 'AVAILABLE',
              locatorKey: `LOCAL:${actor.deviceId}:${mediaAssetId}:ORIGINAL`,
              storageNamespace: 'products',
              storageKey: storageKey(
                actor.tenantId,
                mediaAssetId,
                'original'
              ),
              contentRevision: 1,
              contentSha256: originalHash,
              sizeBytes: BigInt(prepared.original.length),
              isPrimary: true,
              availableAt: now
            },
            {
              tenantId: actor.tenantId,
              mediaAssetId,
              mediaVariantId,
              deviceId: actor.deviceId,
              createdById: actor.userId,
              backend: 'LOCAL_DEVICE',
              status: 'AVAILABLE',
              locatorKey: `LOCAL:${actor.deviceId}:${mediaAssetId}:THUMBNAIL`,
              storageNamespace: 'products',
              storageKey: storageKey(
                actor.tenantId,
                mediaAssetId,
                'thumbnail'
              ),
              contentRevision: 1,
              contentSha256: thumbnailHash,
              sizeBytes: BigInt(prepared.thumbnail.length),
              isPrimary: true,
              availableAt: now
            }
          ]
        })
      }, {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable
      })
    } catch (error) {
      await rm(folder, {
        recursive: true,
        force: true
      })
      handleProductWriteError(error)
    }

    const db = await connectDatabase()
    const saved = await db.mediaAsset.findFirst({
      where: {
        tenantId: actor.tenantId,
        productId: request.productId,
        id: mediaAssetId
      }
    })
    if (!saved) productError('PRODUCT_MEDIA_NOT_FOUND')
    return toRecord(saved)
  }

  async update(
    context: RpcContext,
    request: ProductMediaUpdateRequest
  ): Promise<ProductMediaRecord> {
    if (!isProductMediaUpdateRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MEDIA_MANAGE
    )
    await requireProductTarget(
      actor.tenantId,
      request.productId,
      null
    )

    const db = await connectDatabase()
    const updated = await db.mediaAsset.updateMany({
      where: {
        tenantId: actor.tenantId,
        id: request.mediaAssetId,
        productId: request.productId,
        ownershipScope: 'TENANT',
        kind: 'IMAGE',
        status: 'READY',
        version: request.version
      },
      data: {
        caption: request.caption?.trim() ?? null,
        altText: request.altText?.trim() ?? null,
        sortOrder: request.sortOrder,
        updatedById: actor.userId,
        version: { increment: 1 }
      }
    })
    if (updated.count !== 1) {
      productError('PRODUCT_MEDIA_VERSION_CONFLICT')
    }

    const saved = await db.mediaAsset.findFirst({
      where: {
        tenantId: actor.tenantId,
        productId: request.productId,
        id: request.mediaAssetId
      }
    })
    if (!saved) productError('PRODUCT_MEDIA_NOT_FOUND')
    return toRecord(saved)
  }

  async archive(
    context: RpcContext,
    request: ProductMediaArchiveRequest
  ): Promise<ProductMediaRecord> {
    if (!isProductMediaArchiveRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.MEDIA_MANAGE
    )
    await requireProductTarget(
      actor.tenantId,
      request.productId,
      null
    )

    const db = await connectDatabase()
    const updated = await db.mediaAsset.updateMany({
      where: {
        tenantId: actor.tenantId,
        id: request.mediaAssetId,
        productId: request.productId,
        ownershipScope: 'TENANT',
        kind: 'IMAGE',
        status: 'READY',
        version: request.version
      },
      data: {
        status: 'ARCHIVED',
        archivedAt: new Date(),
        updatedById: actor.userId,
        version: { increment: 1 }
      }
    })
    if (updated.count !== 1) {
      productError('PRODUCT_MEDIA_VERSION_CONFLICT')
    }

    const saved = await db.mediaAsset.findFirst({
      where: {
        tenantId: actor.tenantId,
        productId: request.productId,
        id: request.mediaAssetId
      }
    })
    if (!saved) productError('PRODUCT_MEDIA_NOT_FOUND')
    return toRecord(saved)
  }

  async read(
    context: RpcContext,
    request: ProductMediaReadRequest
  ): Promise<ProductMediaReadResult> {
    if (!isProductMediaReadRequest(request)) {
      productError('PRODUCT_INVALID_REQUEST')
    }
    const actor = await authorizeProductOperation(
      context,
      PRODUCT_PERMISSIONS.VIEW
    )
    const db = await connectDatabase()
    const asset = await db.mediaAsset.findFirst({
      where: {
        id: request.mediaAssetId,
        tenantId: actor.tenantId,
        productId: request.productId,
        ownershipScope: 'TENANT',
        kind: 'IMAGE',
        status: 'READY'
      },
      select: {
        id: true,
        sha256: true,
        contentRevision: true
      }
    })
    if (!asset) productError('PRODUCT_MEDIA_NOT_FOUND')

    const thumbnailRequested =
      request.variantKey === 'THUMBNAIL'

    if (
      request.variantKey !== undefined &&
      !thumbnailRequested &&
      request.variantKey !== 'ORIGINAL'
    ) {
      productError('PRODUCT_MEDIA_VARIANT_INVALID')
    }

    let variantId: string | null = null

    if (thumbnailRequested) {
      const variant = await db.mediaVariant.findFirst({
        where: {
          mediaAssetId: asset.id,
          variantKey: 'THUMBNAIL',
          kind: 'THUMBNAIL',
          status: 'READY',
          sourceRevision: asset.contentRevision
        },
        select: { id: true }
      })
      if (!variant) productError('PRODUCT_MEDIA_VARIANT_NOT_FOUND')
      variantId = variant.id
    }

    const location = await db.mediaStorageLocation.findFirst({
      where: {
        tenantId: actor.tenantId,
        mediaAssetId: asset.id,
        mediaVariantId: variantId,
        deviceId: actor.deviceId,
        backend: 'LOCAL_DEVICE',
        status: 'AVAILABLE',
        storageNamespace: 'products',
        storageKey: storageKey(
          actor.tenantId,
          asset.id,
          thumbnailRequested ? 'thumbnail' : 'original'
        )
      },
      select: {
        contentSha256: true,
        contentRevision: true
      }
    })
    if (
      !location ||
      location.contentRevision !== asset.contentRevision
    ) {
      productError('PRODUCT_MEDIA_LOCAL_COPY_UNAVAILABLE')
    }

    const buffer = await readStoredImage(
      actor.tenantId,
      asset.id,
      thumbnailRequested ? 'thumbnail' : 'original',
      location.contentSha256 ??
        (thumbnailRequested ? null : asset.sha256)
    )

    return {
      mimeType: 'image/png',
      base64: buffer.toString('base64')
    }
  }
}

export const productsMediaService =
  new ProductsMediaService()