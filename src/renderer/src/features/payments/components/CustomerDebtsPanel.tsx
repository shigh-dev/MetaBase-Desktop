import { openPrintPreview } from '../../printing/printing.store'
// src/renderer/src/features/payments/components/CustomerDebtsPanel.tsx
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CUSTOMER_DEBT_METHODS as M } from "../../../../../shared/contracts/payments/customer-debts";
import type {
  DebtAccount,
  DebtList,
  DebtReceipt,
  DebtPost,
  DebtCash,
} from "../../../../../shared/contracts/payments/customer-debts";
import type { PaymentsPanelProps } from "../PaymentsWorkspace";
const button =
  "min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50";
const primary =
  "min-h-9 rounded-app-md bg-brand px-3 py-2 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-40";
const panel = "mb-panel min-w-0 rounded-app-md border border-line bg-surface p-3 sm:p-4";
const summary = "cursor-pointer rounded-app-sm py-2 text-sm font-semibold hover:text-brand focus-visible:outline-2 focus-visible:outline-brand";
const input = "w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand";
const invoke = <T,>(method: string, data: unknown) =>
  window.api.rpc.invoke<T>(method, data);
function money(v: string, unit: number, currency: string) {
  const n = BigInt(v),
    a = n < 0n ? -n : n,
    s = 10n ** BigInt(unit);
  return (
    (n < 0n ? "-" : "") +
    (a / s).toLocaleString() +
    (unit ? "." + (a % s).toString().padStart(unit, "0") : "") +
    " " +
    currency
  );
}
function parseAmount(v: string, unit: number): string | null {
  const normalized = v
    .trim()
    .replace(/[۰-۹٠-٩]/g, (c) =>
      String(c.charCodeAt(0) - (c.charCodeAt(0) >= 1776 ? 1776 : 1632)),
    )
    .replace(/٫/g, ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const [a, b = ""] = normalized.split(".");
  if (b.length > unit || a.length > 19) return null;
  const n =
    BigInt(a) * 10n ** BigInt(unit) + BigInt(b.padEnd(unit, "0") || "0");
  return n > 0n && n <= 9223372036854775807n ? n.toString() : null;
}
export default function CustomerDebtsPanel({
  scope,
  permitted,
  revision,
  refresh,
}: PaymentsPanelProps) {
  const { t, i18n } = useTranslation("payments");
  const [data, setData] = useState<DebtList | null>(null),
    [cash, setCash] = useState<DebtCash | null>(null);
  const [selected, setSelected] = useState<string | null>(null),
    [search, setSearch] = useState(""),
    [open, setOpen] = useState(false),
    [activeIndex, setActiveIndex] = useState(-1);
  const [invoice, setInvoice] = useState(""),
    [amount, setAmount] = useState(""),
    [note, setNote] = useState(""),
    [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [receipt, setReceipt] = useState<DebtReceipt | null>(null);
  const [historySearch, setHistorySearch] = useState("");
  const pickerId = useId(),
    picker = useRef<HTMLDivElement>(null),
    searchInput = useRef<HTMLInputElement>(null),
    receiptPanel = useRef<HTMLElement>(null);
  const [paper, setPaper] = useState<"A4" | "A5" | "80mm">("80mm");
  const pending = useRef<DebtPost | null>(null),
    lock = useRef(false);
  const canView = permitted("payments.receipts.view"),
    canManage = permitted("payments.receipts.manage"),
    canCash = permitted("payments.cash.view");
  useEffect(() => {
    let active = true;
    setError("");
    setData(null);
    setCash(null);
    if (canView)
      void invoke<DebtList>(M.LIST, scope)
        .then((x) => {
          if (active) setData(x);
        })
        .catch(() => {
          if (active) setError(t("debtsError"));
        });
    if (canCash)
      void invoke<DebtCash>(M.CASH, scope)
        .then((x) => {
          if (active) setCash(x);
        })
        .catch(() => {
          if (active) setError(t("debtsError"));
        });
    return () => {
      active = false;
    };
  }, [scope.branchId, scope.legalEntityId, revision, canView, canCash, t]);
  const a = data?.accounts.find((x) => x.accountId === selected);
  const fmt = (
    v: string,
    x: Pick<DebtAccount, "minorUnits" | "currencyCode">,
  ) => money(v, x.minorUnits, x.currencyCode);
  const balance = a ? BigInt(a.balanceMinor) : 0n;
  const target = a?.invoices.find((x) => x.id === invoice);
  const max =
    target && BigInt(target.outstandingMinor) < balance
      ? BigInt(target.outstandingMinor)
      : balance;
  const minor = a
    ? full
      ? max.toString()
      : parseAmount(amount, a.minorUnits)
    : null;
  const valid = !!minor && BigInt(minor) > 0n && BigInt(minor) <= max;
  function choose(id: string) {
    if (lock.current || pending.current) return;
    setSelected(id);
    setSearch("");
    setOpen(false);
    setActiveIndex(-1);
    setInvoice("");
    setAmount("");
    setNote("");
    setFull(false);
    setReceipt(null);
  }
  async function post() {
    if (lock.current || !a || !canManage || (!pending.current && !valid))
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    const req = pending.current ?? {
      ...scope,
      accountId: a.accountId,
      amountMinor: minor!,
      expectedBalanceMinor: a.balanceMinor,
      ...(invoice ? { invoiceId: invoice } : {}),
      ...(note.trim() ? { description: note.trim() } : {}),
      idempotencyKey: crypto.randomUUID(),
    };
    pending.current = req;
    try {
      const r = await invoke<DebtReceipt>(M.POST, req);
      pending.current = null;
      setReceipt(r);
      setAmount("");
      setNote("");
      setFull(false);
      setInvoice("");
      refresh();
    } catch {
      setError(t("debtsRetry"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function print(r: DebtReceipt) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const lang = i18n.language.split("-")[0];
      openPrintPreview({documentType:'payments.receipt',legalEntityId:scope.legalEntityId,branchId:scope.branchId,documentId:r.id},{locale:lang==='fa'||lang==='ps'?lang:'en',direction:lang==='en'?'ltr':'rtl',paper});
    } catch {
      setError(t("debtsError"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const sortedReceipts = useMemo(() => (data?.accounts.flatMap((x) => x.receipts) ?? [])
    .sort((a, b) => b.date.localeCompare(a.date)), [data]);
  const receipts = useMemo(() => {
    const query = historySearch.toLowerCase();
    return sortedReceipts.filter((r) => (r.name + " " + r.code + " " + r.customerCode).toLowerCase().includes(query));
  }, [sortedReceipts, historySearch]);
  const matches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (data?.accounts ?? [])
      .filter((x) => (BigInt(x.balanceMinor) !== 0n || x.accountId === selected) &&
        (x.name + " " + x.code + " " + (x.phone ?? "")).toLocaleLowerCase().includes(query))
      .sort((x, y) => Number(BigInt(y.balanceMinor) > 0n) - Number(BigInt(x.balanceMinor) > 0n) ||
        x.name.localeCompare(y.name, i18n.language) || x.currencyCode.localeCompare(y.currencyCode));
  }, [data, selected, search, i18n.language]);
  const frozen = busy || !!pending.current;
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !picker.current?.contains(e.target)) {
        setOpen(false);
        setSearch("");
        setActiveIndex(-1);
      }
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  useEffect(() => {
    if (open && activeIndex >= 0)
      document
        .getElementById(pickerId + "-" + activeIndex)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, pickerId]);
  useEffect(() => {
    if (receipt) receiptPanel.current?.scrollIntoView({ block: "nearest" });
  }, [receipt]);
  const receiptRow = (r: DebtReceipt) => (
    <button
      type="button"
      key={r.id}
      disabled={busy}
      onClick={() => setReceipt(r)}
      className="flex w-full items-center justify-between gap-3 border-b border-line py-3 text-start last:border-0 hover:opacity-80"
    >
      <span className="min-w-0">
        <span className="block truncate font-medium">
          {r.name} · {r.code}
        </span>
        <span className="text-xs text-content-secondary">
          {new Date(r.date).toLocaleDateString(i18n.language)}
          {r.description ? " · " + r.description : ""}
        </span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">
        {fmt(r.amountMinor, r)}
      </span>
    </button>
  );
  return (
    <div className="space-y-3">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-app-sm border border-red-500/30 bg-danger/5 p-3 text-sm text-danger"
        >
          <span>{error}</span>
          {!pending.current && (
            <button className={button} onClick={refresh}>
              {t("debtsRefresh")}
            </button>
          )}
        </div>
      )}
      <div className="grid items-start gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
        {canView && (
          <section className={panel}>
            <p className="text-sm text-content-secondary">{t("debtsTotal")}</p>
            {data?.totals.map((x) => (
              <strong
                className="mt-1 block text-xl font-semibold tabular-nums text-danger"
                key={x.currencyCode}
              >
                {fmt(x.amountMinor, x)}
              </strong>
            ))}
            {!data ? (
              <strong className="text-xl">—</strong>
            ) : (
              !data.totals.length && <strong className="text-xl">0</strong>
            )}
          </section>
        )}
        {canView && (
          <section className={panel}>
            <p className="text-sm text-content-secondary">
              {t("debtsCustomers")}
            </p>
            <strong className="mt-1 block text-xl tabular-nums">
              {data
                ? new Set(
                    data.accounts
                      .filter((x) => BigInt(x.balanceMinor) > 0n)
                      .map((x) => x.customerId),
                  ).size
                : "—"}
            </strong>
          </section>
        )}
        {canCash && (
          <section className={panel}>
            <p className="text-sm text-content-secondary">{t("debtsCash")}</p>
            {cash?.balance.status === "READY" ? (
              cash.balance.value.map((x) => (
                <strong
                  key={x.currencyCode}
                  className="mt-1 block text-xl tabular-nums"
                >
                  {fmt(x.amountMinor, x)}
                </strong>
              ))
            ) : (
              <strong className="text-xl">—</strong>
            )}
          </section>
        )}
      </div>
      {canView && (
        <section className={panel}>
          <div ref={picker} className="relative">
            <label
              htmlFor={pickerId}
              className="mb-2 block text-sm font-semibold"
            >
              {t("debtsChoose")}
            </label>
            <div className="flex items-center rounded-app-sm border border-line bg-surface focus-within:ring-2 focus-within:ring-current/20">
              <input
                id={pickerId}
                ref={searchInput}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open && !frozen}
                aria-controls={pickerId + "-options"}
                aria-activedescendant={
                  open && activeIndex >= 0 && activeIndex < matches.length
                    ? pickerId + "-" + activeIndex
                    : undefined
                }
                className="min-w-0 flex-1 bg-transparent px-3 py-3 outline-none text-sm"
                placeholder={a ? a.name + " · " + a.code : t("debtsSearch")}
                value={open ? search : a ? a.name + " · " + a.code : ""}
                disabled={frozen || !data}
                onFocus={() => {
                  setOpen(true);
                  setSearch("");
                  setActiveIndex(-1);
                }}
                onClick={() => {
                  if (!open) {
                    setOpen(true);
                    setSearch("");
                    setActiveIndex(-1);
                  }
                }}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setOpen(true);
                  setActiveIndex(-1);
                }}
                onBlur={(e) => {
                  if (
                    !picker.current?.contains(e.relatedTarget as Node | null)
                  ) {
                    setOpen(false);
                    setSearch("");
                    setActiveIndex(-1);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setOpen(false);
                    setSearch("");
                    setActiveIndex(-1);
                    return;
                  }
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setOpen(true);
                    setActiveIndex((i) =>
                      matches.length
                        ? e.key === "ArrowDown"
                          ? (i + 1) % matches.length
                          : i <= 0
                            ? matches.length - 1
                            : i - 1
                        : -1,
                    );
                  }
                  if (e.key === "Enter" && open) {
                    e.preventDefault();
                    const item = matches[activeIndex < 0 ? 0 : activeIndex];
                    if (item) choose(item.accountId);
                  }
                }}
              />
              <button
                type="button"
                className="px-3 py-3 text-content-secondary disabled:opacity-40"
                aria-label={t("debtsChoose")}
                disabled={frozen || !data}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (open) {
                    setOpen(false);
                    setSearch("");
                    setActiveIndex(-1);
                  } else {
                    setOpen(true);
                    setSearch("");
                    searchInput.current?.focus();
                  }
                }}
              >
                <span aria-hidden="true">{open ? "▴" : "▾"}</span>
              </button>
            </div>
            {open && !frozen && (
              <div
                id={pickerId + "-options"}
                role="listbox"
                className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-app-sm border border-line bg-surface p-1 shadow-lg"
              >
                {matches.map((x, i) => (
                  <div
                    id={pickerId + "-" + i}
                    key={x.accountId}
                    role="option"
                    aria-selected={x.accountId === selected}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(x.accountId)}
                    className={
                      "flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 hover:bg-content/5 " +
                      (activeIndex === i ? "bg-content/10" : "")
                    }
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {x.name}
                      </span>
                      <span className="text-xs text-content-secondary">
                        {x.code}
                        {x.phone ? " · " + x.phone : ""}
                      </span>
                    </span>
                    <span
                      className={
                        "shrink-0 text-sm font-semibold tabular-nums " +
                        (BigInt(x.balanceMinor) < 0n
                          ? "text-success"
                          : "text-danger")
                      }
                    >
                      {fmt(x.balanceMinor, x)}
                    </span>
                  </div>
                ))}
                {!matches.length && (
                  <p className="p-3 text-sm text-content-secondary">
                    {t("empty")}
                  </p>
                )}
              </div>
            )}
          </div>
          {!data && !error && (
            <p className="mt-3 text-sm text-content-secondary">
              {t("debtsLoading")}
            </p>
          )}
          {a && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div>
                  <h2 className="text-lg font-semibold">{a.name}</h2>
                  <p className="text-sm text-content-secondary">
                    {a.code}
                    {a.phone ? " · " + a.phone : ""}
                  </p>
                </div>
                <div className="text-end">
                  <p className="text-xs text-content-secondary">
                    {balance < 0n ? t("debtsCredit") : t("debtsBalance")}
                  </p>
                  <strong
                    className={
                      "text-2xl tabular-nums " +
                      (balance > 0n
                        ? "text-danger"
                        : balance < 0n
                          ? "text-success"
                          : "")
                    }
                  >
                    {fmt((balance < 0n ? -balance : balance).toString(), a)}
                  </strong>
                </div>
              </div>
              {canManage && balance > 0n && (
                <form
                  className="grid gap-3 rounded-app-sm border border-line p-4 sm:grid-cols-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void post();
                  }}
                >
                  <h3 className="font-semibold sm:col-span-2">
                    {t("debtsReceive")}
                  </h3>
                  <label className="text-sm sm:col-span-2">
                    <span className="sr-only">{t("debtsInvoices")}</span>
                    <select
                      className={input}
                      value={invoice}
                      disabled={frozen}
                      onChange={(e) => {
                        setInvoice(e.target.value);
                        setFull(false);
                      }}
                    >
                      <option value="">{t("debtsGeneral")}</option>
                      {a.invoices
                        .filter((x) => BigInt(x.outstandingMinor) > 0n)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.code} · {fmt(x.outstandingMinor, a)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-content-secondary">
                      {t("debtsAmount")}
                    </span>
                    <input
                      className={input}
                      inputMode="decimal"
                      value={full ? fmt(max.toString(), a) : amount}
                      disabled={full || frozen}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <div className="flex items-end">
                    <button
                      type="button"
                      aria-pressed={full}
                      className={
                        button +
                        " w-full " +
                        (full ? "ring-2 ring-current" : "")
                      }
                      disabled={frozen}
                      onClick={() => setFull((x) => !x)}
                    >
                      {t("debtsFull")}
                    </button>
                  </div>
                  <input
                    className={input + " sm:col-span-2"}
                    aria-label={t("debtsNote")}
                    maxLength={500}
                    placeholder={t("debtsNote")}
                    value={note}
                    disabled={frozen}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                    <span className="text-sm text-content-secondary">
                      {t("debtsAfter")}:{" "}
                      <strong className="text-content">
                        {valid
                          ? fmt((balance - BigInt(minor!)).toString(), a)
                          : "—"}
                      </strong>
                    </span>
                    <button
                      className={primary}
                      disabled={busy || (!valid && !pending.current)}
                      type="submit"
                    >
                      {t("debtsReceive")}
                    </button>
                    {pending.current && !busy && (
                      <button
                        type="button"
                        className={button}
                        onClick={() => {
                          pending.current = null;
                          refresh();
                        }}
                      >
                        {t("debtsRefresh")}
                      </button>
                    )}
                  </div>
                </form>
              )}
              <div className="divide-y divide-line">
                <details>
                  <summary className={summary}>
                    {t("debtsInvoices")}{" "}
                    <span className="font-normal text-content-secondary">
                      ({a.invoices.length})
                    </span>
                  </summary>
                  <div className="space-y-2 pb-3">
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-content-secondary">
                      <span>
                        {t("debtsInvoiceBalance")}:{" "}
                        {fmt(a.invoiceOutstandingMinor, a)}
                      </span>
                      <span>
                        {t("debtsGeneralPaid")}: {fmt(a.generalPaidMinor, a)}
                      </span>
                    </div>
                    {a.invoices.map((x) => (
                      <div
                        key={x.id}
                        className="flex justify-between gap-3 border-b border-line py-2 text-sm"
                      >
                        <span>
                          {x.code} ·{" "}
                          {new Date(x.date).toLocaleDateString(i18n.language)}
                        </span>
                        <strong>{fmt(x.outstandingMinor, a)}</strong>
                      </div>
                    ))}
                    {!a.invoices.length && (
                      <p className="text-sm text-content-secondary">
                        {t("empty")}
                      </p>
                    )}
                  </div>
                </details>
                <details>
                  <summary className={summary}>
                    {t("debtsStatement")}{" "}
                    <span className="font-normal text-content-secondary">
                      ({a.statement.length})
                    </span>
                  </summary>
                  <div className="pb-3">
                    {a.statement.map((m) => (
                      <div
                        key={m.id}
                        className="grid grid-cols-3 gap-2 border-b border-line py-2 text-sm"
                      >
                        <span>
                          {m.code} ·{" "}
                          {new Date(m.date).toLocaleDateString(i18n.language)}
                        </span>
                        <span>{fmt(m.deltaMinor, a)}</span>
                        <span className="text-end">
                          {fmt(m.balanceMinor, a)}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
                <details>
                  <summary className={summary}>
                    {t("debtsTab_history")}{" "}
                    <span className="font-normal text-content-secondary">
                      ({a.receipts.length})
                    </span>
                  </summary>
                  <div className="pb-3">
                    {a.receipts.map(receiptRow)}
                    {!a.receipts.length && (
                      <p className="text-sm text-content-secondary">
                        {t("empty")}
                      </p>
                    )}
                  </div>
                </details>
              </div>
            </div>
          )}
        </section>
      )}
      {receipt && (
        <section ref={receiptPanel} className={panel + " space-y-3"}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">
              {t("debtsReceipt")} · {receipt.code}
            </h2>
            <button className={button} onClick={() => setReceipt(null)}>
              {t("debtsClose")}
            </button>
          </div>
          <p className="text-sm text-content-secondary">
            {[
              receipt.storeName,
              receipt.name,
              receipt.customerCode,
              receipt.phone,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <strong className="block text-xl font-semibold tabular-nums">
            {fmt(receipt.amountMinor, receipt)}
          </strong>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <span>
              {t("debtsBefore")}:{" "}
              {receipt.beforeMinor === null
                ? "—"
                : fmt(receipt.beforeMinor, receipt)}
            </span>
            <span>
              {t("debtsAfter")}:{" "}
              {receipt.afterMinor === null
                ? "—"
                : fmt(receipt.afterMinor, receipt)}
            </span>
          </div>
          {receipt.description && (
            <p className="text-sm">{receipt.description}</p>
          )}
          <div className="flex gap-2">
            <select
              aria-label={t("debtsPrint")}
              className="rounded-app-sm border border-line bg-surface px-3 py-2"
              value={paper}
              onChange={(e) => setPaper(e.target.value as typeof paper)}
            >
              <option>80mm</option>
              <option>A5</option>
              <option>A4</option>
            </select>
            <button
              className={primary}
              disabled={busy}
              onClick={() => void print(receipt)}
            >
              {t("debtsPrint")}
            </button>
          </div>
        </section>
      )}
      {canView && (
        <details className={panel}>
          <summary className={summary}>
            {t("receipts")}{" "}
            <span className="font-normal text-content-secondary">
              ({receipts.length})
            </span>
          </summary>
          <input
            className={input}
            placeholder={t("debtsSearch")}
            aria-label={t("debtsSearch")}
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
          />
          {receipts.map(receiptRow)}
          {!receipts.length && (
            <p className="py-3 text-sm text-content-secondary">{t("empty")}</p>
          )}
        </details>
      )}
      {canCash && (
        <details className={panel}>
          <summary className={summary}>{t("debtsCashMovements")}</summary>
          {cash?.balance.status === "READY" ? (
            <>
              {cash.movements.map((m) => (
                <div
                  key={m.id}
                  className="grid grid-cols-3 gap-2 border-b border-line py-2 text-sm"
                >
                  <span>
                    {m.code} ·{" "}
                    {new Date(m.date).toLocaleDateString(i18n.language)}
                  </span>
                  <span className="text-success">{fmt(m.inMinor, m)}</span>
                  <span className="text-end text-danger">
                    {fmt(m.outMinor, m)}
                  </span>
                </div>
              ))}
              {cash.more && (
                <p className="pt-2 text-xs text-content-secondary">
                  {t("debtsCashLimit")}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-content-secondary">
              {t("debtsCashUnknown")}
            </p>
          )}
        </details>
      )}
    </div>
  );
}
