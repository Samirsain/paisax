"use client"

import { useEffect, useState } from "react"
import { RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"
import { WithdrawalStatusBadge } from "@/components/withdrawal-status-badge"
import type { AdminWithdrawalRecord, WithdrawalSummary } from "@/lib/withdrawal-records"
import { withdrawalLabels, type WithdrawalStatus } from "@/lib/withdrawal-status"

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
const filters = ["ALL", "REVIEW", "PENDING", "SUCCESS", "FAILED"] as const

export function AdminWithdrawals({ search, onSummary }: { search: string; onSummary: (summary: WithdrawalSummary) => void }) {
  const [data, setData] = useState<{ withdrawals: AdminWithdrawalRecord[]; summary: WithdrawalSummary; payoutsEnabled: boolean } | null>(null)
  const [filter, setFilter] = useState<WithdrawalStatus | "ALL" | "REVIEW">("ALL")
  const [error, setError] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    if (busyId) return
    const controller = new AbortController()
    async function refresh() {
      if (document.visibilityState !== "visible") return
      try {
        const response = await fetch("/api/admin/withdrawals", { signal: controller.signal, cache: "no-store" })
        if (!response.ok) throw new Error()
        const result = await response.json()
        if (controller.signal.aborted) return
        setData(result)
        onSummary(result.summary)
        setError("")
      } catch {
        if (!controller.signal.aborted) setError("Unable to refresh withdrawals. We’ll try again shortly.")
      }
    }
    void refresh()
    const timer = setInterval(refresh, 10_000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [busyId, onSummary])

  async function review(record: AdminWithdrawalRecord, action: "CONFIRM" | "REJECT") {
    const confirmPayout = action === "CONFIRM"
    const question = confirmPayout
      ? `Send ${money.format(record.netAmount)} to ${record.accountName}, account ending ${record.destination.slice(-4)} (${record.ifsc})? This starts a real bank transfer.`
      : `Reject this request and return ${money.format(record.amount)} to ${record.userName}’s wallet?`
    if (busyId || !window.confirm(question)) return
    setBusyId(record.id)
    try {
      const response = await fetch("/api/admin/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: record.id, action }),
      })
      const result = await response.json()
      if (!response.ok) {
        toast.error(result.error || "Unable to process this request.")
        return
      }
      toast.success(confirmPayout ? "Approved. Check the transfer status for bank confirmation." : "Rejected. Funds returned to the wallet.")
    } catch {
      toast.error("Could not verify the decision. Check the refreshed status.")
    } finally {
      setBusyId(null)
    }
  }

  const query = search.trim().toLowerCase()
  const rows = data?.withdrawals.filter((item) => (
    (filter === "ALL" || item.status === filter || (filter === "REVIEW" && item.awaitingApproval)) &&
    [item.id, item.userId, item.userName, item.destination, item.ifsc, item.gatewayTransactionId, item.utr]
      .some((value) => value?.toLowerCase().includes(query))
  ))

  return (
    <section className="space-y-5 rounded-2xl bg-slate-900 p-4 text-slate-100 sm:p-6">
      <h2 className="text-xl font-bold tracking-tight">Withdrawal management</h2>
      {data && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-slate-700 py-4 sm:grid-cols-5">
          {([
            ["Requests", data.summary.requests], ["Successful", data.summary.successful],
            ["Pending", data.summary.pending], ["Failed", data.summary.failed],
            ["Total requested", money.format(data.summary.amount)],
          ] as const).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-slate-300">{label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div aria-label="Filter withdrawals by status" className="flex flex-wrap gap-2">
        {filters.map((value) => (
          <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value}
            className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${filter === value ? "bg-amber-200 text-slate-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"}`}>
            {value === "ALL" ? "All statuses" : value === "REVIEW" ? `Needs approval (${data?.summary.awaitingApproval ?? 0})` : withdrawalLabels[value]}
          </button>
        ))}
      </div>
      {data && !data.payoutsEnabled && (
        <p role="status" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950">
          Bank payouts are paused. Check the AeroPay configuration and test mode before confirming transfers. You can still reject requests.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {!data && !error && <p role="status" className="flex items-center gap-2 text-sm text-slate-300"><RefreshCwIcon className="size-4 motion-safe:animate-spin" /> Loading withdrawals…</p>}
      {rows?.length === 0 && <p className="text-sm text-slate-300">No matching withdrawals.</p>}
      <ul className="divide-y divide-slate-700">
        {rows?.map((record) => (
          <li key={record.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{record.userName} <span className="ml-2 font-normal text-slate-300">{money.format(record.amount)}</span></h3>
              <WithdrawalStatusBadge status={record.status} />
            </div>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
              <dt className="text-slate-300">User ID</dt><dd className="break-all font-mono text-xs">{record.userId}</dd>
              <dt className="text-slate-300">Transaction ID</dt><dd className="break-all font-mono text-xs">{record.id}</dd>
              <dt className="text-slate-300">Gateway ID / UTR</dt><dd className="break-all">{[record.gatewayTransactionId, record.utr].filter(Boolean).join(" / ") || "—"}</dd>
              <dt className="text-slate-300">Requested</dt><dd><time dateTime={record.createdAt}>{date.format(new Date(record.createdAt))} IST</time></dd>
              <dt className="text-slate-300">{record.method === "UPI" ? "UPI ID" : "Bank details"}</dt>
              <dd className="break-all">{[record.accountName, record.destination, record.ifsc, record.bankName].filter(Boolean).join(" · ")}</dd>
              <dt className="text-slate-300">Net payout</dt><dd>{money.format(record.netAmount)}</dd>
            </dl>
            {record.awaitingApproval && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" disabled={Boolean(busyId) || !data?.payoutsEnabled}
                  onClick={() => review(record, "CONFIRM")}
                  className="min-h-11 rounded-lg bg-emerald-300 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-50">
                  Confirm &amp; send {money.format(record.netAmount)}
                </button>
                <button type="button" disabled={Boolean(busyId)} onClick={() => review(record, "REJECT")}
                  className="min-h-11 rounded-lg border border-rose-300/50 px-4 text-sm font-semibold text-rose-200 hover:bg-rose-950 disabled:opacity-50">
                  Reject &amp; refund
                </button>
                {busyId === record.id && <span role="status" className="text-sm text-slate-300">Processing…</span>}
              </div>
            )}
            {record.status === "PENDING" && !record.legacy && !record.awaitingApproval && (
              <p className="mt-3 text-sm text-amber-200">
                {record.dispatchState === "APPROVED" ? "Approved · Queued for bank transfer" : "Awaiting payment confirmation"}
              </p>
            )}
            {record.rejected && <p className="mt-3 text-sm text-rose-200">Rejected by admin</p>}
            {record.legacy && <p className="mt-3 text-xs text-slate-300">Earlier record · Recorded status {record.legacyStatus}</p>}
            {record.refunded && <p className="mt-3 text-xs text-emerald-300">Refunded to wallet</p>}
            {record.gatewayResponse && (
              <details className="mt-3 rounded-lg bg-slate-800 px-3 text-sm">
                <summary className="cursor-pointer py-2 font-medium">Gateway response</summary>
                <pre className="overflow-auto pb-3 text-xs text-slate-200">{JSON.stringify(record.gatewayResponse, null, 2)}</pre>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
