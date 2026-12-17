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
import CustomerDebtsPanel from "./components/CustomerDebtsPanel";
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
  return <CustomerDebtsPanel {...props} />;
}
export default function PaymentsWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false);
  const [branchId, setBranchId] = useState<string | null>(null);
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
          ["payments.receipts.view", "payments.cash.view"].some((code) =>
            allowed(workspace, branch, code),
          ),
        );
        const branch =
          branches.find((item) => item.id === branchId) ??
          branches.find((item) => item.id === workspace.activeBranchId) ??
          branches[0] ??
          null;
        return (
          <main className="mx-auto w-full max-w-[1450px] space-y-3 pb-6">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <h1 className="tracking-tight text-xl font-semibold">{t("title")}</h1>
              {branch && branches.length > 1 && (
                <label className="text-sm">
                  {t("branch")}
                  <select
                    className="mt-1 w-full rounded-app-md border border-line bg-surface px-3 py-2"
                    value={branch.id}
                    onChange={(event) => setBranchId(event.target.value)}
                  >
                    {branches.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.code} · {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
