// src/renderer/src/components/ui/UiTooltip.tsx
import { useId } from 'react'
import type { ReactElement } from 'react'
// The caller supplies an accessible control and uses the returned described-by ID.
export function UiTooltip({text,children}:{text:string;children:(describedBy:string)=>ReactElement}):React.JSX.Element{
  const id=useId()
  return <span className="mb-ui-tooltip">{children(id)}<span role="tooltip" id={id} className="mb-ui-tooltip-content">{text}</span></span>
}
