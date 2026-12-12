"use client"

import { useState, useEffect, useRef } from "react"
import gsap from "gsap"
import {
  ZapIcon,
  CheckCircle2Icon,
  Loader2Icon,
  ClockIcon,
  CoinsIcon,
} from "lucide-react"
import { toast } from "sonner"
import { useStore, fmt } from "@/lib/store"
import {
  active,
  ready,
  getPlan,
  nextISTMidnight,
  isClaimedToday,
  isDone,
} from "@/lib/game"

/**
 * DailyClaimCard — Claim ALL active plan daily returns in one tap.
 * Calls server-authoritative POST /api/game/claim with claimAll: true.
 */
export function DailyClaimCard() {
  const { state, now, syncWithServer, applyServerState } = useStore()
  const [claiming, setClaiming] = useState(false)
  const [countdown, setCountdown] = useState("")
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function tick() {
      const nextMidnight = nextISTMidnight(Date.now())
      const diff = Math.max(0, nextMidnight - Date.now())
      const h = Math.floor(diff / (1000 * 60 * 60))
        .toString()
        .padStart(2, "0")
      const m = Math.floor((diff / (1000 * 60)) % 60)
        .toString()
        .padStart(2, "0")
      const s = Math.floor((diff / 1000) % 60)
        .toString()
        .padStart(2, "0")
      setCountdown(`${h}:${m}:${s}`)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])

  // DailyClaimCard handles paid 30-day plans; WelcomeBonusCard above handles the ₹200 free plan
  const activePlans = active(state).filter((o) => o.planId !== "free")
  const duePlans = ready(state, now).filter((o) => o.planId !== "free")
  const dueCoins = duePlans.reduce((sum, o) => sum + getPlan(o.planId).perDay, 0)
  const totalDailyIncome = activePlans.reduce(
    (sum, o) => sum + getPlan(o.planId).perDay,
    0
  )

  const claimedTodayPlans = activePlans.filter(
    (o) => !isDone(o) && isClaimedToday(o, now)
  )
  const allClaimedToday =
    activePlans.length > 0 &&
    duePlans.length === 0 &&
    claimedTodayPlans.length > 0

  const cardState =
    activePlans.length === 0
      ? "empty"
      : duePlans.length > 0
      ? "ready"
      : allClaimedToday
      ? "claimed"
      : "waiting"

  useEffect(() => {
    const el = cardRef.current
    if (!el || cardState === "empty") return

    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.35, ease: "power3.out", clearProps: "transform" }
      )
    })
    return () => mm.revert()
  }, [cardState])

  if (activePlans.length === 0) return null

  async function handleClaimAll() {
    if (duePlans.length === 0 || claiming) return
    setClaiming(true)
    try {
      const res = await fetch("/api/game/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimAll: true }),
      })
      const data = await res.json()

      if (!res.ok || !data.success) {
        if (data.serverState && typeof applyServerState === "function") {
          applyServerState(data.serverState)
        }
        await syncWithServer().catch(() => {})
        throw new Error(data.error || data.message || "Failed to claim rewards")
      }

      if (data.serverState && typeof applyServerState === "function") {
        applyServerState(data.serverState)
      }
      await syncWithServer().catch(() => {})

      toast.success(
        data.message ||
          `Claimed ₹${fmt(data.claimedCoins)} from ${data.claimedCount} plan(s)!`
      )
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Claim failed"
      toast.error(msg)
      await syncWithServer().catch(() => {})
    } finally {
      setClaiming(false)
    }
  }

  if (cardState === "ready") {
    return (
      <div
        ref={cardRef}
        className="relative overflow-hidden rounded-2xl bg-white p-4 shadow-[0_3px_14px_-4px_rgba(11,18,32,0.08)] ring-1 ring-emerald-200"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <ZapIcon className="size-5 fill-white" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
                Daily Payout Ready
              </p>
              <p className="font-heading text-xl font-extrabold text-slate-900 leading-tight tabular-nums">
                ₹{fmt(dueCoins)}
              </p>
              <p className="text-[11px] font-medium text-slate-500 truncate">
                {duePlans.length} active plan{duePlans.length > 1 ? "s" : ""} · Instant wallet credit
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={claiming}
            onClick={handleClaimAll}
            className="shrink-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-3 text-xs font-extrabold text-white shadow-sm active:scale-95 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap tabular-nums"
          >
            {claiming ? (
              <span className="flex items-center gap-1.5">
                <Loader2Icon className="size-3.5 animate-spin" />
                Claiming…
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <CoinsIcon className="size-3.5" />
                Claim ₹{fmt(dueCoins)}
              </span>
            )}
          </button>
        </div>
      </div>
    )
  }

  if (cardState === "claimed") {
    return (
      <div
        ref={cardRef}
        className="rounded-2xl bg-white p-3.5 shadow-[0_2px_10px_-2px_rgba(11,18,32,0.05)] ring-1 ring-emerald-200/80"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <CheckCircle2Icon className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-900 tabular-nums">
                Today&apos;s ₹{fmt(totalDailyIncome)} Claimed
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                Next payout unlocks at midnight IST
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1.5 rounded-xl bg-slate-50 ring-1 ring-slate-200 px-2.5 py-1.5">
            <ClockIcon className="size-3 text-amber-600" />
            <span className="text-xs font-bold text-slate-800 tabular-nums tracking-tight">
              {countdown}
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={cardRef}
      className="rounded-2xl bg-white p-3.5 shadow-[0_2px_10px_-2px_rgba(11,18,32,0.05)] ring-1 ring-slate-200/80"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
            <ClockIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 tabular-nums">
              Daily Payout: ₹{fmt(totalDailyIncome)}/day
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              {activePlans.length} active plan{activePlans.length > 1 ? "s" : ""} · Next cycle at midnight
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl bg-amber-50 ring-1 ring-amber-200 px-2.5 py-1.5 shrink-0">
          <ClockIcon className="size-3 text-amber-700" />
          <span className="text-xs font-bold text-amber-900 tabular-nums tracking-tight">
            {countdown}
          </span>
        </div>
      </div>
    </div>
  )
}
