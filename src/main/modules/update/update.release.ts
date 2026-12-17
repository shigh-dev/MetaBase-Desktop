// src/main/modules/update/update.release.ts

import { Provider, type UpdateInfo } from 'electron-updater'
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider'

import { artifact, releaseRoot, stable } from './update.config'
import { decodeRelease, type Release } from './update.integrity'
import { fetchManifest, trustedUrl } from './update.transport'
import { UpdateFault } from './update.state'

type SignedProviderConstructor = new (
  options: unknown,
  updater: unknown,
  runtimeOptions: ProviderRuntimeOptions,
) => Provider<UpdateInfo>

export function compareVersion(a: string, b: string): number {
  if (!stable.test(a) || !stable.test(b)) {
    throw new UpdateFault(
      'UPDATE_CONFIG',
      'INVALID_LOCAL_VERSION',
    )
  }

  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)

  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) {
      return left[i] - right[i]
    }
  }

  return 0
}

export function installerUrl(release: Release): URL {
  if (!stable.test(release.version)) {
    throw new UpdateFault(
      'UPDATE_INVALID',
      'INVALID_RELEASE_VERSION',
    )
  }

  return trustedUrl(
    releaseRoot +
      '/download/v' +
      release.version +
      '/' +
      artifact(release.version),
  )
}

export async function getSignedRelease(): Promise<Release> {
  if (
    String(releaseRoot) !==
    'https://github.com/shigh-dev/MetaBase-Releases/releases'
  ) {
    throw new UpdateFault(
      'UPDATE_CONFIG',
      'RELEASE_REPOSITORY',
    )
  }

  const raw = await fetchManifest(
    releaseRoot + '/latest/download/metabase-update.json',
  )

  try {
    return Object.freeze(decodeRelease(raw))
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'UPDATE_CONFIG'
    ) {
      throw new UpdateFault(
        'UPDATE_CONFIG',
        'RELEASE_KEY',
      )
    }

    throw new UpdateFault(
      'UPDATE_INVALID',
      'MANIFEST_SIGNATURE_OR_SCHEMA',
    )
  }
}


export function providerFor(
  release: Release,
): SignedProviderConstructor {
  return class SignedProvider extends Provider<UpdateInfo> {
    constructor(
      _options: unknown,
      _updater: unknown,
      options: ProviderRuntimeOptions,
    ) {
      super({
        ...options,
        isUseMultipleRangeRequest: false,
      })
    }

    override async getLatestVersion(): Promise<UpdateInfo> {
      const path = artifact(release.version)

      return {
        version: release.version,
        path,
        sha512: release.sha512,
        releaseDate: release.date,
        releaseNotes: release.notes,
        files: [
          {
            url: path,
            sha512: release.sha512,
            size: release.size,
          },
        ],
      }
    }

    override resolveFiles(info: UpdateInfo) {
      const file = info.files[0]

      if (
        info.version !== release.version ||
        info.files.length !== 1 ||
        file?.sha512 !== release.sha512 ||
        file?.size !== release.size ||
        file?.url !== artifact(release.version)
      ) {
        throw new UpdateFault(
          'UPDATE_INVALID',
          'PROVIDER_MISMATCH',
        )
      }

      return [
        {
          info: file,
          url: installerUrl(release),
        },
      ]
    }
  }
}