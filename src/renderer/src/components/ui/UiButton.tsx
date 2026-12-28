// src/renderer/src/components/ui/UiButton.tsx
import type { ComponentPropsWithRef, ReactNode } from 'react'
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant,string> = {
  primary:'border-transparent bg-brand text-on-brand hover:bg-brand-hover',
  secondary:'border-line bg-surface text-content hover:bg-surface-hover',
  ghost:'border-transparent text-content-secondary hover:bg-surface-hover hover:text-content',
  danger:'border-line bg-surface text-danger hover:bg-surface-hover'
}
export type UiButtonProps = ComponentPropsWithRef<'button'> & { variant?:Variant; compact?:boolean; icon?:ReactNode }
export function UiButton({ variant='secondary', compact=false, icon, className='', type='button', children, ...props }:UiButtonProps):React.JSX.Element {
  return <button {...props} type={type} className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-app-md border px-2.5 text-sm font-medium leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${compact?'min-h-8':'min-h-9'} ${variants[variant]} ${className}`}>{icon&&<span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center">{icon}</span>}{children}</button>
}
export function UiIconButton({label,icon,className='',...props}:Omit<UiButtonProps,'children'|'aria-label'|'title'> & {label:string;icon:ReactNode}):React.JSX.Element {
  return <UiButton {...props} aria-label={label} title={label} icon={icon} className={`${props.compact?'size-8':'size-9'} !px-0 ${className}`}/>
}
