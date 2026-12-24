// src\renderer\src\features\payments\PaymentsWorkspace.tsx
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  WorkspaceBranch,
  WorkspaceContextResult,
} from "../../../../shared/contracts/workspace";
import type { PaymentBranchScope } from "../../../../shared/contracts/payments/payment-common";
import { registerFeatureTranslations } from "../../i18n";
import en from "../../i18n/payments/en";
import fa from "../../i18n/payments/fa";
import ps from "../../i18n/payments/ps";
import WorkspaceLayout from "../workspace/WorkspaceLayout";
import PartyAccountsPanel from "./components/PartyAccountsPanel";
import CashLedgerPanel from "./components/CashLedgerPanel";
import PaymentHistoryPanel from "./components/PaymentHistoryPanel";
import { useSearchParams } from "react-router";
import { History, Users, Wallet } from "lucide-react";
import { financialButton } from "./components/AllocationEditor";
import { isPaymentId } from "../../../../shared/contracts/payments/payment-common";
export interface PaymentsPanelProps {
  readonly scope: PaymentBranchScope;
  readonly permitted: (permission: string) => boolean;
  readonly revision: number;
  readonly refresh: () => void;
}
let translationsRegistered = false;
function ensurePaymentsTranslations(): void {
  if (translationsRegistered) return;
  registerFeatureTranslations("payments", { en, fa, ps });
  translationsRegistered = true;
}
function allowed(
  context: WorkspaceContextResult,
  branch: WorkspaceBranch,
  permission: string,
): boolean {
  return context.permissions.some(
    (item) =>
      item.code === permission &&
      (item.scope === "TENANT" ||
        (item.scope === "LEGAL_ENTITY" &&
          item.legalEntityId === branch.legalEntityId) ||
        (item.scope === "BRANCH" &&
          item.legalEntityId === branch.legalEntityId &&
          item.branchId === branch.id)),
  );
}
function BranchPayments({
  branch,
  context,
}: {
  branch: WorkspaceBranch;
  context: WorkspaceContextResult;
}): React.JSX.Element {
  const {t}=useTranslation("payments");
  const [params]=useSearchParams();
  const partyId=params.get("partyId"),invoiceId=params.get("invoiceId"),side=params.get("side");
  const [pending,setPending]=useState(false);
  const [tab,setTab]=useState<"accounts"|"cash"|"history">("accounts");
  const [revision, setRevision] = useState(0);
  const scope: PaymentBranchScope = {
    legalEntityId: branch.legalEntityId,
    branchId: branch.id,
  };
  const props: PaymentsPanelProps = {
    scope,
    revision,
    permitted: (code) => allowed(context, branch, code),
    refresh: () => setRevision((value) => value + 1),
  };
  const accounts=["payments.receipts.view","payments.disbursements.view","parties.view","parties.sensitive.view","accounting.journals.view"].every(props.permitted);
  const cash=props.permitted("payments.cash.view");
  const history=accounts&&["sales.invoices.view","purchasing.invoices.view"].every(props.permitted);
  const visible=tab==="history"&&history?"history":tab==="cash"&&cash?"cash":accounts?"accounts":cash?"cash":null;
  return <div className="space-y-3">
    <nav className="flex gap-2 flex-wrap">{accounts&&<button type="button" disabled={pending} aria-pressed={visible==="accounts"} className={financialButton+(visible==="accounts"?" border-brand text-brand":"")} onClick={()=>setTab("accounts")}><Users size={16}/>{t("unified.accounts")}</button>}{cash&&<button type="button" disabled={pending} aria-pressed={visible==="cash"} className={financialButton+(visible==="cash"?" border-brand text-brand":"")} onClick={()=>setTab("cash")}><Wallet size={16}/>{t("unified.cash")}</button>}{history&&<button type="button" disabled={pending} aria-pressed={visible==="history"} className={financialButton+(visible==="history"?" border-brand text-brand":"")} onClick={()=>setTab("history")}><History size={16}/>{t("globalHistory.tab")}</button>}</nav>
    {visible==="accounts"&&accounts?<PartyAccountsPanel key={JSON.stringify([partyId,invoiceId,side])} {...props} onPending={setPending} partyId={isPaymentId(partyId)?partyId:undefined} invoiceId={isPaymentId(invoiceId)&&(side==="RECEIVABLE"||side==="PAYABLE")?invoiceId:undefined} side={side==="RECEIVABLE"||side==="PAYABLE"?side:undefined}/>:visible==="cash"&&cash?<CashLedgerPanel {...props}/>:visible==="history"&&history?<PaymentHistoryPanel {...props}/>:<p role="alert">{t("permission")}</p>}
  </div>;
}
export default function PaymentsWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false);
  const { t } = useTranslation("payments");
  useEffect(() => {
    ensurePaymentsTranslations();
    setReady(true);
  }, []);
  if (!ready) return null;
  return (
    <WorkspaceLayout>
      {({ auth, workspace }) => {
        const branches = workspace.branches.filter((branch) =>
          branch.id === workspace.device.branchId && branch.legalEntityId === workspace.device.legalEntityId && ["payments.receipts.view", "payments.disbursements.view", "payments.cash.view"].some((code) => allowed(workspace, branch, code)),
        );
        const branch =
          branches.find((item) => item.id === workspace.activeBranchId) ??
          branches[0] ??
          null;
        return (
          <main className="mx-auto w-full max-w-[1600px] space-y-3 pb-6">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <h1 className="tracking-tight text-xl font-semibold">{t("title")}</h1>
              {branch && <span className="text-sm text-content-secondary">{branch.name}</span>}
            </header>
            {!branch ? (
              <p role="alert">{t("permission")}</p>
            ) : (
              <BranchPayments
                key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
                branch={branch}
                context={workspace}
              />
            )}
          </main>
        );
      }}
    </WorkspaceLayout>
  );
}
