"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { ArrowRightIcon, Building2Icon, HistoryIcon, WalletIcon } from "lucide-react"
import { useAuth } from "@/lib/auth"
import { canWithdrawToday, WITHDRAW_FEE_PCT, WITHDRAW_MIN } from "@/lib/game"
import { PAYOUT_MAX } from "@/lib/gateway-config"
import { fmt, useStore } from "@/lib/store"
import { withdrawalLabels, type WithdrawalStatus } from "@/lib/withdrawal-status"

type Bank = { accountName: string; accountNumber: string; ifsc: string; bankName: string }
type Receipt = { id: string; status: WithdrawalStatus; netAmount: number; awaitingApproval: boolean }
type Account = {
  hasPaidPlan: boolean
  payoutsEnabled: boolean
  mainAvailableBalance: number
  referralAvailableBalance: number
  bankDetails: Bank | null
}

const initialBank: Bank = { accountName: "", accountNumber: "", ifsc: "", bankName: "" }
const inputClass = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-950 placeholder:text-slate-500 focus:border-amber-700 focus:outline-2 focus:outline-amber-600"

async function intentStorageKey(userId: string, payload: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload))
  return `paisax:withdrawal:${userId}:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`
}

export default function WithdrawPage() {
  const { user } = useAuth()
  const { syncWithServer } = useStore()
  const [account, setAccount] = useState<Account | null>(null)
  const [bank, setBank] = useState(initialBank)
  const [saved, setSaved] = useState(false)
  const [balanceType, setBalanceType] = useState<"main" | "referral">("main")
  const [amount, setAmount] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const inFlight = useRef(false)
  const lastIntent = useRef<{ storageKey: string; key: string } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/wallet/withdraw", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load your withdrawal details. Refresh to try again.")
        return await response.json() as Account
      })
      .then((data) => {
        setAccount(data)
        if (data.bankDetails) {
          setBank(data.bankDetails)
          setSaved(true)
        }
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [])

  const available = balanceType === "main" ? account?.mainAvailableBalance : account?.referralAvailableBalance
  const numericAmount = Number(amount)
  const fee = Math.round(numericAmount * WITHDRAW_FEE_PCT / 100)
  const open = canWithdrawToday()
  const canSubmit = account?.hasPaidPlan && open && !busy
    && Number.isSafeInteger(numericAmount) && numericAmount >= WITHDRAW_MIN
    && numericAmount <= PAYOUT_MAX && numericAmount <= (available ?? 0)

  async function saveBank() {
    if (busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch("/api/wallet/withdraw", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bank),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setBank(data.bankDetails)
      setSaved(true)
      setNotice("Bank details saved.")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save bank details.")
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit || !user || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError("")
    setNotice("")
    setReceipt(null)
    try {
      const payload = JSON.stringify({ amount: numericAmount, balanceType, method: "BANK", ...bank })
      const storageKey = await intentStorageKey(user.id, payload)
      let key = lastIntent.current?.storageKey === storageKey ? lastIntent.current.key : crypto.randomUUID()
      try {
        key = sessionStorage.getItem(storageKey) || key
        sessionStorage.setItem(storageKey, key)
      } catch {}
      lastIntent.current = { storageKey, key }
      const response = await fetch("/api/wallet/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: payload,
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Unable to submit the withdrawal.")
      try { sessionStorage.removeItem(storageKey) } catch {}
      lastIntent.current = null
      setReceipt(data.withdrawal)
      setAmount("")
      setSaved(true)
      setAccount((previous) => previous && ({
        ...previous,
        [balanceType === "main" ? "mainAvailableBalance" : "referralAvailableBalance"]: data.remainingTypeBalance,
      }))
      void syncWithServer().catch(() => {})
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit the withdrawal. Try again with the same details.")
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }

  return (
    <section className="space-y-5 py-4 text-slate-950">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight">Withdraw funds</h1>
          <p className="mt-1 text-sm text-slate-600">Bank transfers start after admin approval.</p>
        </div>
        <Link href="/wallet/withdraw/history" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-amber-900/20 bg-white px-3 text-sm font-semibold text-amber-900 hover:bg-amber-50">
          <HistoryIcon className="size-4 shrink-0" aria-hidden="true" /> History
        </Link>
      </div>

      {receipt && (
        <section aria-live="polite" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <h2 className="font-bold">{receipt.awaitingApproval ? "Awaiting admin approval" : withdrawalLabels[receipt.status]} · ₹{fmt(receipt.netAmount)}</h2>
          {receipt.awaitingApproval && <p className="mt-1">Request submitted. The requested amount is on hold in your wallet.</p>}
          <p className="mt-1 break-all font-mono text-xs">{receipt.id}</p>
          <Link href="/wallet/withdraw/history" className="mt-2 inline-block font-semibold text-amber-900 underline underline-offset-4">Track withdrawal</Link>
        </section>
      )}

      <div className="rounded-2xl bg-[#121e31] p-4 text-white">
        <div className="flex gap-2 text-sm text-[#f0d4a1]">
          <WalletIcon className="size-4" aria-hidden="true" /> Available balance
        </div>
        <p className="my-2 text-3xl font-bold tabular-nums">{available === undefined ? "—" : `₹${fmt(available)}`}</p>
        <div className="grid grid-cols-2 gap-2" aria-label="Wallet">
          {([["main", "Main wallet"], ["referral", "Referral earnings"]] as const).map(([value, label]) => (
            <button type="button" key={value} disabled={busy} aria-pressed={balanceType === value} onClick={() => setBalanceType(value)}
              className={`min-h-11 rounded-lg px-2 text-xs font-semibold ${balanceType === value ? "bg-[#f1cf89] text-[#172235]" : "bg-white/10 text-white hover:bg-white/20"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={submit} className="space-y-5 rounded-2xl bg-white p-4 shadow-sm">
        <label className="block space-y-1.5 text-sm font-semibold">
          Withdrawal amount
          <input className={inputClass} inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder={`Minimum ₹${WITHDRAW_MIN}`} required aria-describedby="withdrawal-amount-range" />
        </label>
        <p id="withdrawal-amount-range" className="-mt-3 text-xs text-slate-600">₹{fmt(WITHDRAW_MIN)} to ₹{fmt(PAYOUT_MAX)} per request</p>

        <div className="flex items-center gap-2 border-t border-slate-200 pt-4 text-sm font-semibold">
          <Building2Icon className="size-4 text-amber-800" aria-hidden="true" /> Bank transfer
        </div>
        {saved ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{bank.accountName}</p>
              <p className="mt-1 text-xs text-slate-600">{bank.bankName || "Bank account"} · •••• {bank.accountNumber.slice(-4)} · {bank.ifsc}</p>
            </div>
            <button type="button" onClick={() => setSaved(false)} disabled={busy} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-amber-900 underline underline-offset-4">Change</button>
          </div>
        ) : (
          <div className="space-y-3">
            {([
              ["accountName", "Account holder name", "text"],
              ["accountNumber", "Account number", "numeric"],
              ["ifsc", "IFSC", "text"],
              ["bankName", "Bank name (optional)", "text"],
            ] as const).map(([key, label, inputMode]) => (
              <label key={key} className="block space-y-1.5 text-sm font-semibold">
                {label}
                <input className={inputClass} inputMode={inputMode} value={bank[key]} required={key !== "bankName"} maxLength={key === "accountName" ? 50 : undefined}
                  onChange={(event) => setBank({ ...bank, [key]: key === "ifsc" ? event.target.value.toUpperCase() : event.target.value })} />
              </label>
            ))}
            <button type="button" onClick={saveBank} disabled={busy} className="min-h-11 text-sm font-semibold text-amber-900 underline underline-offset-4">Save bank details</button>
          </div>
        )}

        {numericAmount > 0 && (
          <dl className="space-y-2 border-t border-slate-200 pt-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-600">Fee ({WITHDRAW_FEE_PCT}%)</dt><dd>₹{fmt(fee)}</dd></div>
            <div className="flex justify-between gap-3 font-bold"><dt>Net payout</dt><dd>₹{fmt(numericAmount - fee)}</dd></div>
          </dl>
        )}
        <p className="text-sm text-slate-700">We’ll hold the requested amount until the transfer is complete. If the request is rejected or the transfer fails, the full amount returns to your wallet.</p>
        {account && !account.payoutsEnabled && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">Bank transfers are paused. You can submit a request, but your funds will remain on hold until an admin can process it.</p>}
        {account && !account.hasPaidPlan && <p className="text-sm text-slate-700">A confirmed paid plan is required to withdraw.</p>}
        {!open && <p className="text-sm text-slate-700">Withdrawal requests are available Monday to Friday.</p>}
        {numericAmount > (available ?? Infinity) && <p className="text-sm text-rose-800">The amount exceeds your available balance.</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
        <button type="submit" disabled={!canSubmit} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#172235] px-3 font-bold text-white hover:bg-[#24354e] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600">
          {busy ? "Saving…" : "Request withdrawal"} <ArrowRightIcon className="size-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  )
}
