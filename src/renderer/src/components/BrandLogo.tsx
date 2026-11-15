// src/renderer/src/components/BrandLogo.tsx

import type { ComponentPropsWithoutRef } from 'react'
import metabaseLogo from '../../../../resources/metabase.png'

export type BrandLogoSize =
  | 'xs'
  | 'sm'
  | 'md'
  | 'lg'
  | 'xl'
  | 'responsive'

export interface BrandLogoProps extends Omit<
  ComponentPropsWithoutRef<'img'>,
  'src' | 'srcSet' | 'sizes' | 'width' | 'height'
> {
  size?: BrandLogoSize
  decorative?: boolean
}

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  xs: 'size-6',
  sm: 'size-8',
  md: 'size-11',
  lg: 'size-16',
  xl: 'size-24',
  responsive: 'size-9 sm:size-11 lg:size-14'
}

export default function BrandLogo({
  size = 'md',
  decorative = false,
  alt = 'MetaBase',
  className = '',
  ...props
}: BrandLogoProps): React.JSX.Element {
  return (
    <img
      {...props}
      src={metabaseLogo}
      alt={decorative ? '' : alt}
      aria-hidden={decorative ? true : undefined}
      draggable={false}
      decoding="async"
      className={[
        'block shrink-0 select-none object-contain',
        SIZE_CLASSES[size],
        className
      ].filter(Boolean).join(' ')}
    />
  )
}