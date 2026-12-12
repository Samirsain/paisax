"use client"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import gsap from "gsap"
import {
  GiftIcon,
  CheckCircle2Icon,
  ClockIcon,
  LockIcon,
  ArrowRightIcon,
  ZapIcon,
  Loader2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { useStore, fmt } from "@/lib/store"
import { isDone, nextClaimAt, isClaimedToday } from "@/lib/game"
import { cn } from "@/lib/utils"

interface WelcomeBonusCardProps {
  onActivateFree?: () => void
}

export function WelcomeBonusCard({ onActivateFree }: WelcomeBonusCardProps) {
  const { state, claim, now, syncWithServer, applyServerState } = useStore()
  const [claiming, setClaiming] = useState(false)
  const cardRef = useRef<HTMLElement>(null)
  const progressRef = useRef<HTMLDivElement>(null)
  const sheenRef = useRef<HTMLSpanElement>(null)

  const freePlanItem = state.owned.find(
    (o) => o.planId === "free" && o.status !== "deactivated"
  )

  const claimedDays = freePlanItem ? Math.min(4, freePlanItem.claimed || 0) : 0
  const totalEarnedFromBonus = claimedDays * 50
  const remainingBonus = Math.max(0, 200 - totalEarnedFromBonus)
  const progressRatio = claimedDays / 4
  const isCompleted = Boolean(freePlanItem && (claimedDays >= 4 || isDone(freePlanItem)))

  const alreadyClaimedToday = freePlanItem ? isClaimedToday(freePlanItem, now) : false
  const readyAt = freePlanItem ? nextClaimAt(freePlanItem) : null
  const isReadyToClaim = Boolean(
    freePlanItem &&
      !isCompleted &&
      !alreadyClaimedToday &&
      readyAt !== null &&
      now >= readyAt
  )

  const nextDayToClaim = claimedDays + 1

  // GSAP entrance & progress rail choreography
  useEffect(() => {
    const el = cardRef.current
    if (!el) return

    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.fromTo(
          el,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.5, ease: "power3.out", clearProps: "transform" }
        )

        gsap.fromTo(
          ".js-bonus-day",
          { opacity: 0, y: 10 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4,
            stagger: 0.055,
            delay: 0.1,
            ease: "power3.out",
            clearProps: "transform",
          }
        )

        if (sheenRef.current) {
          gsap.fromTo(
            sheenRef.current,
            { xPercent: -140 },
            {
              xPercent: 320,
              duration: 1.6,
              ease: "power2.inOut",
              repeat: -1,
              repeatDelay: 2.2,
            }
          )
        }
      }, el)
      return () => ctx.revert()
    })

    return () => mm.revert()
  }, [])

  // Animate progress rail whenever claimedDays changes
  useEffect(() => {
    if (!progressRef.current) return
    const mm = gsap.matchMedia()
    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        reduced: "(prefers-reduced-motion: reduce)",
      },
      (context) => {
        const { reduced } = context.conditions as { motion: boolean; reduced: boolean }
        gsap.to(progressRef.current, {
          scaleX: progressRatio,
          duration: reduced ? 0 : 0.7,
          ease: "power3.out",
        })
      }
    )
    return () => mm.revert()
  }, [progressRatio])

  async function handleClaimDailyBonus() {
    if (!freePlanItem || !isReadyToClaim || claiming) return

    setClaiming(true)
    try {
      const res = await fetch("/api/game/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planInstanceId: freePlanItem.id,
          claimAll: false,
        }),
      })

      const data = await res.json()

      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || "Failed to collect daily bonus")
      }

      if (data.serverState && typeof applyServerState === "function") {
        applyServerState(data.serverState)
      } else if (typeof claim === "function") {
        claim(freePlanItem.id)
      }
      await syncWithServer().catch(() => {})

      toast.success(`Day ${nextDayToClaim} Welcome Bonus (₹50) credited to your wallet!`, {
        description: `Total bonus claimed: ₹${fmt(totalEarnedFromBonus + 50)} / ₹200`,
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Claim failed"
      toast.error(msg)
    } finally {
      setClaiming(false)
    }
  }

  return (
    <section
      ref={cardRef}
      aria-label="₹200 Welcome Bonus"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1220] via-[#111C33] to-[#0E1729] p-4 text-white shadow-[0_14px_32px_-10px_rgba(11,18,32,0.45)] ring-1 ring-white/10"
    >
      {/* Subtle dusk solar rim light */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(85%_100%_at_18%_0%,rgba(245,158,11,0.18),transparent_70%)]"
      />

      {/* Header Row */}
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FDE68A] via-[#F59E0B] to-[#D97706] text-slate-950 shadow-[0_4px_14px_rgba(245,158,11,0.3)]">
            <GiftIcon className="size-5" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-heading text-[17px] font-extrabold tracking-tight text-white leading-tight">
                ₹200 Welcome Bonus
              </h2>
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-400/30">
                {isCompleted
                  ? "4/4 Completed"
                  : isReadyToClaim
                  ? "₹50 Ready Now"
                  : `₹${fmt(remainingBonus)} Left`}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-slate-300/80">
              {isCompleted
                ? "Full ₹200 bonus unlocked in your wallet"
                : `${claimedDays}/4 days collected · Instant wallet credit`}
            </p>
          </div>
        </div>

        {/* Collected Score */}
        <div className="text-right shrink-0">
          <span className="text-[10px] font-semibold text-slate-400 block">
            Collected
          </span>
          <span className="text-base font-extrabold text-amber-300 tabular-nums tracking-tight">
            ₹{fmt(totalEarnedFromBonus)}
            <span className="text-[11px] font-semibold text-slate-400">/₹200</span>
          </span>
        </div>
      </div>

      {/* GSAP Progress Rail */}
      <div className="relative mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          ref={progressRef}
          className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#10B981]"
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {/* 4-Day Step Grid */}
      <div className="relative mt-3 grid grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((dayNum) => {
          const isClaimed = claimedDays >= dayNum
          const isCurrentActive = Boolean(freePlanItem && !isCompleted && dayNum === nextDayToClaim)
          const canActivateDay1 = !freePlanItem && dayNum === 1

          return (
            <div
              key={dayNum}
              className={cn(
                "js-bonus-day relative overflow-hidden rounded-xl px-2 py-2.5 text-center flex flex-col items-center justify-between min-h-[66px] transition-colors",
                isClaimed
                  ? "bg-emerald-500/15 ring-1 ring-emerald-400/35 text-emerald-200"
                  : (isCurrentActive && isReadyToClaim) || canActivateDay1
                  ? "bg-amber-400/15 ring-1 ring-amber-400/65 text-amber-100"
                  : "bg-white/[0.04] ring-1 ring-white/10 text-slate-400"
              )}
            >
              <div className="relative flex items-center justify-between w-full">
                <span className="text-[10px] font-bold tracking-tight">Day {dayNum}</span>
                {isClaimed ? (
                  <CheckCircle2Icon className="size-3.5 text-emerald-400" />
                ) : (isCurrentActive && isReadyToClaim) || canActivateDay1 ? (
                  <ZapIcon className="size-3 text-amber-300 fill-amber-300" />
                ) : (
                  <LockIcon className="size-2.5 text-slate-500" />
                )}
              </div>

              <span
                className={cn(
                  "relative text-sm font-extrabold tabular-nums my-0.5",
                  isClaimed
                    ? "text-emerald-300"
                    : (isCurrentActive && isReadyToClaim) || canActivateDay1
                    ? "text-amber-200"
                    : "text-slate-300/65"
                )}
              >
                ₹50
              </span>

              <span
                className={cn(
                  "relative text-[9px] font-bold uppercase tracking-wider",
                  isClaimed
                    ? "text-emerald-300"
                    : (isCurrentActive && isReadyToClaim) || canActivateDay1
                    ? "text-amber-300"
                    : "text-slate-500"
                )}
              >
                {isClaimed
                  ? "Done"
                  : canActivateDay1
                  ? "Start"
                  : isCurrentActive && isReadyToClaim
                  ? "Ready"
                  : "Locked"}
              </span>
            </div>
          )
        })}
      </div>

      {/* Action CTA / Status */}
      <div className="relative mt-3.5">
        {!freePlanItem ? (
          <button
            type="button"
            onClick={onActivateFree}
            className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-[#FDE68A] via-[#F59E0B] to-[#D97706] py-3 px-4 text-[13px] font-extrabold text-slate-950 shadow-[0_8px_20px_-6px_rgba(245,158,11,0.5)] cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform"
          >
            <span
              ref={sheenRef}
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-16 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent"
            />
            <GiftIcon className="size-4 shrink-0" strokeWidth={2.2} />
            <span>Activate Free ₹200 Welcome Bonus</span>
            <ArrowRightIcon
              className="size-4 transition-transform group-hover:translate-x-0.5"
              strokeWidth={2.4}
            />
          </button>
        ) : isReadyToClaim ? (
          <button
            type="button"
            onClick={handleClaimDailyBonus}
            disabled={claiming}
            className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-[#FDE68A] via-[#F59E0B] to-[#D97706] py-3 px-4 text-[13px] font-extrabold text-slate-950 shadow-[0_8px_20px_-6px_rgba(245,158,11,0.5)] disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.985] transition-transform"
          >
            <span
              ref={sheenRef}
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-16 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent"
            />
            {claiming ? (
              <>
                <Loader2Icon className="size-4 animate-spin" />
                <span>Crediting ₹50 to Wallet…</span>
              </>
            ) : (
              <>
                <ZapIcon className="size-4 fill-slate-950 shrink-0" />
                <span>Collect Day {nextDayToClaim} Bonus · ₹50</span>
                <ArrowRightIcon
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={2.4}
                />
              </>
            )}
          </button>
        ) : isCompleted ? (
          <div className="rounded-xl bg-emerald-500/12 p-3 ring-1 ring-emerald-400/35 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 shrink-0">
                <CheckCircle2Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-200">
                  All ₹200 Bonus Collected
                </p>
                <p className="text-[10px] text-emerald-200/75 truncate">
                  Withdraw with any active 30-day plan
                </p>
              </div>
            </div>

            <Link
              href="/wallet/withdraw"
              className="shrink-0 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-3 py-1.5 text-[11px] font-extrabold active:scale-95 transition-all"
            >
              Withdraw
            </Link>
          </div>
        ) : (
          <div className="rounded-xl bg-white/[0.06] p-3 ring-1 ring-white/10 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <ClockIcon className="size-4 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-white truncate">
                  Today&apos;s ₹50 Bonus Claimed
                </p>
                <p className="text-[10px] text-slate-400">
                  Day {nextDayToClaim} unlocks at 00:00 IST
                </p>
              </div>
            </div>

            <span className="shrink-0 rounded-lg bg-amber-400/15 ring-1 ring-amber-400/30 px-2.5 py-1 text-[10px] font-bold text-amber-300">
              Next: Day {nextDayToClaim}
            </span>
          </div>
        )}
      </div>

      {/* Policy Footer */}
      <div className="relative mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-[10px] text-slate-400">
        <span className="flex items-center gap-1.5 truncate">
          <ZapIcon className="size-3 text-amber-400 shrink-0" />
          <span className="truncate">Withdrawal unlocks with any 30-day plan</span>
        </span>
        <Link
          href="/plans"
          className="shrink-0 text-amber-300 hover:text-amber-200 font-bold flex items-center gap-1 transition-colors"
        >
          <span>30-Day Plans</span>
          <ArrowRightIcon className="size-3" />
        </Link>
      </div>
    </section>
  )
}
