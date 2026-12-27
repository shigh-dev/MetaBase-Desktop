import { useEffect, useState } from 'react'
import { USER_PROFILE_METHODS as METHODS } from '../../../../../shared/contracts/user-profile/user-profile'
import type {
  ProfileImageKind,
  ProfileImageResult
} from '../../../../../shared/contracts/user-profile/user-profile-media'

interface ImageState {
  key: string
  src: string | null
  failed: boolean
}

const validImageDataUrl =
  /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/

export function useProfileImage(
  identity: string,
  kind: ProfileImageKind,
  revision: number,
  present: boolean,
  thumbnail = false
): {
  src: string | null
  failed: boolean
} {
  const key = `${identity}:${kind}:${revision}:${thumbnail}:${present}`

  const [state, setState] = useState<ImageState | null>(null)

  useEffect(() => {
    let active = true

    setState(previous =>
      previous?.key === key ? previous : null
    )

    if (
      !present ||
      !identity ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    ) {
      return
    }

    void window.api.rpc.invoke<ProfileImageResult>(
      METHODS.MEDIA_READ,
      {
        kind,
        revision,
        thumbnail
      }
    ).then(result => {
      if (!active) return

      if (
        result.revision !== revision ||
        (
          result.dataUrl !== null &&
          (
            typeof result.dataUrl !== 'string' ||
            !validImageDataUrl.test(result.dataUrl)
          )
        )
      ) {
        throw new Error('INVALID_PROFILE_IMAGE')
      }

      setState({
        key,
        src: result.dataUrl,
        failed: result.dataUrl === null
      })
    }).catch(() => {
      if (active) {
        setState({
          key,
          src: null,
          failed: true
        })
      }
    })

    return () => {
      active = false
    }
  }, [
    key,
    identity,
    kind,
    revision,
    present,
    thumbnail
  ])

  return state?.key === key
    ? {
        src: state.src,
        failed: state.failed
      }
    : {
        src: null,
        failed: false
      }
}