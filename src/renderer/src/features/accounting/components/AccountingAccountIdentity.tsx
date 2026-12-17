// src/renderer/src/features/accounting/components/AccountingAccountIdentity.tsx
export default function AccountingAccountIdentity({code,name,status}:{code:string;name:string;status:string}):React.JSX.Element {
 return <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm text-content"><strong className="font-semibold tabular-nums">{code}</strong> · {name} · {status}</span>
}
