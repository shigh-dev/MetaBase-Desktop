// src/renderer/src/features/catalog/components/UnitPresentation.tsx
export function UnitName({name,symbol}:{name:string;symbol:string|null}):React.JSX.Element {
  return <div className="min-w-0 min-w-36"><p className="font-semibold">{name}</p><p className="mt-1 text-xs text-content-muted" dir="ltr">{symbol??'—'}</p></div>
}
export function UnitCode({code}:{code:string}):React.JSX.Element {
  return <code dir="ltr" className="text-xs">{code}</code>
}
