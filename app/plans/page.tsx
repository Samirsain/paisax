"use client"

import { useState, useEffect, useRef } from "react"
import Image from "next/image"
import gsap from "gsap"
import { ArrowRightIcon, CalendarDaysIcon, CheckCircle2Icon } from "lucide-react"
import { BuySheet } from "@/components/buy-sheet"
import { Skeleton } from "@/components/marks"
import { PLANS, active, type Plan, type PlanId } from "@/lib/game"
import { fmt, useStore } from "@/lib/store"
import { cn } from "@/lib/utils"

const FILTERS = ["all", "normal", "vip"] as const

export default function PlansPage() {
  const { ready: loaded, state, syncWithServer } = useStore()
  const [buying, setBuying] = useState<PlanId | null>(null)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all")
  const pillRef = useRef<HTMLSpanElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    syncWithServer().catch(() => {})
  }, [syncWithServer])

  // GSAP filter pill glide + staggered plan cards
  useEffect(() => {
    if (!loaded) return
    const idx = FILTERS.indexOf(filter)
    const mm = gsap.matchMedia()
    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        reduced: "(prefers-reduced-motion: reduce)",
      },
      (context) => {
        const { reduced } = context.conditions as { motion: boolean; reduced: boolean }
        if (pillRef.current) {
          gsap.to(pillRef.current, {
            xPercent: idx * 100,
            duration: reduced ? 0 : 0.3,
            ease: "power3.out",
          })
        }
        if (!reduced && gridRef.current) {
          gsap.fromTo(
            gridRef.current.querySelectorAll(".js-plan-item"),
            { opacity: 0, y: 14 },
            {
              opacity: 1,
              y: 0,
              duration: 0.38,
              stagger: 0.05,
              ease: "power3.out",
              clearProps: "transform",
            }
          )
        }
      }
    )
    return () => mm.revert()
  }, [filter, loaded])

  if (!loaded) return <Skeleton />

  const running = active(state)
  const plans = PLANS.filter((p) => {
    if (filter === "all") return true
    if (filter === "vip") return p.category === "vip"
    return p.category === "normal"
  })

  return (
    <div className="flex flex-col gap-4 pt-1 pb-10 max-w-md mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-slate-900 tracking-tight">
            Solar Earning Plans
          </h1>
          <p className="mt-0.5 text-xs text-slate-600">
            1-Month (30-Day) daily payout cycles. Instant wallet credit every day.
          </p>
        </div>
        <span className="shrink-0 flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200/80">
          <CalendarDaysIcon className="size-3.5 text-amber-600" />
          <span>{running.length} Active</span>
        </span>
      </div>

      {/* GSAP Filter Pills */}
      <div className="relative grid grid-cols-3 rounded-full bg-white p-1 ring-1 ring-slate-200/90 shadow-[0_2px_8px_-2px_rgba(11,18,32,0.04)] overflow-hidden">
        <span
          ref={pillRef}
          aria-hidden
          className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.66px)] rounded-full bg-[#0B1220] shadow-xs"
        />
        {FILTERS.map((tab) => {
          const isSelected = filter === tab
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "relative z-10 py-1.5 text-xs font-bold rounded-full transition-colors cursor-pointer capitalize",
                isSelected ? "text-white" : "text-slate-600 hover:text-slate-900"
              )}
            >
              {tab === "all" ? "All Plans" : `${tab} Plans`}
            </button>
          )
        })}
      </div>

      {/* Plans List */}
      <div ref={gridRef} className="flex flex-col gap-3.5">
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} onBuy={() => setBuying(p.id)} />
        ))}
      </div>

      <BuySheet planId={buying} onClose={() => setBuying(null)} />
    </div>
  )
}

function PlanCard({ plan, onBuy }: { plan: Plan; onBuy: () => void }) {
  const { state } = useStore()
  const isFreeActive = plan.id === "free" && state.owned.some((o) => o.planId === "free")
  const totalReturn = plan.perDay * plan.days
  const isFeatured = plan.id === "solar_300" || plan.id === "solar_10000"

  return (
    <article
      className={cn(
        "js-plan-item group rounded-2xl bg-white p-4 flex flex-col gap-3 transition-shadow",
        isFeatured
          ? "shadow-[0_6px_22px_-6px_rgba(217,119,6,0.2)] ring-1 ring-amber-400/75"
          : "shadow-[0_2px_12px_-3px_rgba(11,18,32,0.06)] ring-1 ring-slate-200/85 hover:shadow-[0_10px_28px_-8px_rgba(11,18,32,0.12)]"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {isFeatured && (
            <span className="inline-block mb-1 rounded-full bg-[#FEF1DF] px-2 py-0.5 text-[10px] font-bold text-[#9A3412] ring-1 ring-[#FDBA74]/70">
              {plan.tag}
            </span>
          )}
          <h3 className="font-heading text-[16px] font-bold text-slate-900 tracking-tight leading-snug">
            {plan.name}
          </h3>
        </div>
        <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200/80 whitespace-nowrap">
          {plan.days} Days
        </span>
      </div>

      <div className="flex items-center gap-3.5">
        <div className="relative w-[124px] h-[96px] rounded-xl overflow-hidden shrink-0 bg-slate-100 ring-1 ring-slate-200/70">
          <Image
            src={plan.image || "/dairymilk/product.png"}
            alt={plan.name}
            fill
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <span className="absolute top-1.5 left-1.5 rounded-full bg-[#0B1220]/80 px-2 py-0.5 text-[9px] font-semibold text-white backdrop-blur-xs">
            {plan.limit || "Limit 0/10"}
          </span>
        </div>

        <div className="flex-1 flex flex-col divide-y divide-slate-100 text-xs">
          <div className="flex items-center justify-between py-1.5 first:pt-0">
            <span className="text-[11px] font-medium text-slate-500">Plan Price</span>
            <span className="text-sm font-bold text-slate-900 tabular-nums">
              ₹{fmt(plan.cost)}
            </span>
          </div>

          <div className="flex items-center justify-between py-1.5">
            <span className="text-[11px] font-medium text-slate-500">Daily Payout</span>
            <span className="text-sm font-bold text-emerald-700 tabular-nums">
              ₹{fmt(plan.perDay)}/day
            </span>
          </div>

          <div className="flex items-center justify-between py-1.5 last:pb-0">
            <span className="text-[11px] font-medium text-slate-500">
              {plan.days}-Day Total
            </span>
            <span className="text-[15px] font-extrabold text-amber-700 tabular-nums">
              ₹{fmt(totalReturn)}
            </span>
          </div>
        </div>
      </div>

      <p className="text-[11px] font-medium text-slate-600 leading-snug">
        {plan.blurb}
      </p>

      {isFreeActive ? (
        <div className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-50 py-2.5 px-4 text-emerald-800 text-xs font-bold ring-1 ring-emerald-200">
          <CheckCircle2Icon className="size-4 text-emerald-600" />
          <span>Free ₹200 Plan Active (Limit 1/1)</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={onBuy}
          className="w-full flex items-center justify-between rounded-xl bg-[#0B1220] hover:bg-[#131D33] py-2.5 pl-4 pr-2.5 text-white font-bold shadow-sm active:scale-[0.985] transition-all cursor-pointer"
        >
          <span className="flex-1 text-center text-[13px] font-bold tracking-tight tabular-nums">
            {plan.cost === 0
              ? "Activate Free ₹200 Plan"
              : `Start 30-Day Plan · ₹${fmt(plan.cost)}`}
          </span>
          <span className="flex size-7 items-center justify-center rounded-lg bg-amber-400 text-slate-950 shrink-0 transition-transform group-hover:translate-x-0.5">
            <ArrowRightIcon className="size-4" strokeWidth={2.4} />
          </span>
        </button>
      )}
    </article>
  )
}
