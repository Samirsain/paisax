"use client"

import { useState, useEffect, useRef } from "react"
import Image from "next/image"
import Link from "next/link"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import {
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GiftIcon,
  Share2Icon,
  ShieldCheckIcon,
  StarIcon,
  WalletIcon,
  SendIcon,
} from "lucide-react"
import { BuySheet } from "@/components/buy-sheet"
import { WelcomeModal } from "@/components/welcome-modal"
import { WelcomeBonusCard } from "@/components/welcome-bonus-card"
import { DailyClaimCard } from "@/components/daily-claim-card"
import { RecentWithdrawalActivity } from "@/components/recent-withdrawal-activity"
import { Skeleton } from "@/components/marks"
import { PLANS, type Plan, type PlanId } from "@/lib/game"
import { fmt, useStore } from "@/lib/store"
import { cn } from "@/lib/utils"

gsap.registerPlugin(ScrollTrigger)

const LIVE_TICKER_LIST = [
  { name: "Rajesh S.", city: "Jaipur", amount: 9900, time: "Just now" },
  { name: "Priya P.", city: "Surat", amount: 4500, time: "1m ago" },
  { name: "Vikram C.", city: "Lucknow", amount: 24600, time: "2m ago" },
  { name: "Manoj T.", city: "Patna", amount: 48000, time: "3m ago" },
  { name: "Ananya I.", city: "Bengaluru", amount: 12000, time: "4m ago" },
  { name: "Amit V.", city: "Indore", amount: 36800, time: "5m ago" },
  { name: "Deepak Y.", city: "Delhi", amount: 6500, time: "7m ago" },
]

const WITHDRAWAL_TESTIMONIALS = [
  {
    name: "Rajesh Sharma",
    city: "Jaipur, Rajasthan",
    avatar: "/avatar/1.png",
    amount: 9900,
    plan: "Solar Mega Station 2000",
    time: "Today at 11:34 AM",
    utr: "IMPS/428190381029",
    comment:
      "Bhai sach me PaisaX Solar sabse best hai! 30-day cycle poora hone se pehle hi ₹9,900 bank account me credit ho gaya. Daily withdrawal option is unbeatable!",
  },
  {
    name: "Priya Patel",
    city: "Ahmedabad, Gujarat",
    avatar: "/avatar/2.png",
    amount: 4500,
    plan: "Solar Pro Grid 1000",
    time: "Today at 10:15 AM",
    utr: "IMPS/428177401928",
    comment:
      "Roz ₹150 ki pakki income wallet me aati hai. 30 din ke pure cycle me ₹4,500 bina kisi issue ke withdraw kar chuki hu. Sabse genuine platform!",
  },
  {
    name: "Vikram Chauhan",
    city: "Lucknow, UP",
    avatar: "/avatar/3.png",
    amount: 36800,
    plan: "Solar Industrial Plant",
    time: "Yesterday",
    utr: "IMPS/428100912384",
    comment:
      "Maine ₹10,000 wala 30-day VIP plan choose kiya tha. Har din ₹1,900 guaranteed milte hai. Ab tak ₹36,800 IMPS se bank me aa chuka hai.",
  },
  {
    name: "Sunita Deshmukh",
    city: "Pune, Maharashtra",
    avatar: "/avatar/4.png",
    amount: 48000,
    plan: "Solar Megawatt Farm",
    time: "Yesterday",
    utr: "RTGS/428091823901",
    comment:
      "₹50,000 ka Mega Farm 30-day plan liya tha. Kal ₹48,000 ka withdrawal request dala aur shaam tak bank account me poora paisa aa gaya.",
  },
]

const QUICK_ACTIONS = [
  {
    href: "/wallet",
    label: "Recharge",
    icon: WalletIcon,
    bg: "bg-[#0B1220] text-amber-300",
    external: false,
  },
  {
    href: "/wallet/withdraw",
    label: "Withdraw",
    icon: GiftIcon,
    bg: "bg-emerald-600 text-white",
    external: false,
  },
  {
    href: "/refer",
    label: "Invite",
    icon: Share2Icon,
    bg: "bg-amber-500 text-slate-950",
    external: false,
  },
  {
    href: "https://t.me/paisax025",
    label: "Support",
    icon: SendIcon,
    bg: "bg-sky-600 text-white",
    external: true,
  },
] as const

const BANNERS = [
  {
    src: "/dairymilk/bannerr.png",
    alt: "PaisaX Solar Energy",
    caption: "PaisaX Solar · 30-Day Daily Payout Plans",
  },
  {
    src: "/dairymilk/product.png",
    alt: "PaisaX Solar Power Station",
    caption: "Instant IMPS Bank Withdrawals · 1 Month Cycle",
  },
] as const

export default function HomePage() {
  const { ready: loaded, syncWithServer } = useStore()
  const [buying, setBuying] = useState<PlanId | null>(null)
  const [tab, setTab] = useState<"normal" | "vip">("normal")
  const [bannerIdx, setBannerIdx] = useState(0)
  const [tickerIdx, setTickerIdx] = useState(0)

  const pageRef = useRef<HTMLDivElement>(null)
  const bannerImgRef = useRef<HTMLDivElement>(null)
  const tickerItemRef = useRef<HTMLDivElement>(null)
  const tabPillRef = useRef<HTMLSpanElement>(null)
  const plansGridRef = useRef<HTMLDivElement>(null)
  const proofsRef = useRef<HTMLElement>(null)

  useEffect(() => {
    syncWithServer().catch(() => {})
  }, [syncWithServer])

  useEffect(() => {
    const timer = setInterval(() => {
      setTickerIdx((prev) => (prev + 1) % LIVE_TICKER_LIST.length)
    }, 3200)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % BANNERS.length)
    }, 5200)
    return () => clearInterval(timer)
  }, [])

  // Mount GSAP choreography for quick actions & scroll-triggered proof cards
  useEffect(() => {
    if (!loaded || !pageRef.current) return
    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        gsap.fromTo(
          ".js-quick-action",
          { opacity: 0, y: 12 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4,
            stagger: 0.05,
            delay: 0.08,
            ease: "power3.out",
            clearProps: "transform",
          }
        )

        if (proofsRef.current) {
          gsap.fromTo(
            ".js-proof-card",
            { opacity: 0, y: 16 },
            {
              opacity: 1,
              y: 0,
              duration: 0.45,
              stagger: 0.07,
              ease: "power3.out",
              clearProps: "transform",
              scrollTrigger: {
                trigger: proofsRef.current,
                start: "top 88%",
                once: true,
              },
            }
          )
        }
      }, pageRef)
      return () => ctx.revert()
    })
    return () => mm.revert()
  }, [loaded])

  // GSAP slide-in for banner image changes
  useEffect(() => {
    if (!bannerImgRef.current) return
    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        bannerImgRef.current,
        { opacity: 0.55, scale: 1.045 },
        { opacity: 1, scale: 1, duration: 0.65, ease: "power2.out" }
      )
    })
    return () => mm.revert()
  }, [bannerIdx])

  // GSAP vertical glide for live payout ticker
  useEffect(() => {
    if (!tickerItemRef.current) return
    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        tickerItemRef.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" }
      )
    })
    return () => mm.revert()
  }, [tickerIdx])

  // GSAP tab indicator glide & staggered plan cards when switching Normal / VIP
  useEffect(() => {
    if (!loaded) return
    const mm = gsap.matchMedia()
    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        reduced: "(prefers-reduced-motion: reduce)",
      },
      (context) => {
        const { reduced } = context.conditions as { motion: boolean; reduced: boolean }
        if (tabPillRef.current) {
          gsap.to(tabPillRef.current, {
            xPercent: tab === "normal" ? 0 : 100,
            duration: reduced ? 0 : 0.32,
            ease: "power3.out",
          })
        }
        if (!reduced && plansGridRef.current) {
          gsap.fromTo(
            plansGridRef.current.querySelectorAll(".js-plan-card"),
            { opacity: 0, y: 14 },
            {
              opacity: 1,
              y: 0,
              duration: 0.4,
              stagger: 0.055,
              ease: "power3.out",
              clearProps: "transform",
            }
          )
        }
      }
    )
    return () => mm.revert()
  }, [tab, loaded])

  if (!loaded) return <Skeleton />

  const normalPlans = PLANS.filter((p) => p.category === "normal")
  const vipPlans = PLANS.filter((p) => p.category === "vip")
  const displayPlans = tab === "normal" ? normalPlans : vipPlans
  const currentTicker = LIVE_TICKER_LIST[tickerIdx]

  return (
    <div ref={pageRef} className="flex flex-col gap-4 pb-8 max-w-md mx-auto">
      <WelcomeModal />

      {/* ── 1. ₹200 WELCOME BONUS AT THE VERY TOP ─────────────────────── */}
      <WelcomeBonusCard onActivateFree={() => setBuying("free")} />

      {/* ── 2. DAILY CLAIM CARD (Claim active plans in 1 tap) ─────────── */}
      <DailyClaimCard />

      {/* ── 3. HERO SHOWCASE CAROUSEL ─────────────────────────────────── */}
      <div className="relative w-full rounded-2xl overflow-hidden shadow-[0_8px_24px_-8px_rgba(11,18,32,0.22)] aspect-[16/9] bg-[#0B1220] ring-1 ring-slate-900/10">
        <div ref={bannerImgRef} className="absolute inset-0">
          <Image
            src={BANNERS[bannerIdx].src}
            alt={BANNERS[bannerIdx].alt}
            fill
            className="object-cover"
            priority
          />
        </div>

        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/75 via-transparent to-transparent pointer-events-none" />

        <div className="absolute bottom-2.5 left-3.5 right-20 pointer-events-none">
          <p className="text-[11px] font-semibold text-white/95 tracking-tight truncate">
            {BANNERS[bannerIdx].caption}
          </p>
        </div>

        <button
          type="button"
          aria-label="Previous banner"
          onClick={() =>
            setBannerIdx((prev) => (prev === 0 ? BANNERS.length - 1 : prev - 1))
          }
          className="absolute left-2.5 top-1/2 -translate-y-1/2 flex size-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs hover:bg-black/65 active:scale-95 transition-all cursor-pointer"
        >
          <ChevronLeftIcon className="size-4" />
        </button>

        <button
          type="button"
          aria-label="Next banner"
          onClick={() =>
            setBannerIdx((prev) => (prev === BANNERS.length - 1 ? 0 : prev + 1))
          }
          className="absolute right-2.5 top-1/2 -translate-y-1/2 flex size-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs hover:bg-black/65 active:scale-95 transition-all cursor-pointer"
        >
          <ChevronRightIcon className="size-4" />
        </button>

        <div className="absolute bottom-3 right-3.5 flex gap-1.5 z-10">
          {BANNERS.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Slide ${i + 1}`}
              onClick={() => setBannerIdx(i)}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
                bannerIdx === i ? "w-5 bg-amber-400" : "w-1.5 bg-white/55 hover:bg-white/80"
              )}
            />
          ))}
        </div>
      </div>

      {/* ── 4. LIVE PAYOUT TICKER ─────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 rounded-full bg-white ring-1 ring-slate-200/85 px-3.5 py-2 shadow-[0_2px_8px_-2px_rgba(11,18,32,0.05)] overflow-hidden">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
          <CheckCircle2Icon className="size-3" />
        </span>
        <div className="flex-1 min-w-0 h-5 relative overflow-hidden">
          <div ref={tickerItemRef} className="flex items-center justify-between text-[11px] h-5">
            <p className="truncate text-slate-600 font-medium">
              <span className="font-bold text-slate-900">{currentTicker.name}</span>{" "}
              ({currentTicker.city}) received{" "}
              <span className="text-emerald-700 font-bold tabular-nums">
                ₹{fmt(currentTicker.amount)}
              </span>{" "}
              payout
            </p>
            <span className="text-[10px] text-slate-600 font-semibold shrink-0 ml-2 bg-slate-100 px-2 py-0.5 rounded-full">
              {currentTicker.time}
            </span>
          </div>
        </div>
      </div>

      {/* ── 5. QUICK ACTIONS ──────────────────────────────────────────── */}
      <div className="grid grid-cols-4 gap-2">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon
          const inner = (
            <div className="js-quick-action flex flex-col items-center justify-center rounded-2xl bg-white p-2.5 shadow-[0_2px_10px_-2px_rgba(11,18,32,0.05)] ring-1 ring-slate-200/80 hover:-translate-y-0.5 hover:shadow-md active:scale-95 transition-all">
              <span
                className={cn(
                  "flex size-10 items-center justify-center rounded-xl shadow-xs",
                  action.bg
                )}
              >
                <Icon className={cn("size-4.5", action.external && "-rotate-12")} />
              </span>
              <span className="mt-1.5 text-[11px] font-semibold text-slate-800">
                {action.label}
              </span>
            </div>
          )

          return action.external ? (
            <a
              key={action.label}
              href={action.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {inner}
            </a>
          ) : (
            <Link key={action.label} href={action.href}>
              {inner}
            </Link>
          )
        })}
      </div>

      {/* ── 6. 30-DAY SOLAR EARNING PLANS ─────────────────────────────── */}
      <section className="flex flex-col gap-3 mt-1" aria-label="Solar Earning Plans">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="font-heading text-[17px] font-extrabold text-slate-900 tracking-tight">
            Solar Earning Plans
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200/80">
            <CalendarDaysIcon className="size-3.5 text-amber-600" />
            <span>30-Day Cycle</span>
          </span>
        </div>

        {/* 3-Pillar Certainty Bar */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white px-2 py-2 ring-1 ring-slate-200/80">
            <p className="text-[10px] font-bold text-slate-900">1-Tap Claim</p>
            <p className="text-[10px] text-slate-500">Daily wallet credit</p>
          </div>
          <div className="rounded-xl bg-white px-2 py-2 ring-1 ring-slate-200/80">
            <p className="text-[10px] font-bold text-slate-900">30-Day Fixed</p>
            <p className="text-[10px] text-slate-500">1-month payout cycle</p>
          </div>
          <div className="rounded-xl bg-white px-2 py-2 ring-1 ring-slate-200/80">
            <p className="text-[10px] font-bold text-slate-900">IMPS Bank</p>
            <p className="text-[10px] text-slate-500">Fast verification</p>
          </div>
        </div>

        {/* GSAP Animated Segmented Tabs */}
        <div className="relative grid grid-cols-2 rounded-full bg-white p-1 ring-1 ring-slate-200/90 shadow-[0_2px_8px_-2px_rgba(11,18,32,0.04)] overflow-hidden">
          <span
            ref={tabPillRef}
            aria-hidden
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#0B1220] shadow-xs"
          />
          {(["normal", "vip"] as const).map((t) => {
            const activeTab = tab === t
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={cn(
                  "relative z-10 py-2 text-xs font-bold rounded-full transition-colors cursor-pointer",
                  activeTab ? "text-white" : "text-slate-600 hover:text-slate-900"
                )}
              >
                {t === "normal" ? "Normal Plans (30d)" : "VIP Plans (30d)"}
              </button>
            )
          })}
        </div>

        {/* Plan Cards */}
        <div ref={plansGridRef} className="flex flex-col gap-3">
          {displayPlans.map((plan) => (
            <ProductCard
              key={plan.id}
              plan={plan}
              onBuy={() => setBuying(plan.id)}
            />
          ))}
        </div>
      </section>

      {/* ── 7. VERIFIED WITHDRAWAL PROOFS ─────────────────────────────── */}
      <section
        ref={proofsRef}
        className="flex flex-col gap-3 mt-2"
        aria-label="Withdrawal Proofs"
      >
        <div className="flex items-center justify-between px-0.5">
          <div>
            <div className="flex items-center gap-1.5">
              <div className="flex text-amber-500">
                {[...Array(5)].map((_, i) => (
                  <StarIcon key={i} className="size-3.5 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <span className="text-[11px] font-bold text-slate-700">4.9/5 Rating</span>
            </div>
            <h2 className="font-heading text-[17px] font-extrabold text-slate-900 tracking-tight mt-0.5">
              Recent Withdrawal Proofs
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 px-2.5 py-1 rounded-full">
            <ShieldCheckIcon className="size-3 text-emerald-600" />
            <span>Verified</span>
          </span>
        </div>

        <div className="flex flex-col gap-3">
          {WITHDRAWAL_TESTIMONIALS.map((t) => (
            <article
              key={t.utr}
              className="js-proof-card rounded-2xl bg-white p-4 shadow-[0_2px_10px_-2px_rgba(11,18,32,0.05)] ring-1 ring-slate-200/80 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative size-10 rounded-full overflow-hidden ring-2 ring-slate-200 shrink-0">
                    <Image
                      src={t.avatar}
                      alt={t.name}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-bold text-slate-900 truncate">{t.name}</p>
                      <CheckCircle2Icon className="size-3.5 text-emerald-600 shrink-0" />
                    </div>
                    <p className="text-[10px] text-slate-500 font-medium truncate">{t.city}</p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 tabular-nums">
                    +₹{fmt(t.amount)}
                  </span>
                  <p className="text-[10px] text-slate-400 mt-0.5">{t.time}</p>
                </div>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                &ldquo;{t.comment}&rdquo;
              </p>

              <div className="flex items-center justify-between text-[10px] pt-2 border-t border-slate-100">
                <span className="font-semibold text-slate-700">{t.plan}</span>
                <span className="font-mono text-slate-400">{t.utr}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ── 8. LIVE WITHDRAWAL ACTIVITY ───────────────────────────────── */}
      <RecentWithdrawalActivity />

      {/* ── 9. BUY SHEET MODAL ────────────────────────────────────────── */}
      <BuySheet planId={buying} onClose={() => setBuying(null)} />
    </div>
  )
}

function ProductCard({ plan, onBuy }: { plan: Plan; onBuy: () => void }) {
  const { state } = useStore()
  const isFreeActive = plan.id === "free" && state.owned.some((o) => o.planId === "free")
  const totalReturn = plan.perDay * plan.days
  const isFeatured = plan.id === "solar_300" || plan.id === "solar_10000"

  return (
    <article
      className={cn(
        "js-plan-card group rounded-2xl bg-white p-4 flex flex-col gap-3 transition-shadow",
        isFeatured
          ? "shadow-[0_6px_22px_-6px_rgba(217,119,6,0.2)] ring-1 ring-amber-400/75"
          : "shadow-[0_2px_12px_-3px_rgba(11,18,32,0.06)] ring-1 ring-slate-200/85 hover:shadow-[0_10px_28px_-8px_rgba(11,18,32,0.12)]"
      )}
    >
      {/* Card Header */}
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

      {/* Product Photo + Key Metrics */}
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

      {/* Blurb */}
      <p className="text-[11px] font-medium text-slate-600 leading-snug">
        {plan.blurb}
      </p>

      {/* CTA */}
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
