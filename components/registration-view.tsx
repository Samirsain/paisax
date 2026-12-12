"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import gsap from "gsap"
import {
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  GiftIcon,
  LockIcon,
  PhoneIcon,
  ShieldCheckIcon,
  UserIcon,
} from "lucide-react"
import { useAuth } from "@/lib/auth"
import {
  PhonePeLogo,
  PaytmLogo,
  GooglePayLogo,
  VisaLogo,
  SupportedPaymentBadges,
  WelcomeBonusBanner,
} from "@/components/welcome-bonus-banner"

export {
  PhonePeLogo,
  PaytmLogo,
  GooglePayLogo,
  VisaLogo,
  SupportedPaymentBadges,
  WelcomeBonusBanner,
}

interface RegistrationViewProps {
  initialInviteCode?: string
  onSwitchToLogin?: () => void
  isInlineInLogin?: boolean
}

export function RegistrationView({
  initialInviteCode = "",
  onSwitchToLogin,
}: RegistrationViewProps) {
  const router = useRouter()
  const { signup } = useAuth()
  const cardRef = useRef<HTMLDivElement>(null)

  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [pass, setPass] = useState("")
  const [confirmPass, setConfirmPass] = useState("")
  const [inviteCode, setInviteCode] = useState(() => {
    if (initialInviteCode) return initialInviteCode
    if (typeof window !== "undefined") {
      try {
        return sessionStorage.getItem("paisax_invite_code") || ""
      } catch {}
    }
    return ""
  })
  const [showPass, setShowPass] = useState(false)
  const [showConfirmPass, setShowConfirmPass] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (initialInviteCode) {
      try {
        sessionStorage.setItem("paisax_invite_code", initialInviteCode)
      } catch {}
    }
  }, [initialInviteCode])

  useEffect(() => {
    if (!cardRef.current) return
    const mm = gsap.matchMedia()
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.45, ease: "power3.out", clearProps: "transform" }
      )
    })
    return () => mm.revert()
  }, [])

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault()
    setError("")

    const cleanPhone = phone.replace(/\D/g, "")
    if (cleanPhone.length !== 10) {
      setError("Please enter a valid 10-digit mobile number")
      return
    }

    if (pass.length < 6) {
      setError("Password must be at least 6 characters")
      return
    }

    if (pass !== confirmPass) {
      setError("Passwords do not match! Please check again.")
      return
    }

    setLoading(true)

    const finalName = name.trim() || `Solar_${cleanPhone.slice(-4)}`
    const err = await signup(finalName, cleanPhone, pass, inviteCode.trim())

    if (err) {
      setError(err)
      setLoading(false)
    } else {
      sessionStorage.setItem("solar_just_registered", "true")
      router.replace("/")
    }
  }

  return (
    <div ref={cardRef} className="w-full max-w-[400px] mx-auto text-slate-900">
      {/* Unified White Card — matches /login default Register landing */}
      <div className="relative rounded-[28px] bg-white px-5 pt-14 pb-6 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.75)] ring-1 ring-white/20">
        {/* Header Title */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
          <div>
            <h1 className="font-heading text-lg font-extrabold text-slate-900 tracking-tight">
              Create Free Account
            </h1>
            <p className="text-[11px] font-medium text-slate-500">
              Start 30-day solar earnings in 30 seconds
            </p>
          </div>
          {onSwitchToLogin ? (
            <button
              type="button"
              onClick={onSwitchToLogin}
              className="rounded-full bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
            >
              Login
            </button>
          ) : (
            <Link
              href="/login?tab=login"
              className="rounded-full bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors"
            >
              Login
            </Link>
          )}
        </div>

        {/* Warm Beige & Light Orange ₹200 Welcome Bonus Card (inside white card for full readability) */}
        <WelcomeBonusBanner variant="hero" className="mb-4" />

        {/* Error Notice */}
        {error && (
          <div className="mb-3.5 rounded-xl bg-red-50 p-3 text-xs text-red-700 font-semibold ring-1 ring-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="flex flex-col gap-3">
          {/* Name */}
          <div className="flex items-center rounded-full border border-slate-200/90 px-3 py-1 bg-[#FAF9F6] focus-within:border-amber-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-500/10 transition-all">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-amber-700 shrink-0">
              <UserIcon className="size-4" />
            </span>
            <input
              type="text"
              placeholder="Your Name (optional)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex-1 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>

          {/* Mobile Number (+91) */}
          <div className="flex items-center rounded-full border border-slate-200/90 px-3 py-1 bg-[#FAF9F6] focus-within:border-amber-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-500/10 transition-all">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-amber-700 shrink-0">
              <PhoneIcon className="size-4" />
            </span>
            <span className="px-2.5 text-sm font-bold text-slate-800 border-r border-slate-200">
              +91
            </span>
            <input
              type="tel"
              inputMode="numeric"
              placeholder="10-digit mobile number"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
              className="flex-1 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 tabular-nums"
              required
            />
          </div>

          {/* Password */}
          <div className="flex items-center rounded-full border border-slate-200/90 px-3 py-1 bg-[#FAF9F6] focus-within:border-amber-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-500/10 transition-all">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-amber-700 shrink-0">
              <LockIcon className="size-4" />
            </span>
            <input
              type={showPass ? "text" : "password"}
              placeholder="Set Password (min 6 chars)"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              className="flex-1 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
              required
            />
            <button
              type="button"
              onClick={() => setShowPass(!showPass)}
              aria-label={showPass ? "Hide password" : "Show password"}
              className="px-2 text-slate-400 hover:text-amber-600 transition-colors cursor-pointer"
            >
              {showPass ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </button>
          </div>

          {/* Confirm Password */}
          <div className="flex items-center rounded-full border border-slate-200/90 px-3 py-1 bg-[#FAF9F6] focus-within:border-amber-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-500/10 transition-all">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-amber-700 shrink-0">
              <LockIcon className="size-4" />
            </span>
            <input
              type={showConfirmPass ? "text" : "password"}
              placeholder="Confirm Password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              className="flex-1 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirmPass(!showConfirmPass)}
              aria-label={showConfirmPass ? "Hide confirm password" : "Show confirm password"}
              className="px-2 text-slate-400 hover:text-amber-600 transition-colors cursor-pointer"
            >
              {showConfirmPass ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </button>
          </div>

          {/* Invite Code (Optional) */}
          <div className="flex items-center rounded-full border border-slate-200/90 px-3 py-1 bg-[#FAF9F6] focus-within:border-amber-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-500/10 transition-all">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-amber-700 shrink-0">
              <GiftIcon className="size-4" />
            </span>
            <input
              type="text"
              placeholder="Invite Code (optional)"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              className="flex-1 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 uppercase"
            />
          </div>

          {/* Policy Summary */}
          <div className="rounded-xl bg-[#FFF9F2] px-3 py-2 ring-1 ring-[#FDBA74]/60 text-[11px] text-[#78350F] leading-snug">
            <strong className="font-bold text-[#9A3412]">Bonus Rule:</strong> ₹200 Welcome Bonus har din ₹50 karke 4 din me collect hoga. Withdrawal ke liye koi bhi 30-day plan active karein.
          </div>

          {/* Primary Submit CTA */}
          <button
            type="submit"
            disabled={loading}
            className="mt-1 flex w-full items-center justify-between rounded-full bg-gradient-to-r from-[#EA580C] via-[#D97706] to-[#B45309] py-3 pl-6 pr-3 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(234,88,12,0.45)] transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-70 cursor-pointer"
          >
            <span>{loading ? "Creating account…" : "Register & Unlock ₹200 Bonus"}</span>
            <span className="flex size-8 items-center justify-center rounded-full bg-white text-[#C2410C] shadow-xs">
              <ArrowRightIcon className="size-4" strokeWidth={2.5} />
            </span>
          </button>

          {/* Micro Trust Pills */}
          <div className="mt-1 grid grid-cols-3 gap-1.5 text-center text-[10px] font-semibold text-slate-500">
            <span className="rounded-lg bg-slate-50 py-1.5 px-1 ring-1 ring-slate-200/70">
              Day 1 Ready
            </span>
            <span className="rounded-lg bg-slate-50 py-1.5 px-1 ring-1 ring-slate-200/70">
              30-Day Plans
            </span>
            <span className="rounded-lg bg-slate-50 py-1.5 px-1 ring-1 ring-slate-200/70">
              Instant IMPS
            </span>
          </div>

          {/* Switch to Login */}
          <div className="mt-1 text-center text-xs font-semibold text-slate-600">
            Already have an account?{" "}
            {onSwitchToLogin ? (
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="text-[#C2410C] hover:underline font-bold cursor-pointer"
              >
                Login
              </button>
            ) : (
              <Link
                href="/login?tab=login"
                className="text-[#C2410C] hover:underline font-bold"
              >
                Login
              </Link>
            )}
          </div>
        </form>
      </div>

      {/* Footer Security */}
      <div className="mt-4 flex items-center justify-center gap-3 text-[11px] font-semibold text-slate-400">
        <span className="flex items-center gap-1">
          <ShieldCheckIcon className="size-3.5 text-emerald-400" />
          <span>256-Bit SSL Protected</span>
        </span>
        <span>·</span>
        <span>Verified Solar Platform</span>
      </div>
    </div>
  )
}
