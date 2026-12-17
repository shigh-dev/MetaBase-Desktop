// src/renderer/src/components/ui/UiDataList.tsx
import type { ComponentPropsWithoutRef } from 'react'
export function UiDataList({className='',...props}:ComponentPropsWithoutRef<'ul'>):React.JSX.Element{
  return <ul {...props} className={`min-w-0 list-none divide-y divide-line ${className}`}/>
}
export function UiDataListItem({className='',...props}:ComponentPropsWithoutRef<'li'>):React.JSX.Element{
  return <li {...props} className={`min-w-0 py-2.5 ${className}`}/>
}
