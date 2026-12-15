// src/renderer/src/features/accounting/components/AccountingAccountIdentity.tsx
export default function AccountingAccountIdentity({code,name,status}:{code:string;name:string;status:string}):React.JSX.Element {
 return <span><strong>{code}</strong> · {name} · {status}</span>
}
