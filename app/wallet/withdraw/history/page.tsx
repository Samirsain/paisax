"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { WithdrawalStatusBadge } from "@/components/withdrawal-status-badge"
import type { WithdrawalRecord } from "@/lib/withdrawal-records"

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 })
const time = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
type RecordWithDestination = WithdrawalRecord & { maskedDestination: string }

export default function WithdrawHistoryPage() {
  const [records, setRecords] = useState<RecordWithDestination[] | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      if (document.visibilityState !== "visible") return
      try {
        const response = await fetch("/api/wallet/withdraw/history", { cache: "no-store", signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        setRecords(data.withdrawals)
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
  }, [])

  return (
    <section className="space-y-4 py-4 text-slate-950">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-heading text-2xl font-bold tracking-tight">Withdrawal history</h1>
        <Link href="/wallet/withdraw" className="rounded-xl bg-amber-100 px-3 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-200">Withdraw</Link>
      </div>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
      {!records && !error && <p role="status" className="text-sm text-slate-600">Loading withdrawals…</p>}
      {records?.length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-slate-600">You haven’t requested a withdrawal yet.</p>}
      <ul className="space-y-3">
        {records?.map((record) => (
          <li key={record.id} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <p className="text-lg font-bold tabular-nums">{money.format(record.amount)}</p>
              <WithdrawalStatusBadge status={record.status} />
            </div>
            <dl className="grid grid-cols-[6.75rem_minmax(0,1fr)] gap-x-2 gap-y-2 border-t border-slate-200 pt-3 text-sm min-[375px]:grid-cols-[auto_minmax(0,1fr)] min-[375px]:gap-x-3">
              <dt className="text-slate-600">Transaction ID</dt><dd className="break-all font-mono text-xs">{record.id}</dd>
              <dt className="text-slate-600">UTR / gateway ID</dt><dd className="break-all font-mono text-xs">{record.utr || record.gatewayTransactionId || "—"}</dd>
              <dt className="text-slate-600">Date and time</dt><dd><time dateTime={record.createdAt}>{time.format(new Date(record.createdAt))} IST</time></dd>
              <dt className="text-slate-600">Payment method</dt><dd>{record.method === "UPI" ? "UPI" : "Bank transfer"} · {record.maskedDestination}</dd>
              <dt className="text-slate-600">Net payout</dt><dd>{money.format(record.netAmount)}</dd>
            </dl>
            {record.status === "PENDING" && (
              <p className="text-sm text-slate-700">
                {record.legacy ? "Awaiting confirmation for this earlier withdrawal."
                  : record.awaitingApproval ? "Awaiting admin approval. The requested amount is on hold."
                  : "Bank transfer pending. Waiting for payment confirmation."}
              </p>
            )}
            {record.rejected && <p className="text-sm text-slate-700">An admin rejected this request.</p>}
            {record.refunded && <p className="text-sm font-semibold text-emerald-800">Full withdrawal amount returned to your wallet.</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
